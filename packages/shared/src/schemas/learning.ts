import { z } from 'zod';

export const MAX_CHAPTER_PDF_BYTES = 25 * 1024 * 1024;

export const createPdfUploadUrlSchema = z.object({
  fileName: z
    .string()
    .trim()
    .min(1)
    .max(180)
    .refine((value) => value.toLowerCase().endsWith('.pdf'), {
      message: 'Only .pdf files are supported'
    }),
  contentType: z.literal('application/pdf'),
  fileSizeBytes: z.number().int().min(1).max(MAX_CHAPTER_PDF_BYTES)
});

export type CreatePdfUploadUrlInput = z.infer<typeof createPdfUploadUrlSchema>;

export const updateChapterProgressSchema = z
  .object({
    isCompleted: z.boolean().optional(),
    quizScore: z.number().int().min(0).max(100).nullable().optional()
  })
  .refine((payload) => Object.keys(payload).length > 0, {
    message: 'At least one progress field must be provided'
  });

export type UpdateChapterProgressInput = z.infer<typeof updateChapterProgressSchema>;

export const MAX_CHAPTER_NOTE_CHARS = 50000;

export const upsertChapterNoteSchema = z
  .object({
    contentMd: z.string().max(MAX_CHAPTER_NOTE_CHARS).optional(),
    isBookmarked: z.boolean().optional()
  })
  .refine((payload) => Object.keys(payload).length > 0, {
    message: 'At least one note or bookmark field must be provided'
  });

export type UpsertChapterNoteInput = z.infer<typeof upsertChapterNoteSchema>;

export const revalidateRequestSchema = z.object({
  tags: z.array(z.string().min(1).max(160)).min(1).max(20)
});

export type RevalidateRequest = z.infer<typeof revalidateRequestSchema>;