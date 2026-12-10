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
    billingCycle: billingCycleSchema.optional().default('MONTHLY')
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
