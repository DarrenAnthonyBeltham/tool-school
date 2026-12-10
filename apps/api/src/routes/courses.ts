import { chapters, courseLabs, courseReviews, courses, enrollments, users } from '@tool-school/db';
import {
  AppError,
  canReadChapter,
  COURSE_CATEGORIES,
  courseCatalogQuerySchema
} from '@tool-school/shared';
import { and, asc, desc, eq, ilike, lte, or, sql } from 'drizzle-orm';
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

  if (query.freeOnly) {
    conditions.push(lte(courses.priceIdr, 0));
  }

  if (query.q) {
    const escaped = query.q.replace(/[\\%_]/g, (ch) => `\\${ch}`);
    const pattern = `%${escaped}%`;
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
        chapterCount: sql<number>`(select count(*)::int from ${chapters} where ${chapters.courseId} = ${courses.id})`,
        labCount: sql<number>`(select count(*)::int from ${courseLabs} where ${courseLabs.courseId} = ${courses.id})`,
        totalLabMinutes: sql<number>`(select coalesce(sum(${courseLabs.estimatedMinutes}), 0)::int from ${courseLabs} where ${courseLabs.courseId} = ${courses.id})`,
        reviewCount: sql<number>`(select count(*)::int from ${courseReviews} where ${courseReviews.courseId} = ${courses.id} and ${courseReviews.isHidden} = false)`,
        averageRating: sql<number | null>`(select round(avg(${courseReviews.rating})::numeric, 2)::float8 from ${courseReviews} where ${courseReviews.courseId} = ${courses.id} and ${courseReviews.isHidden} = false)`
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

  const [syllabus, isActivelyEnrolled, labs, reviewStatsRows, enrollmentCountRows] =
    await Promise.all([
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
      user ? hasActiveEnrollmentCached(user.id, course.id) : Promise.resolve(false),
      db
        .select({
          id: courseLabs.id,
          position: courseLabs.position,
          title: courseLabs.title,
          slug: courseLabs.slug,
          summary: courseLabs.summary,
          estimatedMinutes: courseLabs.estimatedMinutes,
          deliverableChecklist: courseLabs.deliverableChecklist
        })
        .from(courseLabs)
        .where(eq(courseLabs.courseId, course.id))
        .orderBy(asc(courseLabs.position)),
      db
        .select({
          reviewCount: sql<number>`count(*)::int`,
          averageRating: sql<number | null>`round(avg(${courseReviews.rating})::numeric, 2)::float8`
        })
        .from(courseReviews)
        .where(and(eq(courseReviews.courseId, course.id), eq(courseReviews.isHidden, false))),
      db
        .select({ count: sql<number>`count(*)::int` })
        .from(enrollments)
        .where(and(eq(enrollments.courseId, course.id), eq(enrollments.status, 'ACTIVE')))
    ]);

  const reviewSummary = reviewStatsRows[0] ?? {
    reviewCount: 0,
    averageRating: null
  };

  return c.json({
    course,
    syllabus,
    labs: labs.map((item) => ({
      id: item.id,
      position: item.position,
      title: item.title,
      slug: item.slug,
      summary: item.summary,
      estimatedMinutes: item.estimatedMinutes,
      deliverableCount: item.deliverableChecklist.length
    })),
    reviewSummary,
    enrolledCount: enrollmentCountRows[0]?.count ?? 0,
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