import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  bumpCourseRagCacheVersion,
  getCourseRagCacheVersion,
  getCourseRagVersionKey,
  getRagQueryCacheKey,
  invalidateCourseRagCache,
  redis
} from './redis';

describe('versioned Redis RAG cache helpers', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('builds versioned RAG query cache keys with default and explicit epochs', () => {
    const courseId = '11111111-1111-4111-8111-111111111111';
    const chapterId = '22222222-2222-4222-8222-222222222222';

    expect(getCourseRagVersionKey(courseId)).toBe(`ts:cache:rag:ver:${courseId}`);
    expect(getRagQueryCacheKey(courseId, null, 'abc123')).toBe(
      `ts:cache:rag:${courseId}:v0:all:abc123`
    );
    expect(getRagQueryCacheKey(courseId, chapterId, 'abc123', '7')).toBe(
      `ts:cache:rag:${courseId}:v7:${chapterId}:abc123`
    );
  });

  it('reads current course RAG cache version and falls back to 0 when missing or on Redis error', async () => {
    const courseId = '11111111-1111-4111-8111-111111111111';
    const getSpy = vi.spyOn(redis, 'get');

    getSpy.mockResolvedValueOnce('4');
    await expect(getCourseRagCacheVersion(courseId)).resolves.toBe('4');
    expect(getSpy).toHaveBeenCalledWith(`ts:cache:rag:ver:${courseId}`);

    getSpy.mockResolvedValueOnce(null);
    await expect(getCourseRagCacheVersion(courseId)).resolves.toBe('0');

    getSpy.mockRejectedValueOnce(new Error('redis offline'));
    await expect(getCourseRagCacheVersion(courseId)).resolves.toBe('0');
  });

  it('bumps course RAG cache version via INCR and invalidates in O(1)', async () => {
    const courseId = '11111111-1111-4111-8111-111111111111';
    const incrSpy = vi.spyOn(redis, 'incr').mockResolvedValueOnce(5).mockResolvedValueOnce(6);
    const scanSpy = vi.spyOn(redis, 'scan');

    await expect(bumpCourseRagCacheVersion(courseId)).resolves.toBe('5');
    await invalidateCourseRagCache(courseId);

    expect(incrSpy).toHaveBeenNthCalledWith(1, `ts:cache:rag:ver:${courseId}`);
    expect(incrSpy).toHaveBeenNthCalledWith(2, `ts:cache:rag:ver:${courseId}`);
    expect(scanSpy).not.toHaveBeenCalled();
  });

  it('fails safely when Redis INCR throws during epoch bump', async () => {
    const courseId = '11111111-1111-4111-8111-111111111111';
    vi.spyOn(redis, 'incr').mockRejectedValueOnce(new Error('redis unavailable'));

    await expect(bumpCourseRagCacheVersion(courseId)).resolves.toBeNull();
    await expect(invalidateCourseRagCache(courseId)).resolves.toBeUndefined();
  });
});
