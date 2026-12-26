import { z } from 'zod';

export const USER_ROLES = ['STUDENT', 'CREATOR', 'ADMIN'] as const;
export const userRoleSchema = z.enum(USER_ROLES);
export type UserRole = z.infer<typeof userRoleSchema>;

export const PLAN_TIERS = ['FREE', 'PRO', 'MAX'] as const;
export const planTierSchema = z.enum(PLAN_TIERS);
export type PlanTier = z.infer<typeof planTierSchema>;

export const BILLING_CYCLES = ['MONTHLY', 'ANNUAL'] as const;
export const billingCycleSchema = z.enum(BILLING_CYCLES);
export type BillingCycle = z.infer<typeof billingCycleSchema>;

export const COURSE_CATEGORIES = [
  'Applied AI Engineering',
  'Modern Software Engineering',
  'Developer Tools',
  'Technical Interview Prep'
] as const;
export const courseCategorySchema = z.enum(COURSE_CATEGORIES);
export type CourseCategory = z.infer<typeof courseCategorySchema>;

export function formatCourseCategoriesList(
  categories: readonly string[] = COURSE_CATEGORIES
): string {
  return new Intl.ListFormat('en', {
    style: 'long',
    type: 'conjunction'
  }).format(categories);
}

export const COURSE_LEVELS = ['BEGINNER', 'INTERMEDIATE', 'ADVANCED'] as const;
export const courseLevelSchema = z.enum(COURSE_LEVELS);
export type CourseLevel = z.infer<typeof courseLevelSchema>;

export const COURSE_SORT_OPTIONS = [
  'newest',
  'popular',
  'rating',
  'price_asc',
  'price_desc'
] as const;
export const courseSortSchema = z.enum(COURSE_SORT_OPTIONS);
export type CourseSortOption = z.infer<typeof courseSortSchema>;

export const COURSE_STATUSES = ['DRAFT', 'PUBLISHED', 'ARCHIVED'] as const;
export const courseStatusSchema = z.enum(COURSE_STATUSES);
export type CourseStatus = z.infer<typeof courseStatusSchema>;

export const CHAPTER_INDEX_STATUSES = ['DRAFT', 'INDEXING', 'READY', 'FAILED'] as const;
export const chapterIndexStatusSchema = z.enum(CHAPTER_INDEX_STATUSES);
export type ChapterIndexStatus = z.infer<typeof chapterIndexStatusSchema>;

export const ENROLLMENT_STATUSES = ['ACTIVE', 'REVOKED'] as const;
export const enrollmentStatusSchema = z.enum(ENROLLMENT_STATUSES);
export type EnrollmentStatus = z.infer<typeof enrollmentStatusSchema>;

export const ORDER_TYPES = [
  'COURSE_PURCHASE',
  'AI_PRO_SUBSCRIPTION',
  'AI_MAX_SUBSCRIPTION'
] as const;
export const orderTypeSchema = z.enum(ORDER_TYPES);
export type OrderType = z.infer<typeof orderTypeSchema>;

export const ORDER_STATUSES = ['PENDING', 'PAID', 'FAILED', 'EXPIRED', 'REFUNDED'] as const;
export const orderStatusSchema = z.enum(ORDER_STATUSES);
export type OrderStatus = z.infer<typeof orderStatusSchema>;

export const PAYMENT_PROVIDERS = ['MIDTRANS', 'STRIPE'] as const;
export const paymentProviderSchema = z.enum(PAYMENT_PROVIDERS);
export type PaymentProviderName = z.infer<typeof paymentProviderSchema>;

export const AI_ACTION_TYPES = ['TUTOR_CHAT', 'AUTO_QUIZ', 'CHAPTER_SUMMARY'] as const;
export const aiActionTypeSchema = z.enum(AI_ACTION_TYPES);
export type AiActionType = z.infer<typeof aiActionTypeSchema>;

export const AI_STUDY_MODES = ['STANDARD', 'ARCHITECT', 'INTERVIEW'] as const;
export const aiStudyModeSchema = z.enum(AI_STUDY_MODES);
export type AiStudyMode = z.infer<typeof aiStudyModeSchema>;

export const QUIZ_DIFFICULTIES = ['STANDARD', 'APPLIED', 'INTERVIEW'] as const;
export const quizDifficultySchema = z.enum(QUIZ_DIFFICULTIES);
export type QuizDifficulty = z.infer<typeof quizDifficultySchema>;

export const LAB_SUBMISSION_STATUSES = ['SUBMITTED', 'PASSED', 'NEEDS_REVISION'] as const;
export const labSubmissionStatusSchema = z.enum(LAB_SUBMISSION_STATUSES);
export type LabSubmissionStatus = z.infer<typeof labSubmissionStatusSchema>;

export const NOTIFICATION_CHANNELS = ['EMAIL', 'WHATSAPP'] as const;
export const notificationChannelSchema = z.enum(NOTIFICATION_CHANNELS);
export type NotificationChannel = z.infer<typeof notificationChannelSchema>;

export const NOTIFICATION_EVENT_TYPES = [
  'WELCOME_ENROLLMENT',
  'LAB_COMPLETED',
  'CERTIFICATE_ISSUED',
  'PROGRESS_NUDGE'
] as const;
export const notificationEventTypeSchema = z.enum(NOTIFICATION_EVENT_TYPES);
export type NotificationEventType = z.infer<typeof notificationEventTypeSchema>;

export const NOTIFICATION_STATUSES = ['SENT', 'LOG_ONLY', 'SKIPPED', 'FAILED'] as const;
export const notificationStatusSchema = z.enum(NOTIFICATION_STATUSES);
export type NotificationStatus = z.infer<typeof notificationStatusSchema>;

export const ANALYTICS_EVENT_NAMES = [
  'page_view',
  'pricing_view',
  'free_enroll',
  'checkout_start',
  'chapter_complete',
  'lab_submit',
  'lab_pass',
  'cert_claim',
  'cert_share',
  'paid_convert',
  'referral_signup'
] as const;
export const analyticsEventNameSchema = z.enum(ANALYTICS_EVENT_NAMES);
export type AnalyticsEventName = z.infer<typeof analyticsEventNameSchema>;

export const CHAT_MESSAGE_ROLES = ['user', 'assistant', 'system'] as const;
export const chatMessageRoleSchema = z.enum(CHAT_MESSAGE_ROLES);
export type ChatMessageRole = z.infer<typeof chatMessageRoleSchema>;

export const CHAT_FEEDBACK_RATINGS = ['up', 'down'] as const;
export const chatFeedbackRatingSchema = z.enum(CHAT_FEEDBACK_RATINGS);
export type ChatFeedbackRating = z.infer<typeof chatFeedbackRatingSchema>;

export const CHAT_PAGE_MODES = [
  'chapter',
  'lab',
  'quiz',
  'global',
  'architecture_3d'
] as const;
export const chatPageModeSchema = z.enum(CHAT_PAGE_MODES);
export type ChatPageMode = z.infer<typeof chatPageModeSchema>;

export const CHAT_QUIZ_STATUSES = ['in_progress', 'submitted'] as const;
export const chatQuizStatusSchema = z.enum(CHAT_QUIZ_STATUSES);
export type ChatQuizStatus = z.infer<typeof chatQuizStatusSchema>;

export const CHAPTER_CHUNK_TYPES = ['concept', 'code', 'lab', 'pdf'] as const;
export const chapterChunkTypeSchema = z.enum(CHAPTER_CHUNK_TYPES);
export type ChapterChunkType = z.infer<typeof chapterChunkTypeSchema>;

export const PAYOUT_REQUEST_STATUSES = [
  'PENDING',
  'APPROVED',
  'PAID',
  'REJECTED'
] as const;
export const payoutRequestStatusSchema = z.enum(PAYOUT_REQUEST_STATUSES);
export type PayoutRequestStatus = z.infer<typeof payoutRequestStatusSchema>;
