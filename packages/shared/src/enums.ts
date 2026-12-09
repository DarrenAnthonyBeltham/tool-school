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

export const ORDER_STATUSES = ['PENDING', 'PAID', 'FAILED', 'EXPIRED'] as const;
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
