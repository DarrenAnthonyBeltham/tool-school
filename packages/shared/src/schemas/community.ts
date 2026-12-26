import { z } from 'zod';
import {
  analyticsEventNameSchema,
  courseLevelSchema,
  labSubmissionStatusSchema,
  notificationChannelSchema
} from '../enums';
import { slugSchema } from './course';

export const upsertCourseReviewSchema = z.object({
  rating: z.number().int().min(1).max(5),
  headline: z.string().trim().min(3).max(120).optional().or(z.literal('')),
  body: z.string().trim().min(15).max(2000)
});

export type UpsertCourseReviewInput = z.infer<typeof upsertCourseReviewSchema>;

export const claimCertificateSchema = z.object({
  courseSlug: z.string().trim().min(3).max(120),
  isPublic: z.boolean().default(true)
});

export type ClaimCertificateInput = z.infer<typeof claimCertificateSchema>;

export const createCourseLabSchema = z.object({
  chapterId: z.string().uuid().nullable().optional(),
  title: z.string().trim().min(5).max(160),
  slug: slugSchema,
  summary: z.string().trim().min(15).max(600),
  instructionsMd: z.string().trim().min(20).max(50000),
  starterRepoUrl: z
    .string()
    .trim()
    .url()
    .refine((value) => /^https?:\/\//i.test(value), 'URL must use http or https')
    .nullable()
    .optional()
    .or(z.literal('')),
  deliverableChecklist: z.array(z.string().trim().min(5).max(240)).min(2).max(10),
  estimatedMinutes: z.number().int().min(10).max(600).default(45),
  position: z.number().int().min(1).optional()
});

export type CreateCourseLabInput = z.infer<typeof createCourseLabSchema>;

export const updateCourseLabSchema = z
  .object({
    chapterId: z.string().uuid().nullable().optional(),
    title: z.string().trim().min(5).max(160).optional(),
    slug: slugSchema.optional(),
    summary: z.string().trim().min(15).max(600).optional(),
    instructionsMd: z.string().trim().min(20).max(50000).optional(),
    starterRepoUrl: z
      .string()
      .trim()
      .url()
      .refine((value) => /^https?:\/\//i.test(value), 'URL must use http or https')
      .nullable()
      .optional()
      .or(z.literal('')),
    deliverableChecklist: z.array(z.string().trim().min(5).max(240)).min(2).max(10).optional(),
    estimatedMinutes: z.number().int().min(10).max(600).optional(),
    position: z.number().int().min(1).optional()
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided'
  });

export type UpdateCourseLabInput = z.infer<typeof updateCourseLabSchema>;

export const reviewLabSubmissionSchema = z
  .object({
    status: z.enum(['PASSED', 'NEEDS_REVISION']),
    reviewerFeedback: z.string().trim().max(2000).optional().or(z.literal(''))
  })
  .superRefine((data, ctx) => {
    if (data.status === 'NEEDS_REVISION' && (!data.reviewerFeedback || data.reviewerFeedback.length < 5)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['reviewerFeedback'],
        message: 'Provide at least 5 characters of actionable feedback when requesting a revision'
      });
    }
  });

export type ReviewLabSubmissionInput = z.infer<typeof reviewLabSubmissionSchema>;

export const reportCourseReviewSchema = z.object({
  reason: z.string().trim().min(5).max(500)
});

export type ReportCourseReviewInput = z.infer<typeof reportCourseReviewSchema>;

export const moderateCourseReviewSchema = z.object({
  isHidden: z.boolean()
});

export type ModerateCourseReviewInput = z.infer<typeof moderateCourseReviewSchema>;

export const courseReviewsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).default(0)
});

export type CourseReviewsQueryInput = z.infer<typeof courseReviewsQuerySchema>;

export const reorderLabsSchema = z.object({
  labIds: z.array(z.string().uuid()).min(1)
});

export type ReorderLabsInput = z.infer<typeof reorderLabsSchema>;

export const studioLabSubmissionsQuerySchema = z.object({
  status: labSubmissionStatusSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0)
});

export type StudioLabSubmissionsQueryInput = z.infer<typeof studioLabSubmissionsQuerySchema>;

export const labShowcaseQuerySchema = z.object({
  category: z.string().trim().min(1).max(64).optional(),
  level: courseLevelSchema.optional(),
  limit: z.coerce.number().int().min(1).max(50).default(24),
  offset: z.coerce.number().int().min(0).default(0)
});

export type LabShowcaseQueryInput = z.infer<typeof labShowcaseQuerySchema>;

export const appealLabSubmissionSchema = z.object({
  reason: z.string().trim().min(10).max(1000)
});

export type AppealLabSubmissionInput = z.infer<typeof appealLabSubmissionSchema>;

export const updateCertificateVisibilitySchema = z.object({
  isPublic: z.boolean()
});

export type UpdateCertificateVisibilityInput = z.infer<
  typeof updateCertificateVisibilitySchema
>;

export const MAX_ANALYTICS_METADATA_KEYS = 20;
export const MAX_ANALYTICS_METADATA_BYTES = 4096;

export const trackAnalyticsEventSchema = z.object({
  eventName: analyticsEventNameSchema,
  courseId: z.string().uuid().optional(),
  courseSlug: z.string().trim().max(120).optional(),
  sessionKey: z.string().trim().max(120).optional(),
  metadata: z
    .record(z.string().max(64), z.unknown())
    .refine(
      (value) => Object.keys(value).length <= MAX_ANALYTICS_METADATA_KEYS,
      `metadata supports at most ${MAX_ANALYTICS_METADATA_KEYS} keys`
    )
    .refine(
      (value) => JSON.stringify(value).length <= MAX_ANALYTICS_METADATA_BYTES,
      `metadata payload must be ${MAX_ANALYTICS_METADATA_BYTES} bytes or smaller`
    )
    .optional()
});

export type TrackAnalyticsEventInput = z.infer<typeof trackAnalyticsEventSchema>;

export const claimReferralSchema = z.object({
  referralCode: z.string().trim().min(4).max(32)
});

export type ClaimReferralInput = z.infer<typeof claimReferralSchema>;

export function isSafePublicHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === 'localhost' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host === '[::1]' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.endsWith('.localhost') ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      /^\[?(fc|fd|fe80)/i.test(host)
    ) {
      return false;
    }
    return host.includes('.');
  } catch {
    return false;
  }
}

export const labPrecheckReportSchema = z.object({
  checkedAt: z.string(),
  provider: z.enum(['github', 'external']),
  repoReachable: z.boolean(),
  defaultBranch: z.string().nullable(),
  hasReadme: z.boolean(),
  pushedAt: z.string().nullable(),
  stars: z.number().int().min(0).nullable(),
  ciConclusion: z.string().nullable(),
  signals: z.array(z.string()),
  recommendedVerdict: z.enum(['LOOKS_GOOD', 'NEEDS_ATTENTION', 'UNREACHABLE'])
});

export type LabPrecheckReport = z.infer<typeof labPrecheckReportSchema>;

export const submitLabSchema = z.object({
  repoUrl: z
    .string()
    .trim()
    .url('Please provide a valid repository or project URL')
    .refine(
      (value) => isSafePublicHttpUrl(value),
      'Repository URL must be a valid public http:// or https:// URL'
    ),
  liveUrl: z
    .string()
    .trim()
    .url('Please provide a valid demo URL')
    .refine(
      (value) => isSafePublicHttpUrl(value),
      'Demo URL must be a valid public http:// or https:// URL'
    )
    .nullable()
    .optional()
    .or(z.literal('')),
  notes: z.string().trim().min(10).max(4000),
  checkedItems: z.array(z.string().trim().min(1).max(240)).max(20),
  isShowcased: z.boolean().optional()
});

export type SubmitLabInput = z.infer<typeof submitLabSchema>;

export function normalizeWhatsappPhone(raw: string | null | undefined): string | null {
  if (!raw) {
    return null;
  }
  const digits = raw.replace(/[^\d+]/g, '').replace(/^\+/, '');
  if (!digits) {
    return null;
  }
  if (digits.startsWith('0')) {
    return `62${digits.slice(1)}`;
  }
  return digits;
}

export const updateNotificationPreferencesSchema = z
  .object({
    emailEnabled: z.boolean(),
    whatsappEnabled: z.boolean(),
    whatsappPhone: z.string().trim().max(32).nullable().optional().or(z.literal('')),
    enrollmentAlerts: z.boolean(),
    progressNudges: z.boolean(),
    certificateAlerts: z.boolean()
  })
  .superRefine((data, ctx) => {
    if (data.whatsappEnabled) {
      const normalized = normalizeWhatsappPhone(data.whatsappPhone);
      if (!normalized || normalized.length < 9 || normalized.length > 16) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['whatsappPhone'],
          message: 'Enter a valid WhatsApp phone number (e.g. 6281234567890 or 081234567890)'
        });
      }
    }
  });

export type UpdateNotificationPreferencesInput = z.infer<
  typeof updateNotificationPreferencesSchema
>;

export const sendTestNotificationSchema = z.object({
  channel: notificationChannelSchema
});

export type SendTestNotificationInput = z.infer<typeof sendTestNotificationSchema>;

export const createChapterDiscussionSchema = z.object({
  body: z.string().trim().min(3).max(2000),
  parentId: z.string().uuid().nullable().optional()
});

export type CreateChapterDiscussionInput = z.infer<typeof createChapterDiscussionSchema>;

export const updateChapterDiscussionSchema = z.object({
  body: z.string().trim().min(3).max(2000)
});

export type UpdateChapterDiscussionInput = z.infer<typeof updateChapterDiscussionSchema>;

export const pinChapterDiscussionSchema = z.object({
  isPinned: z.boolean()
});

export type PinChapterDiscussionInput = z.infer<typeof pinChapterDiscussionSchema>;

export const updateUserRoleSchema = z.object({
  role: z.enum(['STUDENT', 'CREATOR', 'ADMIN'])
});

export type UpdateUserRoleInput = z.infer<typeof updateUserRoleSchema>;

export const updateAccountProfileSchema = z.object({
  name: z.string().trim().min(2).max(100)
});

export type UpdateAccountProfileInput = z.infer<typeof updateAccountProfileSchema>;

export const activateCreatorSchema = z.object({
  acceptedTerms: z.literal(true, {
    errorMap: () => ({
      message: 'Please accept the Creator Studio guidelines and 48-hour lab review SLA'
    })
  })
});

export type ActivateCreatorInput = z.infer<typeof activateCreatorSchema>;

export const MIN_PAYOUT_REQUEST_IDR = 50_000;

export const createPayoutRequestSchema = z.object({
  amountIdr: z.number().int().min(MIN_PAYOUT_REQUEST_IDR).max(500_000_000),
  bankName: z.string().trim().min(2).max(80),
  accountNumber: z
    .string()
    .trim()
    .min(6)
    .max(40)
    .regex(/^[0-9A-Za-z-\s]+$/, 'Account number must contain only digits, letters, or hyphens'),
  accountHolder: z.string().trim().min(2).max(120)
});

export type CreatePayoutRequestInput = z.infer<typeof createPayoutRequestSchema>;

export const processPayoutRequestSchema = z.object({
  status: z.enum(['APPROVED', 'PAID', 'REJECTED']),
  adminNote: z.string().trim().max(500).optional()
});

export type ProcessPayoutRequestInput = z.infer<typeof processPayoutRequestSchema>;

export const auditLogQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(40),
  offset: z.coerce.number().int().min(0).default(0),
  action: z.string().trim().max(80).optional()
});

export type AuditLogQueryInput = z.infer<typeof auditLogQuerySchema>;
