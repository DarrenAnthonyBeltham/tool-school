import { chapters, courses } from '@tool-school/db';
import {
  AppError,
  canManageCourse,
  slugSchema,
  uuidParamSchema
} from '@tool-school/shared';
import { and, eq } from 'drizzle-orm';
import { db } from '../../lib/db';
import type { getAuthenticatedUser } from '../../middleware/auth';

export async function loadOwnedCourse(
  courseRef: string,
  user: ReturnType<typeof getAuthenticatedUser>
) {
  const isUuid = uuidParamSchema.safeParse(courseRef).success;
  const isSlug = !isUuid && slugSchema.safeParse(courseRef).success;

  if (!isUuid && !isSlug) {
    throw new AppError(
      'VALIDATION_ERROR',
      400,
      'Course identifier must be a valid course slug or UUID'
    );
  }

  const rows = await db
    .select()
    .from(courses)
    .where(isUuid ? eq(courses.id, courseRef) : eq(courses.slug, courseRef))
    .limit(1);

  const course = rows[0];
  if (!course) {
    throw new AppError('NOT_FOUND', 404, 'Course not found');
  }

  if (!canManageCourse(user, course.creatorId)) {
    throw new AppError('FORBIDDEN', 403, 'You do not own this course');
  }

  return course;
}

export async function assertChapterBelongsToCourse(
  courseId: string,
  chapterId: string | null | undefined
): Promise<string | null> {
  if (!chapterId) {
    return null;
  }

  const chapterRows = await db
    .select({ id: chapters.id })
    .from(chapters)
    .where(and(eq(chapters.id, chapterId), eq(chapters.courseId, courseId)))
    .limit(1);

  if (!chapterRows[0]) {
    throw new AppError(
      'VALIDATION_ERROR',
      400,
      'Selected chapter does not belong to this course'
    );
  }

  return chapterId;
}
