import { desc, sql, type SQL } from 'drizzle-orm';
import {
  boolean,
  customType,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  vector
} from 'drizzle-orm/pg-core';

const tsvector = customType<{ data: string }>({
  dataType() {
    return 'tsvector';
  }
});
import type { ChapterChunkMetadata } from '@tool-school/shared';
import { users } from './auth';
import {
  chapterIndexStatusEnum,
  courseLevelEnum,
  courseStatusEnum,
  enrollmentStatusEnum
} from './enums';

export const courses = pgTable(
  'courses',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    creatorId: uuid('creator_id')
      .notNull()
      .references(() => users.id, { onDelete: 'restrict' }),
    slug: text('slug').notNull().unique(),
    title: text('title').notNull(),
    summary: text('summary').notNull(),
    category: text('category').notNull(),
    level: courseLevelEnum('level').notNull(),
    priceIdr: integer('price_idr').notNull(),
    coverKey: text('cover_key'),
    status: courseStatusEnum('status').notNull().default('DRAFT'),
    searchVector: tsvector('search_vector').generatedAlwaysAs(
      (): SQL =>
        sql`to_tsvector('english', coalesce("title", '') || ' ' || coalesce("summary", '') || ' ' || coalesce("category", ''))`
    ),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index('courses_status_created_at_idx').on(table.status, desc(table.createdAt)),
    index('courses_creator_id_idx').on(table.creatorId),
    index('courses_search_vector_gin_idx').using('gin', table.searchVector)
  ]
);

export const chapters = pgTable(
  'chapters',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    courseId: uuid('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    position: integer('position').notNull(),
    title: text('title').notNull(),
    slug: text('slug').notNull(),
    contentMd: text('content_md').notNull(),
    pdfKey: text('pdf_key'),
    isFreePreview: boolean('is_free_preview').notNull().default(false),
    indexStatus: chapterIndexStatusEnum('index_status').notNull().default('DRAFT'),
    chunkCount: integer('chunk_count').notNull().default(0),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index('chapters_course_id_position_idx').on(table.courseId, table.position),
    uniqueIndex('chapters_course_id_slug_uniq').on(table.courseId, table.slug)
  ]
);

export const chapterChunks = pgTable(
  'chapter_chunks',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    courseId: uuid('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    chapterId: uuid('chapter_id')
      .notNull()
      .references(() => chapters.id, { onDelete: 'cascade' }),
    chunkIndex: integer('chunk_index').notNull(),
    content: text('content').notNull(),
    contentHash: text('content_hash'),
    metadataJson: jsonb('metadata_json').$type<ChapterChunkMetadata>().notNull(),
    embedding: vector('embedding', { dimensions: 1536 }).notNull(),
    searchVector: tsvector('search_vector').generatedAlwaysAs(
      (): SQL => sql`to_tsvector('english', "content")`
    ),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    index('chapter_chunks_embedding_hnsw_idx').using(
      'hnsw',
      table.embedding.op('vector_cosine_ops')
    ),
    index('chapter_chunks_search_vector_gin_idx').using('gin', table.searchVector),
    index('chapter_chunks_course_id_idx').on(table.courseId),
    index('chapter_chunks_chapter_id_idx').on(table.chapterId)
  ]
);

export const enrollments = pgTable(
  'enrollments',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    courseId: uuid('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    status: enrollmentStatusEnum('status').notNull().default('ACTIVE'),
    enrolledAt: timestamp('enrolled_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex('enrollments_user_id_course_id_uniq').on(table.userId, table.courseId),
    index('enrollments_course_id_status_idx').on(table.courseId, table.status)
  ]
);

export const chapterProgress = pgTable(
  'chapter_progress',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    chapterId: uuid('chapter_id')
      .notNull()
      .references(() => chapters.id, { onDelete: 'cascade' }),
    isCompleted: boolean('is_completed').notNull().default(false),
    quizScore: integer('quiz_score'),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex('chapter_progress_user_id_chapter_id_uniq').on(table.userId, table.chapterId),
    index('chapter_progress_chapter_id_idx').on(table.chapterId)
  ]
);

export const chapterNotes = pgTable(
  'chapter_notes',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    courseId: uuid('course_id')
      .notNull()
      .references(() => courses.id, { onDelete: 'cascade' }),
    chapterId: uuid('chapter_id')
      .notNull()
      .references(() => chapters.id, { onDelete: 'cascade' }),
    contentMd: text('content_md').notNull().default(''),
    isBookmarked: boolean('is_bookmarked').notNull().default(false),
    updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
  },
  (table) => [
    uniqueIndex('chapter_notes_user_id_chapter_id_uniq').on(table.userId, table.chapterId),
    index('chapter_notes_user_id_bookmarked_idx').on(
      table.userId,
      table.isBookmarked,
      desc(table.updatedAt)
    ),
    index('chapter_notes_course_id_idx').on(table.courseId)
  ]
);