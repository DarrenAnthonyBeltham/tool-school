import {
  getPlanDefinition,
  resolvePlanTierFromOrder,
  type BillingCycle,
  type OrderType,
  type PaymentProviderName,
  type PlanTier
} from '@tool-school/shared';
import PDFDocument from 'pdfkit';

export interface InvoicePdfInput {
  invoiceNumber: string;
  orderId: string;
  customerName: string;
  customerEmail: string;
  orderType: OrderType;
  targetPlanTier?: PlanTier | null;
  billingCycle?: BillingCycle | null;
  itemTitle: string;
  amountIdr: number;
  platformFeeIdr: number;
  creatorNetIdr: number;
  provider: PaymentProviderName;
  providerRef: string | null;
  paidAt: Date;
  vatPercent?: number;
  companyNpwp?: string | null;
}

function formatInvoiceIdr(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0
  }).format(amount);
}

function formatInvoiceTypeLabel(input: InvoicePdfInput): string {
  if (input.orderType === 'COURSE_PURCHASE') {
    return 'One-Time Course';
  }
  const tier =
    resolvePlanTierFromOrder(input.orderType, input.targetPlanTier) ?? 'PRO';
  const planName = getPlanDefinition(tier).name;
  const cycleLabel = input.billingCycle === 'ANNUAL' ? 'Annual' : 'Monthly';
  return `${planName} ${cycleLabel}`;
}

export async function generateInvoicePdfBuffer(input: InvoicePdfInput): Promise<Buffer> {
  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 54 });
    const chunks: Buffer[] = [];

    doc.on('data', (chunk: Buffer) => {
      chunks.push(chunk);
    });
    doc.on('end', () => {
      resolve(Buffer.concat(chunks));
    });
    doc.on('error', (error: Error) => {
      reject(error);
    });

    doc.fontSize(20).fillColor('#18181B').text('TOOL SCHOOL', { continued: false });
    doc.fontSize(10).fillColor('#71717A').text('PT Tool School Edukasi Teknologi · Technical Playbooks & Verified Labs');
    if (input.companyNpwp && input.companyNpwp.trim().length > 0) {
      doc.fontSize(9).fillColor('#71717A').text(`NPWP: ${input.companyNpwp.trim()}`);
    }

    doc.moveDown(1.5);
    doc.fontSize(16).fillColor('#18181B').text('PAYMENT INVOICE');
    doc.moveDown(0.5);

    doc.fontSize(10).fillColor('#3F3F46');
    doc.text(`Invoice Number: ${input.invoiceNumber}`);
    doc.text(`Order ID: ${input.orderId}`);
    doc.text(`Paid Date (UTC): ${input.paidAt.toISOString().slice(0, 19).replace('T', ' ')}`);
    doc.text(`Payment Provider: ${input.provider}${input.providerRef ? ` (${input.providerRef})` : ''}`);
    doc.text('Status: PAID');

    doc.moveDown(1.5);
    doc.fontSize(11).fillColor('#18181B').text('Billed To');
    doc.fontSize(10).fillColor('#3F3F46').text(input.customerName);
    doc.text(input.customerEmail);

    doc.moveDown(1.5);
    doc.moveTo(54, doc.y).lineTo(541, doc.y).strokeColor('#E4E4E7').stroke();
    doc.moveDown(0.8);

    const rowY = doc.y;
    doc.fontSize(10).fillColor('#71717A').text('DESCRIPTION', 54, rowY);
    doc.text('TYPE', 330, rowY);
    doc.text('AMOUNT', 430, rowY, { width: 111, align: 'right' });

    doc.moveDown(0.6);
    doc.moveTo(54, doc.y).lineTo(541, doc.y).strokeColor('#E4E4E7').stroke();
    doc.moveDown(0.8);

    const itemY = doc.y;
    doc.fontSize(11).fillColor('#18181B').text(input.itemTitle, 54, itemY, { width: 260 });
    doc.fontSize(10).fillColor('#52525B').text(formatInvoiceTypeLabel(input), 330, itemY);
    doc.fontSize(11).fillColor('#18181B').text(formatInvoiceIdr(input.amountIdr), 430, itemY, {
      width: 111,
      align: 'right'
    });

    doc.moveDown(2);
    doc.moveTo(54, doc.y).lineTo(541, doc.y).strokeColor('#E4E4E7').stroke();
    doc.moveDown(1);

    const vatPercent = input.vatPercent ?? 0;
    if (vatPercent > 0 && input.amountIdr > 0) {
      const dppIdr = Math.round(input.amountIdr / (1 + vatPercent / 100));
      const vatIdr = input.amountIdr - dppIdr;

      const subY = doc.y;
      doc.fontSize(10).fillColor('#52525B').text('Subtotal (DPP)', 330, subY);
      doc.fontSize(10).fillColor('#52525B').text(formatInvoiceIdr(dppIdr), 430, subY, {
        width: 111,
        align: 'right'
      });
      doc.moveDown(0.5);

      const vatY = doc.y;
      doc.fontSize(10).fillColor('#52525B').text(`PPN (${vatPercent}%)`, 330, vatY);
      doc.fontSize(10).fillColor('#52525B').text(formatInvoiceIdr(vatIdr), 430, vatY, {
        width: 111,
        align: 'right'
      });
      doc.moveDown(0.8);
    }

    const totalY = doc.y;
    doc.fontSize(12).fillColor('#18181B').text('Total Paid', 330, totalY);
    doc.fontSize(12).fillColor('#18181B').text(formatInvoiceIdr(input.amountIdr), 430, totalY, {
      width: 111,
      align: 'right'
    });

    if (vatPercent <= 0) {
      doc.moveDown(0.6);
      doc
        .fontSize(9)
        .fillColor('#71717A')
        .text('Tax status: Non-PKP (PPN 0% — not subject to Indonesian VAT).', 54, doc.y);
    }

    if (input.orderType === 'COURSE_PURCHASE') {
      doc.moveDown(0.8);
      doc.fontSize(9).fillColor('#71717A').text(
        `Includes creator share (${formatInvoiceIdr(input.creatorNetIdr)}) and platform service fee (${formatInvoiceIdr(input.platformFeeIdr)}).`,
        54,
        doc.y
      );
    }

    doc.moveDown(3);
    doc
      .fontSize(9)
      .fillColor('#71717A')
      .text(
        'This invoice was generated electronically by Tool School and is valid without a physical signature.',
        54,
        doc.y
      );

    doc.end();
  });
}
