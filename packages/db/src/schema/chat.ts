import {
  CHAT_FEEDBACK_RATINGS,
  CHAT_MESSAGE_ROLES,
  type AiStudyMode,
  type ChatPageContext
} from '@tool-school/shared';
import { desc } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uuid
} from 'drizzle-orm/pg-core';
import { users } from './auth';
import { chapters, courses } from './learning';

export const chatThreads = pgTable(
  'chat_threads',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    courseId: uuid('course_id').references(() => courses.id, {
      onDelete: 'cascade'
    }),
    chapterId: uuid('chapter_id').references(() => chapters.id, {
      onDelete: 'set null'
    }),
    studyMode: text('study_mode').$type<AiStudyMode>().notNull().default('STANDARD'),
    title: text('title').notNull().default('New Conversation'),
    rollingSummary: text('rolling_summary'),
    messageCount: integer('message_count').notNull().default(0),
    isArchived: boolean('is_archived').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index('chat_threads_user_id_updated_at_idx').on(table.userId, desc(table.updatedAt)),
    index('chat_threads_user_id_course_chapter_idx').on(
      table.userId,
      table.courseId,
      table.chapterId
    )
  ]
);

export const chatMessages = pgTable(
  'chat_messages',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    threadId: uuid('thread_id')
      .notNull()
      .references(() => chatThreads.id, { onDelete: 'cascade' }),
    role: text('role', { enum: CHAT_MESSAGE_ROLES }).notNull(),
    parts: jsonb('parts').$type<unknown[]>().notNull(),
    plainText: text('plain_text').notNull(),
    pageContext: jsonb('page_context').$type<ChatPageContext | null>(),
    modelId: text('model_id'),
    promptTokens: integer('prompt_tokens'),
    completionTokens: integer('completion_tokens'),
    costUsd: numeric('cost_usd', { precision: 12, scale: 6 }),
    feedbackRating: text('feedback_rating', { enum: CHAT_FEEDBACK_RATINGS }),
    feedbackReason: text('feedback_reason'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index('chat_messages_thread_id_created_at_idx').on(table.threadId, table.createdAt)
  ]
);
