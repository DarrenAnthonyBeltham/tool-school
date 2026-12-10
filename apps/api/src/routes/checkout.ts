import { randomUUID } from 'node:crypto';
import { courses, enrollments, orders, users } from '@tool-school/db';
import {
  AppError,
  calculateOrderFees,
  checkoutRequestSchema,
  formatSubscriptionOrderLabel,
  getOrderTypeForPlanTier,
  type BillingCycle,
  type OrderType,
  type PlanTier
} from '@tool-school/shared';
import { and, eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { env } from '../env';
import { db } from '../lib/db';
import { enqueueLifecycleNotification } from '../lib/notifications';
import { getPaymentProvider } from '../lib/payments';
import { getApiPlanPriceIdr } from '../lib/plans';
import { invalidateUserBillingCaches } from '../lib/redis';
import { buildPublicInvoiceUrl } from '../lib/signed-tokens';
import { parseJsonBody } from '../lib/validation';
import { getAuthenticatedUser, requireAuth } from '../middleware/auth';
import type { AppBindings } from '../types';

export const checkoutRoutes = new Hono<AppBindings>({ strict: false });

checkoutRoutes.post('/', requireAuth, async (c) => {
  const user = getAuthenticatedUser(c);
  const body = await parseJsonBody(c, checkoutRequestSchema);
  const provider = getPaymentProvider();
  const appUrl = env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, '');

  let courseId: string | null = null;
  let resolvedOrderType: OrderType = body.orderType;
  let targetPlanTier: PlanTier | null = null;
  let billingCycle: BillingCycle | null = null;
  let itemName = 'Tool School AI Pro (Monthly)';
  let amountIdr = env.AI_PRO_PRICE_IDR;

  if (body.orderType === 'COURSE_PURCHASE') {
    const courseRows = await db
      .select({
        id: courses.id,
        creatorId: courses.creatorId,
        slug: courses.slug,
        title: courses.title,
        priceIdr: courses.priceIdr,
        status: courses.status
      })
      .from(courses)
      .where(
        body.courseId
          ? eq(courses.id, body.courseId)
          : eq(courses.slug, body.courseSlug ?? '')
      )
      .limit(1);

    const course = courseRows[0];
    if (!course || course.status !== 'PUBLISHED') {
      throw new AppError('NOT_FOUND', 404, 'Published course not found');
    }

    if (course.creatorId === user.id) {
      throw new AppError('CONFLICT', 409, 'You already own this course as its creator');
    }

    const existingEnrollment = await db
      .select({ id: enrollments.id })
      .from(enrollments)
      .where(
        and(
          eq(enrollments.userId, user.id),
          eq(enrollments.courseId, course.id),
          eq(enrollments.status, 'ACTIVE')
        )
      )
      .limit(1);

    if (existingEnrollment[0]) {
      throw new AppError('CONFLICT', 409, 'You are already enrolled in this course');
    }

    if (course.priceIdr <= 0) {
      const now = new Date();
      const freeOrder = await db.transaction(async (tx) => {
        const inserted = await tx
          .insert(orders)
          .values({
            userId: user.id,
            courseId: course.id,
            orderType: body.orderType,
            amountIdr: 0,
            platformFeeIdr: 0,
            creatorNetIdr: 0,
            status: 'PAID',
            provider: provider.name,
            providerRef: `FREE-${randomUUID()}`,
            paidAt: now
          })
          .returning();

        const createdOrder = inserted[0];
        if (!createdOrder) {
          throw new AppError(
            'INTERNAL_ERROR',
            500,
            'Failed to create free enrollment order'
          );
        }

        const existingAny = await tx
          .select({ id: enrollments.id })
          .from(enrollments)
          .where(
            and(
              eq(enrollments.userId, user.id),
              eq(enrollments.courseId, course.id)
            )
          )
          .limit(1);

        if (existingAny[0]) {
          await tx
            .update(enrollments)
            .set({ status: 'ACTIVE', enrolledAt: now })
            .where(eq(enrollments.id, existingAny[0].id));
        } else {
          await tx.insert(enrollments).values({
            userId: user.id,
            courseId: course.id,
            status: 'ACTIVE',
            enrolledAt: now
          });
        }

        return createdOrder;
      });

      await invalidateUserBillingCaches(user.id, course.id);

      const learnUrl = `${appUrl}/learn/${course.slug}`;
      const invoiceUrl = buildPublicInvoiceUrl(freeOrder.id);
      await enqueueLifecycleNotification({
        userId: user.id,
        eventType: 'WELCOME_ENROLLMENT',
        idempotencyKey: `WELCOME_ENROLLMENT:${freeOrder.id}`,
        subject: `Enrolled: ${course.title}`,
        textBody: `Welcome to ${course.title}, ${user.name}! Your lifetime access, hands-on labs, and course-scoped AI Tutor are ready.`,
        actionUrl: learnUrl,
        actionLabel: 'Start Learning',
        templateParams: [user.name, course.title, learnUrl],
        receipt: {
          orderId: freeOrder.id,
          itemTitle: course.title,
          amountIdr: 0,
          invoiceUrl,
          paidAt: now.toISOString()
        }
      });

      return c.json(
        {
          order: {
            id: freeOrder.id,
            orderType: freeOrder.orderType,
            courseId: freeOrder.courseId,
            targetPlanTier: freeOrder.targetPlanTier,
            billingCycle: freeOrder.billingCycle,
            amountIdr: freeOrder.amountIdr,
            platformFeeIdr: freeOrder.platformFeeIdr,
            creatorNetIdr: freeOrder.creatorNetIdr,
            status: freeOrder.status,
            provider: freeOrder.provider,
            providerRef: freeOrder.providerRef
          },
          checkoutUrl: `${appUrl}/billing?payment=success&orderId=${freeOrder.id}`,
          mode: 'free'
        },
        201
      );
    }

    courseId = course.id;
    itemName = course.title;
    amountIdr = course.priceIdr;
  } else {
    const resolvedTier: 'PRO' | 'MAX' =
      body.targetPlanTier ??
      (body.orderType === 'AI_MAX_SUBSCRIPTION' ? 'MAX' : 'PRO');
    const resolvedCycle: BillingCycle = body.billingCycle ?? 'MONTHLY';

    const freshUserRows = await db
      .select({
        planTier: users.planTier,
        planBillingCycle: users.planBillingCycle
      })
      .from(users)
      .where(eq(users.id, user.id))
      .limit(1);

    const currentTier = freshUserRows[0]?.planTier ?? user.planTier;
    const currentCycle = freshUserRows[0]?.planBillingCycle ?? 'MONTHLY';

    if (currentTier === resolvedTier && currentCycle === resolvedCycle) {
      throw new AppError(
        'CONFLICT',
        409,
        `Your account is already active on ${formatSubscriptionOrderLabel(getOrderTypeForPlanTier(resolvedTier), resolvedTier, resolvedCycle)}`
      );
    }

    resolvedOrderType = getOrderTypeForPlanTier(resolvedTier);
    targetPlanTier = resolvedTier;
    billingCycle = resolvedCycle;
    amountIdr = getApiPlanPriceIdr(resolvedTier, resolvedCycle);
    itemName = formatSubscriptionOrderLabel(resolvedOrderType, resolvedTier, resolvedCycle);
  }

  const fees = calculateOrderFees(amountIdr, resolvedOrderType, env.PLATFORM_FEE_PERCENT);

  const insertedRows = await db
    .insert(orders)
    .values({
      userId: user.id,
      courseId,
      orderType: resolvedOrderType,
      targetPlanTier,
      billingCycle,
      amountIdr: fees.amountIdr,
      platformFeeIdr: fees.platformFeeIdr,
      creatorNetIdr: fees.creatorNetIdr,
      status: 'PENDING',
      provider: provider.name
    })
    .returning();

  const order = insertedRows[0];
  if (!order) {
    throw new AppError('INTERNAL_ERROR', 500, 'Failed to create checkout order');
  }

  const session = await provider.createCheckoutSession({
    orderId: order.id,
    userId: user.id,
    userEmail: user.email,
    userName: user.name,
    orderType: resolvedOrderType,
    courseId,
    targetPlanTier,
    billingCycle,
    itemName,
    amountIdr: fees.amountIdr,
    successUrl: `${appUrl}/billing?payment=success&orderId=${order.id}`,
    cancelUrl: `${appUrl}/billing`
  });

  await db
    .update(orders)
    .set({ providerRef: session.providerRef })
    .where(eq(orders.id, order.id));

  return c.json(
    {
      order: {
        id: order.id,
        orderType: order.orderType,
        courseId: order.courseId,
        targetPlanTier: order.targetPlanTier,
        billingCycle: order.billingCycle,
        amountIdr: order.amountIdr,
        platformFeeIdr: order.platformFeeIdr,
        creatorNetIdr: order.creatorNetIdr,
        status: order.status,
        provider: order.provider,
        providerRef: session.providerRef
      },
      checkoutUrl: session.checkoutUrl,
      mode: session.mode
    },
    201
  );
});
