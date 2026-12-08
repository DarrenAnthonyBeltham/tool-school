import { aiUsageLogs, courses, enrollments, orders, users } from '@tool-school/db';
import { AppError } from '@tool-school/shared';
import { and, desc, eq, gte, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { env } from '../env';
import { db } from '../lib/db';
import { generateInvoicePdfBuffer } from '../lib/invoice-pdf';
import { parseUuidParam } from '../lib/validation';
import { getAuthenticatedUser, requireAuth } from '../middleware/auth';
import type { AppBindings } from '../types';

export const billingRoutes = new Hono<AppBindings>();

billingRoutes.use('*', requireAuth);

function getMonthRangeUtc(now = new Date()): { start: Date; nextReset: Date } {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0));
  const nextReset = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 0, 0, 0, 0)
  );
  return { start, nextReset };
}

billingRoutes.get('/overview', async (c) => {
  const user = getAuthenticatedUser(c);
  const { start, nextReset } = getMonthRangeUtc();

  const [freshUserRows, ownedCourses, orderHistory, usageRows] = await Promise.all([
    db
      .select({ planTier: users.planTier })
      .from(users)
      .where(eq(users.id, user.id))
      .limit(1),
    db
      .select({
        enrollmentId: enrollments.id,
        enrolledAt: enrollments.enrolledAt,
        courseId: courses.id,
        courseSlug: courses.slug,
        courseTitle: courses.title,
        category: courses.category,
        level: courses.level
      })
      .from(enrollments)
      .innerJoin(courses, eq(enrollments.courseId, courses.id))
      .where(and(eq(enrollments.userId, user.id), eq(enrollments.status, 'ACTIVE')))
      .orderBy(desc(enrollments.enrolledAt)),
    db
      .select({
        id: orders.id,
        orderType: orders.orderType,
        courseId: orders.courseId,
        courseTitle: courses.title,
        courseSlug: courses.slug,
        amountIdr: orders.amountIdr,
        platformFeeIdr: orders.platformFeeIdr,
        creatorNetIdr: orders.creatorNetIdr,
        status: orders.status,
        provider: orders.provider,
        providerRef: orders.providerRef,
        createdAt: orders.createdAt,
        paidAt: orders.paidAt
      })
      .from(orders)
      .leftJoin(courses, eq(orders.courseId, courses.id))
      .where(eq(orders.userId, user.id))
      .orderBy(desc(orders.createdAt)),
    db
      .select({
        messagesUsed: sql<number>`count(*)::int`,
        promptTokens: sql<number>`coalesce(sum(${aiUsageLogs.promptTokens}), 0)::int`,
        completionTokens: sql<number>`coalesce(sum(${aiUsageLogs.completionTokens}), 0)::int`
      })
      .from(aiUsageLogs)
      .where(and(eq(aiUsageLogs.userId, user.id), gte(aiUsageLogs.createdAt, start)))
  ]);

  const planTier = freshUserRows[0]?.planTier ?? user.planTier;
  const monthlyMessageLimit =
    planTier === 'PRO'
      ? env.AI_PRO_MONTHLY_MESSAGE_LIMIT
      : env.AI_FREE_MONTHLY_MESSAGE_LIMIT;

  const usage = usageRows[0] ?? {
    messagesUsed: 0,
    promptTokens: 0,
    completionTokens: 0
  };

  return c.json({
    subscription: {
      planTier,
      aiProPriceIdr: env.AI_PRO_PRICE_IDR
    },
    quota: {
      messagesUsed: usage.messagesUsed,
      monthlyMessageLimit,
      totalTokensUsed: usage.promptTokens + usage.completionTokens,
      resetsAt: nextReset.toISOString()
    },
    ownedCourses,
    orders: orderHistory
  });
});

billingRoutes.get('/orders/:orderId/invoice', async (c) => {
  const user = getAuthenticatedUser(c);
  const orderId = parseUuidParam(c.req.param('orderId'), 'orderId');

  const rows = await db
    .select({
      order: orders,
      courseTitle: courses.title,
      customerName: users.name,
      customerEmail: users.email
    })
    .from(orders)
    .innerJoin(users, eq(orders.userId, users.id))
    .leftJoin(courses, eq(orders.courseId, courses.id))
    .where(eq(orders.id, orderId))
    .limit(1);

  const record = rows[0];
  if (!record) {
    throw new AppError('NOT_FOUND', 404, 'Order not found');
  }

  if (record.order.userId !== user.id && user.role !== 'ADMIN') {
    throw new AppError('FORBIDDEN', 403, 'You do not have access to this invoice');
  }

  if (record.order.status !== 'PAID' || !record.order.paidAt) {
    throw new AppError(
      'CONFLICT',
      409,
      'Invoice is only available for settled PAID orders'
    );
  }

  const shortId = record.order.id.slice(0, 8).toUpperCase();
  const invoiceNumber = `INV-${record.order.paidAt.getUTCFullYear()}-${shortId}`;
  const itemTitle =
    record.order.orderType === 'COURSE_PURCHASE'
      ? (record.courseTitle ?? 'Tool School Course')
      : 'Tool School AI Pro Subscription (Monthly)';

  const pdfBuffer = await generateInvoicePdfBuffer({
    invoiceNumber,
    orderId: record.order.id,
    customerName: record.customerName,
    customerEmail: record.customerEmail,
    orderType: record.order.orderType,
    itemTitle,
    amountIdr: record.order.amountIdr,
    platformFeeIdr: record.order.platformFeeIdr,
    creatorNetIdr: record.order.creatorNetIdr,
    provider: record.order.provider,
    providerRef: record.order.providerRef,
    paidAt: record.order.paidAt
  });

  return new Response(new Uint8Array(pdfBuffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${invoiceNumber}.pdf"`,
      'Cache-Control': 'private, no-store'
    }
  });
});

billingRoutes.post('/orders/:orderId/verify', async (c) => {
  const user = getAuthenticatedUser(c);
  const orderId = parseUuidParam(c.req.param('orderId'), 'orderId');

  const rows = await db
    .select({
      order: orders,
      courseSlug: courses.slug,
      courseTitle: courses.title
    })
    .from(orders)
    .leftJoin(courses, eq(orders.courseId, courses.id))
    .where(eq(orders.id, orderId))
    .limit(1);

  const record = rows[0];
  if (!record) {
    throw new AppError('NOT_FOUND', 404, 'Order not found');
  }

  if (record.order.userId !== user.id && user.role !== 'ADMIN') {
    throw new AppError('FORBIDDEN', 403, 'You do not have access to this order');
  }

  let currentStatus = record.order.status;

  if (currentStatus === 'PENDING' && env.MIDTRANS_SERVER_KEY) {
    const midtransBaseUrl = env.MIDTRANS_IS_PRODUCTION
      ? 'https://api.midtrans.com'
      : 'https://api.sandbox.midtrans.com';
    const authHeader = Buffer.from(`${env.MIDTRANS_SERVER_KEY}:`).toString('base64');

    const statusRes = await fetch(`${midtransBaseUrl}/v2/${orderId}/status`, {
      headers: {
        Accept: 'application/json',
        Authorization: `Basic ${authHeader}`
      }
    });

    if (statusRes.ok) {
      const payload = (await statusRes.json()) as {
        transaction_status?: string;
        fraud_status?: string;
        transaction_id?: string;
      };

      const isSettled =
        payload.transaction_status === 'settlement' ||
        (payload.transaction_status === 'capture' && payload.fraud_status !== 'challenge');

      if (isSettled) {
        const now = new Date();
        await db.transaction(async (tx) => {
          await tx
            .update(orders)
            .set({
              status: 'PAID',
              paidAt: now,
              providerRef: payload.transaction_id ?? record.order.providerRef
            })
            .where(eq(orders.id, orderId));

          if (record.order.orderType === 'COURSE_PURCHASE' && record.order.courseId) {
            const existing = await tx
              .select({ id: enrollments.id })
              .from(enrollments)
              .where(
                and(
                  eq(enrollments.userId, record.order.userId),
                  eq(enrollments.courseId, record.order.courseId)
                )
              )
              .limit(1);

            if (existing[0]) {
              await tx
                .update(enrollments)
                .set({ status: 'ACTIVE', enrolledAt: now })
                .where(eq(enrollments.id, existing[0].id));
            } else {
              await tx.insert(enrollments).values({
                userId: record.order.userId,
                courseId: record.order.courseId,
                status: 'ACTIVE',
                enrolledAt: now
              });
            }
          } else if (record.order.orderType !== 'COURSE_PURCHASE') {
            await tx
              .update(users)
              .set({ planTier: 'PRO' })
              .where(eq(users.id, record.order.userId));
          }
        });

        currentStatus = 'PAID';
      }
    }
  }

  return c.json({
    orderId: record.order.id,
    status: currentStatus,
    orderType: record.order.orderType,
    courseSlug: record.courseSlug,
    courseTitle: record.courseTitle
  });
});