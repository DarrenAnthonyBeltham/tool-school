import { courses, orders, users } from '@tool-school/db';
import { AppError, formatSubscriptionOrderLabel } from '@tool-school/shared';
import { eq } from 'drizzle-orm';
import { env } from '../../env';
import { db } from '../../lib/db';
import { generateInvoicePdfBuffer } from '../../lib/invoice-pdf';

export async function buildPaidOrderInvoicePdfResponse(
  orderId: string,
  ifNoneMatchHeader?: string | null
): Promise<Response> {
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

  if (record.order.status !== 'PAID' || !record.order.paidAt) {
    throw new AppError('CONFLICT', 409, 'Invoice is only available for settled PAID orders');
  }

  const etag = `"inv-${record.order.id}-${record.order.paidAt.getTime()}"`;
  if (ifNoneMatchHeader && ifNoneMatchHeader === etag) {
    return new Response(null, {
      status: 304,
      headers: {
        ETag: etag,
        'Cache-Control': 'private, max-age=300'
      }
    });
  }

  const shortId = record.order.id.slice(0, 8).toUpperCase();
  const invoiceNumber = `INV-${record.order.paidAt.getUTCFullYear()}-${shortId}`;
  const itemTitle =
    record.order.orderType === 'COURSE_PURCHASE'
      ? (record.courseTitle ?? 'Tool School Course')
      : formatSubscriptionOrderLabel(
          record.order.orderType,
          record.order.targetPlanTier,
          record.order.billingCycle
        );

  const pdfBuffer = await generateInvoicePdfBuffer({
    invoiceNumber,
    orderId: record.order.id,
    customerName: record.customerName,
    customerEmail: record.customerEmail,
    orderType: record.order.orderType,
    targetPlanTier: record.order.targetPlanTier,
    billingCycle: record.order.billingCycle,
    itemTitle,
    amountIdr: record.order.amountIdr,
    platformFeeIdr: record.order.platformFeeIdr,
    creatorNetIdr: record.order.creatorNetIdr,
    provider: record.order.provider,
    providerRef: record.order.providerRef,
    paidAt: record.order.paidAt,
    vatPercent: env.INVOICE_VAT_PERCENT,
    companyNpwp: env.COMPANY_NPWP ?? null
  });

  return new Response(new Uint8Array(pdfBuffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${invoiceNumber}.pdf"`,
      ETag: etag,
      'Cache-Control': 'private, max-age=300'
    }
  });
}
