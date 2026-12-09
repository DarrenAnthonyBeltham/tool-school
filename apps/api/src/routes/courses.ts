import { chapters, courses, users } from '@tool-school/db';
import {
  AppError,
  canReadChapter,
  COURSE_CATEGORIES,
  courseCatalogQuerySchema
} from '@tool-school/shared';
import { and, asc, desc, eq, ilike, or, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { db } from '../lib/db';
import { hasActiveEnrollmentCached } from '../lib/enrollment-cache';
import { parseQueryParams } from '../lib/validation';
import type { AppBindings } from '../types';

export const courseRoutes = new Hono<AppBindings>();

courseRoutes.get('/', async (c) => {
  const query = parseQueryParams(c, courseCatalogQuerySchema);
  const conditions = [eq(courses.status, 'PUBLISHED')];

  if (query.category) {
    conditions.push(eq(courses.category, query.category));
  }

  if (query.level) {
    conditions.push(eq(courses.level, query.level));
  }

  if (query.q) {
    const pattern = `%${query.q}%`;
    const searchCondition = or(ilike(courses.title, pattern), ilike(courses.summary, pattern));
    if (searchCondition) {
      conditions.push(searchCondition);
    }
  }

  const whereClause = and(...conditions);
  const offset = (query.page - 1) * query.limit;

  const [items, countRows, categoryRows] = await Promise.all([
    db
      .select({
        id: courses.id,
        slug: courses.slug,
        title: courses.title,
        summary: courses.summary,
        category: courses.category,
        level: courses.level,
        priceIdr: courses.priceIdr,
        coverKey: courses.coverKey,
        status: courses.status,
        createdAt: courses.createdAt,
        creatorName: users.name,
        creatorAvatarUrl: users.avatarUrl,
        chapterCount: sql<number>`(select count(*)::int from ${chapters} where ${chapters.courseId} = ${courses.id})`
      })
      .from(courses)
      .innerJoin(users, eq(courses.creatorId, users.id))
      .where(whereClause)
      .orderBy(desc(courses.createdAt))
      .limit(query.limit)
      .offset(offset),
    db
      .select({ total: sql<number>`count(*)::int` })
      .from(courses)
      .where(whereClause),
    db
      .selectDistinct({ category: courses.category })
      .from(courses)
      .where(eq(courses.status, 'PUBLISHED'))
  ]);

  const total = countRows[0]?.total ?? 0;
  const categories = Array.from(
    new Set([
      ...COURSE_CATEGORIES,
      ...categoryRows.map((row) => row.category).filter(Boolean)
    ])
  ).sort();

  return c.json({
    items,
    categories,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit)
    }
  });
});

courseRoutes.get('/:slug', async (c) => {
  const slug = c.req.param('slug');
  const user = c.get('user');

  const courseRows = await db
    .select({
      id: courses.id,
      creatorId: courses.creatorId,
      slug: courses.slug,
      title: courses.title,
      summary: courses.summary,
      category: courses.category,
      level: courses.level,
      priceIdr: courses.priceIdr,
      coverKey: courses.coverKey,
      status: courses.status,
      createdAt: courses.createdAt,
      updatedAt: courses.updatedAt,
      creatorName: users.name,
      creatorAvatarUrl: users.avatarUrl
    })
    .from(courses)
    .innerJoin(users, eq(courses.creatorId, users.id))
    .where(and(eq(courses.slug, slug), eq(courses.status, 'PUBLISHED')))
    .limit(1);

  const course = courseRows[0];
  if (!course) {
    throw new AppError('NOT_FOUND', 404, 'Course not found');
  }

  const [syllabus, isActivelyEnrolled] = await Promise.all([
    db
      .select({
        id: chapters.id,
        position: chapters.position,
        title: chapters.title,
        slug: chapters.slug,
        isFreePreview: chapters.isFreePreview,
        indexStatus: chapters.indexStatus,
        chunkCount: chapters.chunkCount,
        updatedAt: chapters.updatedAt
      })
      .from(chapters)
      .where(eq(chapters.courseId, course.id))
      .orderBy(asc(chapters.position)),
    user ? hasActiveEnrollmentCached(user.id, course.id) : Promise.resolve(false)
  ]);

  return c.json({
    course,
    syllabus,
    isEnrolled: isActivelyEnrolled || (user ? user.id === course.creatorId : false)
  });
});

courseRoutes.get('/:slug/chapters/:chapterSlug', async (c) => {
  const slug = c.req.param('slug');
  const chapterSlug = c.req.param('chapterSlug');
  const user = c.get('user');

  const courseRows = await db
    .select({
      id: courses.id,
      creatorId: courses.creatorId,
      status: courses.status
    })
    .from(courses)
    .where(eq(courses.slug, slug))
    .limit(1);

  const course = courseRows[0];
  if (!course) {
    throw new AppError('NOT_FOUND', 404, 'Course not found');
  }

  const isOwnerOrAdmin = Boolean(
    user && (user.role === 'ADMIN' || user.id === course.creatorId)
  );
  if (course.status !== 'PUBLISHED' && !isOwnerOrAdmin) {
    throw new AppError('NOT_FOUND', 404, 'Course not found');
  }

  const chapterRows = await db
    .select()
    .from(chapters)
    .where(and(eq(chapters.courseId, course.id), eq(chapters.slug, chapterSlug)))
    .limit(1);

  const chapter = chapterRows[0];
  if (!chapter) {
    throw new AppError('NOT_FOUND', 404, 'Chapter not found');
  }

  const hasActiveEnrollment = user
    ? await hasActiveEnrollmentCached(user.id, course.id)
    : false;

  const allowed = canReadChapter({
    user,
    courseCreatorId: course.creatorId,
    isFreePreview: chapter.isFreePreview,
    hasActiveEnrollment
  });

  if (!allowed) {
    throw new AppError(
      user ? 'FORBIDDEN' : 'UNAUTHORIZED',
      user ? 403 : 401,
      user
        ? 'An active course enrollment is required to read this chapter'
        : 'Sign in and enroll in this course to read paid chapters'
    );
  }

  return c.json({ chapter });
});