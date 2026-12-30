import { desc, sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid
} from 'drizzle-orm/pg-core';
import { users } from './auth';
import { chatMessages, chatThreads } from './chat';
import {
  aiActionTypeEnum,
  billingCycleEnum,
  orderStatusEnum,
  orderTypeEnum,
  paymentProviderEnum,
  payoutRequestStatusEnum,
  planTierEnum
} from './enums';
import { chapters, courses } from './learning';

export const orders = pgTable(
  'orders',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    courseId: uuid('course_id').references(() => courses.id, { onDelete: 'restrict' }),
    orderType: orderTypeEnum('order_type').notNull(),
    targetPlanTier: planTierEnum('target_plan_tier'),
    billingCycle: billingCycleEnum('billing_cycle'),
    amountIdr: integer('amount_idr').notNull(),
    discountIdr: integer('discount_idr').notNull().default(0),
    promoCode: text('promo_code'),
    platformFeeIdr: integer('platform_fee_idr').notNull(),
    creatorNetIdr: integer('creator_net_idr').notNull(),
    status: orderStatusEnum('status').notNull().default('PENDING'),
    provider: paymentProviderEnum('provider').notNull(),
    providerRef: text('provider_ref').unique(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    paidAt: timestamp('paid_at', { withTimezone: true })
  },
  (table) => [
    index('orders_user_id_created_at_idx').on(table.userId, desc(table.createdAt)),
    index('orders_course_id_status_idx').on(table.courseId, table.status)
  ]
);

export const creatorPayoutLedger = pgTable(
  'creator_payout_ledger',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    creatorId: uuid('creator_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    orderId: uuid('order_id')
      .notNull()
      .unique()
      .references(() => orders.id, { onDelete: 'restrict' }),
    grossIdr: integer('gross_idr').notNull(),
    platformFeeIdr: integer('platform_fee_idr').notNull(),
    netIdr: integer('net_idr').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [index('creator_payout_ledger_creator_id_idx').on(table.creatorId)]
);

export const webhookEvents = pgTable('webhook_events', {
  id: uuid('id').defaultRandom().primaryKey(),
  provider: paymentProviderEnum('provider').notNull(),
  eventId: text('event_id').notNull().unique(),
  eventType: text('event_type').notNull(),
  payloadJson: jsonb('payload_json').$type<Record<string, unknown>>().notNull(),
  processedAt: timestamp('processed_at', { withTimezone: true }).notNull().defaultNow()
});

export const aiUsageLogs = pgTable(
  'ai_usage_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    courseId: uuid('course_id').references(() => courses.id, { onDelete: 'cascade' }),
    chapterId: uuid('chapter_id').references(() => chapters.id, { onDelete: 'set null' }),
    threadId: uuid('thread_id').references(() => chatThreads.id, { onDelete: 'set null' }),
    messageId: uuid('message_id').references(() => chatMessages.id, { onDelete: 'set null' }),
    tier: planTierEnum('tier'),
    actionType: aiActionTypeEnum('action_type').notNull(),
    model: text('model').notNull(),
    openRouterGenerationId: text('openrouter_generation_id'),
    promptTokens: integer('prompt_tokens').notNull(),
    completionTokens: integer('completion_tokens').notNull(),
    costUsd: numeric('cost_usd', { precision: 12, scale: 6 }).notNull(),
    latencyMs: integer('latency_ms'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index('ai_usage_logs_user_id_created_at_idx').on(table.userId, desc(table.createdAt)),
    index('ai_usage_logs_user_action_created_idx').on(
      table.userId,
      table.actionType,
      desc(table.createdAt)
    ),
    index('ai_usage_logs_thread_id_idx').on(table.threadId)
  ]
);

export const promoCodes = pgTable(
  'promo_codes',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    code: text('code').notNull().unique(),
    discountType: text('discount_type').notNull(),
    discountValue: integer('discount_value').notNull(),
    maxUses: integer('max_uses'),
    usedCount: integer('used_count').notNull().default(0),
    minAmountIdr: integer('min_amount_idr').notNull().default(0),
    expiresAt: timestamp('expires_at', { withTimezone: true }),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [index('promo_codes_is_active_idx').on(table.isActive)]
);

export const creatorPayoutRequests = pgTable(
  'creator_payout_requests',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    creatorId: uuid('creator_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    amountIdr: integer('amount_idr').notNull(),
    bankName: text('bank_name').notNull(),
    accountNumber: text('account_number').notNull(),
    accountHolder: text('account_holder').notNull(),
    status: payoutRequestStatusEnum('status').notNull().default('PENDING'),
    adminNote: text('admin_note'),
    processedBy: uuid('processed_by').references(() => users.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    processedAt: timestamp('processed_at', { withTimezone: true })
  },
  (table) => [
    index('creator_payout_requests_creator_created_idx').on(
      table.creatorId,
      desc(table.createdAt)
    ),
    index('creator_payout_requests_status_created_idx').on(table.status, table.createdAt),
    check('creator_payout_requests_amount_positive_check', sql`${table.amountIdr} > 0`)
  ]
);

export const referralRewards = pgTable(
  'referral_rewards',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    referrerUserId: uuid('referrer_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    referredUserId: uuid('referred_user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    triggerOrderId: uuid('trigger_order_id')
      .notNull()
      .unique()
      .references(() => orders.id, { onDelete: 'cascade' }),
    promoCode: text('promo_code').notNull().unique(),
    discountPercent: integer('discount_percent').notNull().default(15),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex('referral_rewards_referrer_referred_uniq').on(
      table.referrerUserId,
      table.referredUserId
    ),
    index('referral_rewards_referrer_created_idx').on(
      table.referrerUserId,
      desc(table.createdAt)
    )
  ]
);
