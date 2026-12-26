import { pgEnum } from 'drizzle-orm/pg-core';
import {
  AI_ACTION_TYPES,
  BILLING_CYCLES,
  CHAPTER_INDEX_STATUSES,
  COURSE_LEVELS,
  COURSE_STATUSES,
  ENROLLMENT_STATUSES,
  LAB_SUBMISSION_STATUSES,
  NOTIFICATION_CHANNELS,
  NOTIFICATION_EVENT_TYPES,
  NOTIFICATION_STATUSES,
  ORDER_STATUSES,
  ORDER_TYPES,
  PAYMENT_PROVIDERS,
  PAYOUT_REQUEST_STATUSES,
  PLAN_TIERS,
  USER_ROLES
} from '@tool-school/shared';

export const userRoleEnum = pgEnum('user_role', USER_ROLES);
export const planTierEnum = pgEnum('plan_tier', PLAN_TIERS);
export const billingCycleEnum = pgEnum('billing_cycle', BILLING_CYCLES);
export const courseLevelEnum = pgEnum('course_level', COURSE_LEVELS);
export const courseStatusEnum = pgEnum('course_status', COURSE_STATUSES);
export const chapterIndexStatusEnum = pgEnum('chapter_index_status', CHAPTER_INDEX_STATUSES);
export const enrollmentStatusEnum = pgEnum('enrollment_status', ENROLLMENT_STATUSES);
export const orderTypeEnum = pgEnum('order_type', ORDER_TYPES);
export const orderStatusEnum = pgEnum('order_status', ORDER_STATUSES);
export const paymentProviderEnum = pgEnum('payment_provider', PAYMENT_PROVIDERS);
export const aiActionTypeEnum = pgEnum('ai_action_type', AI_ACTION_TYPES);
export const labSubmissionStatusEnum = pgEnum(
  'lab_submission_status',
  LAB_SUBMISSION_STATUSES
);
export const notificationChannelEnum = pgEnum(
  'notification_channel',
  NOTIFICATION_CHANNELS
);
export const notificationEventTypeEnum = pgEnum(
  'notification_event_type',
  NOTIFICATION_EVENT_TYPES
);
export const notificationStatusEnum = pgEnum(
  'notification_status',
  NOTIFICATION_STATUSES
);
export const payoutRequestStatusEnum = pgEnum(
  'payout_request_status',
  PAYOUT_REQUEST_STATUSES
);
