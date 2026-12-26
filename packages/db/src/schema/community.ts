import type { LabPrecheckReport } from '@tool-school/shared';
import { desc, sql } from 'drizzle-orm';
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid
} from 'drizzle-orm/pg-core';
import { users } from './auth';
import {
  labSubmissionStatusEnum,
  notificationChannelEnum,
  notificationEventTypeEnum,
  notificationStatusEnum
} from './enums';
import { chapters, courses } from './learning';

export const courseReviews = pgTable(
  'course_reviews',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    courseId: uuid('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    rating: integer('rating').notNull(),
    headline: text('headline'),
    body: text('body').notNull(),
    verifiedEnrollment: boolean('verified_enrollment').notNull().default(true),
    reportCount: integer('report_count').notNull().default(0),
    isHidden: boolean('is_hidden').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex('course_reviews_user_id_course_id_uniq').on(table.userId, table.courseId),
    index('course_reviews_course_id_created_at_idx').on(table.courseId, desc(table.createdAt)),
    check('course_reviews_rating_check', sql`${table.rating} BETWEEN 1 AND 5`)
  ]
);

export const reviewReports = pgTable(
  'review_reports',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    reviewId: uuid('review_id')
      .notNull()
      .references(() => courseReviews.id, { onDelete: 'cascade' }),
    reporterId: uuid('reporter_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    reason: text('reason').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex('review_reports_review_id_reporter_id_uniq').on(
      table.reviewId,
      table.reporterId
    ),
    index('review_reports_review_id_idx').on(table.reviewId)
  ]
);

export const certificates = pgTable(
  'certificates',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    courseId: uuid('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    certificateCode: text('certificate_code').notNull().unique(),
    recipientName: text('recipient_name').notNull(),
    courseTitle: text('course_title').notNull(),
    completedChapters: integer('completed_chapters').notNull(),
    averageQuizScore: integer('average_quiz_score'),
    completedLabs: integer('completed_labs').notNull().default(0),
    isPublic: boolean('is_public').notNull().default(true),
    issuedAt: timestamp('issued_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex('certificates_user_id_course_id_uniq').on(table.userId, table.courseId),
    index('certificates_user_id_issued_at_idx').on(table.userId, desc(table.issuedAt))
  ]
);

export const courseLabs = pgTable(
  'course_labs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    courseId: uuid('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    chapterId: uuid('chapter_id').references(() => chapters.id, { onDelete: 'set null' }),
    position: integer('position').notNull(),
    title: text('title').notNull(),
    slug: text('slug').notNull(),
    summary: text('summary').notNull(),
    instructionsMd: text('instructions_md').notNull(),
    starterRepoUrl: text('starter_repo_url'),
    deliverableChecklist: jsonb('deliverable_checklist').$type<string[]>().notNull(),
    estimatedMinutes: integer('estimated_minutes').notNull().default(45),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex('course_labs_course_id_slug_uniq').on(table.courseId, table.slug),
    uniqueIndex('course_labs_course_id_position_uniq').on(table.courseId, table.position)
  ]
);

export const labSubmissions = pgTable(
  'lab_submissions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    labId: uuid('lab_id')
      .notNull()
      .references(() => courseLabs.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    repoUrl: text('repo_url').notNull(),
    liveUrl: text('live_url'),
    notes: text('notes').notNull(),
    checkedItems: jsonb('checked_items').$type<string[]>().notNull(),
    status: labSubmissionStatusEnum('status').notNull().default('SUBMITTED'),
    reviewerFeedback: text('reviewer_feedback'),
    isShowcased: boolean('is_showcased').notNull().default(false),
    reportCount: integer('report_count').notNull().default(0),
    appealCount: integer('appeal_count').notNull().default(0),
    appealReason: text('appeal_reason'),
    appealedAt: timestamp('appealed_at', { withTimezone: true }),
    precheckJson: jsonb('precheck_json').$type<LabPrecheckReport | null>(),
    submittedAt: timestamp('submitted_at', { withTimezone: true }).notNull().defaultNow(),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true })
  },
  (table) => [
    uniqueIndex('lab_submissions_lab_id_user_id_uniq').on(table.labId, table.userId),
    index('lab_submissions_user_id_submitted_at_idx').on(table.userId, desc(table.submittedAt)),
    index('lab_submissions_status_idx').on(table.status),
    index('lab_submissions_lab_id_status_idx').on(table.labId, table.status),
    index('lab_submissions_showcased_status_idx').on(table.isShowcased, table.status)
  ]
);

export const notificationPreferences = pgTable('notification_preferences', {
  userId: uuid('user_id')
    .primaryKey()
    .references(() => users.id, { onDelete: 'cascade' }),
  emailEnabled: boolean('email_enabled').notNull().default(true),
  whatsappEnabled: boolean('whatsapp_enabled').notNull().default(false),
  whatsappPhone: text('whatsapp_phone'),
  enrollmentAlerts: boolean('enrollment_alerts').notNull().default(true),
  progressNudges: boolean('progress_nudges').notNull().default(true),
  certificateAlerts: boolean('certificate_alerts').notNull().default(true),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
});

export const notificationLogs = pgTable(
  'notification_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    channel: notificationChannelEnum('channel').notNull(),
    eventType: notificationEventTypeEnum('event_type').notNull(),
    recipient: text('recipient').notNull(),
    subject: text('subject').notNull(),
    bodyPreview: text('body_preview').notNull(),
    provider: text('provider').notNull(),
    status: notificationStatusEnum('status').notNull(),
    providerRef: text('provider_ref'),
    errorMessage: text('error_message'),
    idempotencyKey: text('idempotency_key'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index('notification_logs_user_id_created_at_idx').on(table.userId, desc(table.createdAt)),
    uniqueIndex('notification_logs_idempotency_key_uniq').on(table.idempotencyKey)
  ]
);

export const analyticsEvents = pgTable(
  'analytics_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
    sessionKey: text('session_key'),
    eventName: text('event_name').notNull(),
    courseId: uuid('course_id').references(() => courses.id, { onDelete: 'set null' }),
    courseSlug: text('course_slug'),
    metadataJson: jsonb('metadata_json').$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index('analytics_events_name_created_idx').on(table.eventName, desc(table.createdAt)),
    index('analytics_events_course_name_idx').on(table.courseId, table.eventName)
  ]
);

export const chapterDiscussions = pgTable(
  'chapter_discussions',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    courseId: uuid('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    chapterId: uuid('chapter_id')
      .notNull()
      .references(() => chapters.id, { onDelete: 'cascade' }),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    parentId: uuid('parent_id'),
    body: text('body').notNull(),
    isPinned: boolean('is_pinned').notNull().default(false),
    isCreatorAnswer: boolean('is_creator_answer').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index('chapter_discussions_chapter_id_created_at_idx').on(
      table.chapterId,
      desc(table.createdAt)
    ),
    index('chapter_discussions_course_id_idx').on(table.courseId),
    index('chapter_discussions_parent_id_idx').on(table.parentId)
  ]
);

export const auditLogs = pgTable(
  'audit_logs',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
    action: text('action').notNull(),
    targetType: text('target_type').notNull(),
    targetId: text('target_id'),
    metadataJson: jsonb('metadata_json').$type<Record<string, unknown> | null>(),
    ipAddress: text('ip_address'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index('audit_logs_created_at_idx').on(desc(table.createdAt)),
    index('audit_logs_actor_id_created_at_idx').on(table.actorId, desc(table.createdAt))
  ]
);
