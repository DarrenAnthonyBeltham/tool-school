import { z } from 'zod';
import {
  billingCycleSchema,
  orderTypeSchema,
  paymentProviderSchema,
  planTierSchema,
  type OrderType
} from '../enums';

export const checkoutRequestSchema = z
  .object({
    orderType: orderTypeSchema,
    courseId: z.string().uuid().optional(),
    courseSlug: z.string().min(3).max(120).optional(),
    targetPlanTier: z.enum(['PRO', 'MAX']).optional(),
    billingCycle: billingCycleSchema.optional().default('MONTHLY'),
    promoCode: z
      .string()
      .trim()
      .min(3)
      .max(32)
      .regex(/^[A-Za-z0-9_-]+$/, 'Promo code can only contain letters, numbers, dashes, or underscores')
      .optional()
      .or(z.literal(''))
  })
  .superRefine((data, ctx) => {
    if (data.orderType === 'COURSE_PURCHASE' && !data.courseId && !data.courseSlug) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['courseId'],
        message: 'courseId or courseSlug is required for COURSE_PURCHASE'
      });
    }
  });

export type CheckoutRequestInput = z.infer<typeof checkoutRequestSchema>;

export const changeSubscriptionSchema = z.object({
  targetPlanTier: planTierSchema,
  billingCycle: billingCycleSchema.optional().default('MONTHLY'),
  immediate: z.boolean().optional().default(false)
});

export type ChangeSubscriptionInput = z.infer<typeof changeSubscriptionSchema>;

export const midtransWebhookBodySchema = z.object({
  order_id: z.string().uuid(),
  status_code: z.string().min(1),
  gross_amount: z.string().min(1),
  signature_key: z.string().min(1),
  transaction_status: z.string().min(1),
  transaction_id: z.string().min(1).optional(),
  fraud_status: z.string().optional()
});

export type MidtransWebhookBody = z.infer<typeof midtransWebhookBodySchema>;

export const stripeWebhookBodySchema = z.object({
  id: z.string().min(1),
  type: z.string().min(1),
  data: z.object({
    object: z.object({
      id: z.string().min(1),
      payment_status: z.string().optional(),
      amount_total: z.number().int().nonnegative().optional(),
      metadata: z
        .object({
          orderId: z.string().uuid().optional(),
          userId: z.string().uuid().optional(),
          orderType: orderTypeSchema.optional(),
          courseId: z.string().uuid().optional(),
          targetPlanTier: planTierSchema.optional(),
          billingCycle: billingCycleSchema.optional()
        })
        .optional()
    })
  })
});

export type StripeWebhookBody = z.infer<typeof stripeWebhookBodySchema>;

export const webhookProviderQuerySchema = z.object({
  provider: paymentProviderSchema.optional()
});

export interface OrderFeeBreakdown {
  amountIdr: number;
  platformFeeIdr: number;
  creatorNetIdr: number;
}

export function calculateOrderFees(
  amountIdr: number,
  orderType: OrderType,
  platformFeePercent = 10
): OrderFeeBreakdown {
  if (!Number.isInteger(amountIdr) || amountIdr < 0) {
    throw new Error('amountIdr must be a non-negative integer');
  }

  if (orderType !== 'COURSE_PURCHASE') {
    return {
      amountIdr,
      platformFeeIdr: amountIdr,
      creatorNetIdr: 0
    };
  }

  const platformFeeIdr = Math.round((amountIdr * platformFeePercent) / 100);
  const creatorNetIdr = amountIdr - platformFeeIdr;

  return {
    amountIdr,
    platformFeeIdr,
    creatorNetIdr
  };
}

export const promoDiscountTypeSchema = z.enum(['PERCENT', 'FIXED_IDR']);
export type PromoDiscountType = z.infer<typeof promoDiscountTypeSchema>;

export const validatePromoCodeSchema = z.object({
  code: z.string().trim().min(3).max(32),
  orderType: orderTypeSchema,
  courseId: z.string().uuid().optional(),
  courseSlug: z.string().min(3).max(120).optional(),
  targetPlanTier: z.enum(['PRO', 'MAX']).optional(),
  billingCycle: billingCycleSchema.optional().default('MONTHLY')
});

export type ValidatePromoCodeInput = z.infer<typeof validatePromoCodeSchema>;

export const createPromoCodeSchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(3)
      .max(32)
      .regex(/^[A-Za-z0-9_-]+$/, 'Promo code can only contain letters, numbers, dashes, or underscores')
      .transform((value) => value.toUpperCase()),
    discountType: promoDiscountTypeSchema,
    discountValue: z.number().int().min(1),
    maxUses: z.number().int().min(1).max(100000).nullable().optional(),
    minAmountIdr: z.number().int().min(0).default(0),
    expiresAt: z.string().datetime().nullable().optional()
  })
  .superRefine((data, ctx) => {
    if (data.discountType === 'PERCENT' && data.discountValue > 90) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['discountValue'],
        message: 'Percent discount cannot exceed 90%'
      });
    }
  });

export type CreatePromoCodeInput = z.infer<typeof createPromoCodeSchema>;

export const togglePromoCodeSchema = z.object({
  isActive: z.boolean()
});

export type TogglePromoCodeInput = z.infer<typeof togglePromoCodeSchema>;

export function calculatePromoDiscountIdr(params: {
  baseAmountIdr: number;
  discountType: PromoDiscountType;
  discountValue: number;
}): { discountIdr: number; finalAmountIdr: number } {
  const base = Math.max(0, Math.round(params.baseAmountIdr));
  if (base === 0) {
    return { discountIdr: 0, finalAmountIdr: 0 };
  }
  const rawDiscount =
    params.discountType === 'PERCENT'
      ? Math.round((base * Math.min(90, Math.max(0, params.discountValue))) / 100)
      : Math.max(0, params.discountValue);
  const maxDiscount = Math.max(0, base - 1000);
  const discountIdr = Math.min(rawDiscount, maxDiscount);
  return {
    discountIdr,
    finalAmountIdr: base - discountIdr
  };
}
