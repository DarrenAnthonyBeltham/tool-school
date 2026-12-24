import { z } from 'zod';
import {
  chapterChunkTypeSchema,
  chapterIndexStatusSchema,
  courseLevelSchema,
  courseSortSchema,
  courseStatusSchema
} from '../enums';

const slugRegex = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const slugSchema = z
  .string()
  .min(3)
  .max(120)
  .regex(slugRegex, 'Slug must use lowercase letters, numbers, and hyphens only');

export const courseCatalogQuerySchema = z.object({
  q: z.string().trim().max(120).optional(),
  category: z.string().trim().max(64).optional(),
  level: courseLevelSchema.optional(),
  sort: courseSortSchema.optional().default('newest'),
  freeOnly: z
    .enum(['true', 'false'])
    .transform((value) => value === 'true')
    .optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(12)
});

export type CourseCatalogQuery = z.infer<typeof courseCatalogQuerySchema>;

export const createCourseSchema = z.object({
  title: z.string().trim().min(5).max(160),
  slug: slugSchema,
  summary: z.string().trim().min(20).max(2000),
  category: z.string().trim().min(2).max(64),
  level: courseLevelSchema,
  priceIdr: z.number().int().min(0).max(50000000),
  coverKey: z.string().trim().min(1).max(512).nullable().optional()
});

export type CreateCourseInput = z.infer<typeof createCourseSchema>;

export const updateCourseSchema = z
  .object({
    title: z.string().trim().min(5).max(160).optional(),
    slug: slugSchema.optional(),
    summary: z.string().trim().min(20).max(2000).optional(),
    category: z.string().trim().min(2).max(64).optional(),
    level: courseLevelSchema.optional(),
    priceIdr: z.number().int().min(0).max(50000000).optional(),
    coverKey: z.string().trim().min(1).max(512).nullable().optional(),
    status: courseStatusSchema.optional()
  })
  .refine((payload) => Object.keys(payload).length > 0, {
    message: 'At least one field must be provided for update'
  });

export type UpdateCourseInput = z.infer<typeof updateCourseSchema>;

export const createChapterSchema = z.object({
  title: z.string().trim().min(3).max(160),
  slug: slugSchema,
  contentMd: z.string().min(1).max(200000),
  pdfKey: z.string().trim().min(1).max(512).nullable().optional(),
  isFreePreview: z.boolean().default(false),
  position: z.number().int().min(1).optional()
});

export type CreateChapterInput = z.infer<typeof createChapterSchema>;

export const updateChapterSchema = z
  .object({
    title: z.string().trim().min(3).max(160).optional(),
    slug: slugSchema.optional(),
    contentMd: z.string().min(1).max(200000).optional(),
    pdfKey: z.string().trim().min(1).max(512).nullable().optional(),
    isFreePreview: z.boolean().optional(),
    position: z.number().int().min(1).optional()
  })
  .refine((payload) => Object.keys(payload).length > 0, {
    message: 'At least one field must be provided for update'
  });

export type UpdateChapterInput = z.infer<typeof updateChapterSchema>;

export const reorderChaptersSchema = z.object({
  chapterIds: z.array(z.string().uuid()).min(1)
});

export type ReorderChaptersInput = z.infer<typeof reorderChaptersSchema>;

export const uuidParamSchema = z.string().uuid();

export const chapterMetadataSchema = z.object({
  chapterTitle: z.string(),
  heading: z.string().nullable(),
  page: z.number().int().nullable(),
  anchorSlug: z.string().nullable().optional(),
  chunkType: chapterChunkTypeSchema.optional()
});

export type ChapterChunkMetadata = z.infer<typeof chapterMetadataSchema>;

export const chapterSyllabusItemSchema = z.object({
  id: z.string().uuid(),
  position: z.number().int(),
  title: z.string(),
  slug: z.string(),
  isFreePreview: z.boolean(),
  indexStatus: chapterIndexStatusSchema,
  chunkCount: z.number().int(),
  updatedAt: z.string().datetime()
});

export type ChapterSyllabusItem = z.infer<typeof chapterSyllabusItemSchema>;