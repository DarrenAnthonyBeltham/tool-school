import { describe, expect, it } from 'vitest';
import {
  createPdfUploadUrlSchema,
  MAX_CHAPTER_PDF_BYTES,
  updateChapterProgressSchema
} from './schemas/learning';

describe('Learning and upload contracts', () => {
  it('accepts valid PDF upload requests within 25MB', () => {
    const result = createPdfUploadUrlSchema.safeParse({
      fileName: 'pgvector-benchmarks.pdf',
      contentType: 'application/pdf',
      fileSizeBytes: 1024 * 512
    });
    expect(result.success).toBe(true);
  });

  it('rejects non-PDF files and oversized uploads', () => {
    const badMime = createPdfUploadUrlSchema.safeParse({
      fileName: 'payload.exe',
      contentType: 'application/octet-stream',
      fileSizeBytes: 1024
    });
    expect(badMime.success).toBe(false);

    const tooLarge = createPdfUploadUrlSchema.safeParse({
      fileName: 'huge.pdf',
      contentType: 'application/pdf',
      fileSizeBytes: MAX_CHAPTER_PDF_BYTES + 1
    });
    expect(tooLarge.success).toBe(false);
  });

  it('requires at least one field when updating chapter progress', () => {
    expect(updateChapterProgressSchema.safeParse({}).success).toBe(false);
    expect(updateChapterProgressSchema.safeParse({ isCompleted: true }).success).toBe(true);
    expect(updateChapterProgressSchema.safeParse({ quizScore: 105 }).success).toBe(false);
  });
});