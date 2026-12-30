import { randomBytes } from 'node:crypto';
import {
  certificates,
  chapterProgress,
  chapters,
  courseLabs,
  courses,
  enrollments,
  labSubmissions,
  users
} from '@tool-school/db';
import {
  AppError,
  claimCertificateSchema,
  updateCertificateVisibilitySchema
} from '@tool-school/shared';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { env } from '../env';
import { generateCertificatePdfBuffer } from '../lib/certificate-pdf';
import { db } from '../lib/db';
import { hasActiveEnrollmentCached } from '../lib/enrollment-cache';
import { enqueueLifecycleNotification } from '../lib/notifications';
import { enforceFixedWindowRateLimit, extractClientIp } from '../lib/rate-limit';
import { signCertificateProof } from '../lib/signed-tokens';
import { parseJsonBody, parseUuidParam } from '../lib/validation';
import { getAuthenticatedUser, requireAuth } from '../middleware/auth';
import type { AppBindings } from '../types';

export const certificateRoutes = new Hono<AppBindings>();

const PUBLIC_CERT_LOOKUP_LIMIT_PER_MIN = 60;
const PUBLIC_CERT_PDF_LIMIT_PER_MIN = 15;

async function enforcePublicCertRateLimit(
  bucket: 'lookup' | 'pdf',
  ip: string,
  limitPerMin: number
): Promise<void> {
  await enforceFixedWindowRateLimit({
    key: `ts:cert:rl:${bucket}:${ip}`,
    limit: limitPerMin,
    windowSeconds: 60,
    message: 'Too many certificate requests from this IP. Please retry in a minute.'
  });
}

function generateCertificateCode(now = new Date()): string {
  const token = randomBytes(6).toString('hex').toUpperCase();
  return `TS-${now.getUTCFullYear()}-${token}`;
}

certificateRoutes.get('/mine', requireAuth, async (c) => {
  const user = getAuthenticatedUser(c);

  const rows = await db
    .select({
      id: certificates.id,
      certificateCode: certificates.certificateCode,
      recipientName: certificates.recipientName,
      courseId: certificates.courseId,
      courseTitle: certificates.courseTitle,
      courseSlug: courses.slug,
      category: courses.category,
      level: courses.level,
      completedChapters: certificates.completedChapters,
      averageQuizScore: certificates.averageQuizScore,
      completedLabs: certificates.completedLabs,
      isPublic: certificates.isPublic,
      issuedAt: certificates.issuedAt
    })
    .from(certificates)
    .innerJoin(courses, eq(certificates.courseId, courses.id))
    .where(eq(certificates.userId, user.id))
    .orderBy(desc(certificates.issuedAt));

  return c.json({ items: rows });
});

certificateRoutes.get('/portfolio/:userId', async (c) => {
  await enforcePublicCertRateLimit(
    'lookup',
    extractClientIp(c.req.raw.headers),
    PUBLIC_CERT_LOOKUP_LIMIT_PER_MIN
  );

  const userId = parseUuidParam(c.req.param('userId'), 'userId');
  const userRows = await db
    .select({
      id: users.id,
      name: users.name,
      role: users.role,
      createdAt: users.createdAt
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  const profile = userRows[0];
  if (!profile) {
    throw new AppError('NOT_FOUND', 404, 'Learner portfolio not found');
  }

  const chapterAgg = db
    .select({
      courseId: chapters.courseId,
      chapterCount: sql<number>`count(*)::int`.as('chapter_count')
    })
    .from(chapters)
    .groupBy(chapters.courseId)
    .as('pf_ch_agg');

  const labAgg = db
    .select({
      courseId: courseLabs.courseId,
      labCount: sql<number>`count(*)::int`.as('lab_count')
    })
    .from(courseLabs)
    .groupBy(courseLabs.courseId)
    .as('pf_lab_agg');

  const enrollAgg = db
    .select({
      courseId: enrollments.courseId,
      enrolledCount: sql<number>`count(*)::int`.as('enrolled_count')
    })
    .from(enrollments)
    .where(eq(enrollments.status, 'ACTIVE'))
    .groupBy(enrollments.courseId)
    .as('pf_enr_agg');

  const [publicCertificates, showcasedLabs, authoredCourses] = await Promise.all([
    db
      .select({
        id: certificates.id,
        certificateCode: certificates.certificateCode,
        courseTitle: certificates.courseTitle,
        courseSlug: courses.slug,
        category: courses.category,
        level: courses.level,
        completedChapters: certificates.completedChapters,
        averageQuizScore: certificates.averageQuizScore,
        completedLabs: certificates.completedLabs,
        issuedAt: certificates.issuedAt
      })
      .from(certificates)
      .innerJoin(courses, eq(certificates.courseId, courses.id))
      .where(and(eq(certificates.userId, userId), eq(certificates.isPublic, true)))
      .orderBy(desc(certificates.issuedAt)),
    db
      .select({
        id: labSubmissions.id,
        labTitle: courseLabs.title,
        labSummary: courseLabs.summary,
        courseSlug: courses.slug,
        courseTitle: courses.title,
        courseCategory: courses.category,
        courseLevel: courses.level,
        repoUrl: labSubmissions.repoUrl,
        liveUrl: labSubmissions.liveUrl,
        reviewedAt: labSubmissions.reviewedAt
      })
      .from(labSubmissions)
      .innerJoin(courseLabs, eq(labSubmissions.labId, courseLabs.id))
      .innerJoin(courses, eq(courseLabs.courseId, courses.id))
      .where(
        and(
          eq(labSubmissions.userId, userId),
          eq(labSubmissions.status, 'PASSED'),
          eq(labSubmissions.isShowcased, true),
          eq(courses.status, 'PUBLISHED')
        )
      )
      .orderBy(desc(labSubmissions.reviewedAt)),
    db
      .select({
        id: courses.id,
        slug: courses.slug,
        title: courses.title,
        summary: courses.summary,
        category: courses.category,
        level: courses.level,
        priceIdr: courses.priceIdr,
        chapterCount: sql<number>`coalesce(${chapterAgg.chapterCount}, 0)::int`,
        labCount: sql<number>`coalesce(${labAgg.labCount}, 0)::int`,
        enrolledCount: sql<number>`coalesce(${enrollAgg.enrolledCount}, 0)::int`
      })
      .from(courses)
      .leftJoin(chapterAgg, eq(chapterAgg.courseId, courses.id))
      .leftJoin(labAgg, eq(labAgg.courseId, courses.id))
      .leftJoin(enrollAgg, eq(enrollAgg.courseId, courses.id))
      .where(and(eq(courses.creatorId, userId), eq(courses.status, 'PUBLISHED')))
      .orderBy(desc(courses.createdAt))
  ]);

  return c.json({
    profile: {
      id: profile.id,
      name: profile.name,
      role: profile.role,
      memberSince: profile.createdAt.toISOString()
    },
    certificates: publicCertificates,
    showcasedLabs,
    authoredCourses
  });
});

certificateRoutes.post('/claim', requireAuth, async (c) => {
  const user = getAuthenticatedUser(c);
  const body = await parseJsonBody(c, claimCertificateSchema);

  const courseRows = await db
    .select({
      id: courses.id,
      slug: courses.slug,
      title: courses.title,
      category: courses.category,
      level: courses.level,
      creatorId: courses.creatorId
    })
    .from(courses)
    .where(eq(courses.slug, body.courseSlug))
    .limit(1);

  const course = courseRows[0];
  if (!course) {
    throw new AppError('NOT_FOUND', 404, 'Course not found');
  }

  const isPrivileged = user.role === 'ADMIN' || user.id === course.creatorId;
  const enrolled = isPrivileged
    ? true
    : await hasActiveEnrollmentCached(user.id, course.id);

  if (!enrolled) {
    throw new AppError(
      'FORBIDDEN',
      403,
      'Active course enrollment is required to claim a certificate'
    );
  }

  const existingRows = await db
    .select()
    .from(certificates)
    .where(and(eq(certificates.userId, user.id), eq(certificates.courseId, course.id)))
    .limit(1);

  if (existingRows[0]) {
    return c.json({ certificate: existingRows[0], newlyIssued: false });
  }

  const courseChapters = await db
    .select({ id: chapters.id })
    .from(chapters)
    .where(eq(chapters.courseId, course.id));

  if (courseChapters.length === 0) {
    throw new AppError(
      'CONFLICT',
      409,
      'This course does not have published chapters yet'
    );
  }

  const chapterIds = courseChapters.map((item) => item.id);
  const progressRows = await db
    .select({
      chapterId: chapterProgress.chapterId,
      isCompleted: chapterProgress.isCompleted,
      quizScore: chapterProgress.quizScore
    })
    .from(chapterProgress)
    .where(
      and(
        eq(chapterProgress.userId, user.id),
        inArray(chapterProgress.chapterId, chapterIds)
      )
    );

  const completedCount = progressRows.filter((item) => item.isCompleted).length;
  if (completedCount < courseChapters.length) {
    throw new AppError(
      'CONFLICT',
      409,
      `Complete all ${courseChapters.length} chapters before claiming your certificate (${completedCount}/${courseChapters.length} completed)`
    );
  }

  const quizScores = progressRows
    .map((item) => item.quizScore)
    .filter((score): score is number => typeof score === 'number');
  const averageQuizScore =
    quizScores.length > 0
      ? Math.round(quizScores.reduce((acc, value) => acc + value, 0) / quizScores.length)
      : null;

  const labs = await db
    .select({ id: courseLabs.id })
    .from(courseLabs)
    .where(eq(courseLabs.courseId, course.id));

  let passedLabs = 0;
  if (labs.length > 0) {
    const passedRows = await db
      .select({ id: labSubmissions.id })
      .from(labSubmissions)
      .where(
        and(
          eq(labSubmissions.userId, user.id),
          inArray(
            labSubmissions.labId,
            labs.map((item) => item.id)
          ),
          eq(labSubmissions.status, 'PASSED')
        )
      );
    passedLabs = passedRows.length;

    if (passedLabs < labs.length) {
      throw new AppError(
        'CONFLICT',
        409,
        `Pass creator review on all ${labs.length} hands-on lab(s) before claiming your certificate (${passedLabs}/${labs.length} verified)`
      );
    }
  }

  const now = new Date();
  const code = generateCertificateCode(now);

  const inserted = await db
    .insert(certificates)
    .values({
      userId: user.id,
      courseId: course.id,
      certificateCode: code,
      recipientName: user.name,
      courseTitle: course.title,
      completedChapters: courseChapters.length,
      averageQuizScore,
      completedLabs: passedLabs,
      isPublic: body.isPublic,
      issuedAt: now
    })
    .onConflictDoNothing({
      target: [certificates.userId, certificates.courseId]
    })
    .returning();

  const issued = inserted[0];
  if (!issued) {
    const racedRows = await db
      .select()
      .from(certificates)
      .where(and(eq(certificates.userId, user.id), eq(certificates.courseId, course.id)))
      .limit(1);

    if (racedRows[0]) {
      return c.json({ certificate: racedRows[0], newlyIssued: false });
    }
    throw new AppError('INTERNAL_ERROR', 500, 'Failed to issue certificate');
  }

  const appUrl = env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, '');
  const verifyUrl = `${appUrl}/certificates/${issued.certificateCode}`;
  await enqueueLifecycleNotification({
    userId: user.id,
    eventType: 'CERTIFICATE_ISSUED',
    idempotencyKey: `CERTIFICATE_ISSUED:${issued.id}`,
    subject: `Certificate Earned: ${course.title}`,
    textBody: `Congratulations, ${user.name}! You completed ${course.title} (${courseChapters.length} chapters${passedLabs > 0 ? `, ${passedLabs} creator-verified lab(s)` : ''}).`,
    actionUrl: verifyUrl,
    actionLabel: 'View & Download Certificate',
    templateParams: [user.name, course.title, verifyUrl]
  });

  return c.json({ certificate: issued, newlyIssued: true }, 201);
});

certificateRoutes.patch('/:code/visibility', requireAuth, async (c) => {
  const user = getAuthenticatedUser(c);
  const code = c.req.param('code').trim().toUpperCase();
  const body = await parseJsonBody(c, updateCertificateVisibilitySchema);

  const updated = await db
    .update(certificates)
    .set({ isPublic: body.isPublic })
    .where(and(eq(certificates.certificateCode, code), eq(certificates.userId, user.id)))
    .returning({
      id: certificates.id,
      certificateCode: certificates.certificateCode,
      isPublic: certificates.isPublic
    });

  if (!updated[0]) {
    throw new AppError('NOT_FOUND', 404, 'Certificate not found');
  }

  return c.json({ certificate: updated[0] });
});

certificateRoutes.get('/:code', async (c) => {
  await enforcePublicCertRateLimit(
    'lookup',
    extractClientIp(c.req.raw.headers),
    PUBLIC_CERT_LOOKUP_LIMIT_PER_MIN
  );

  const code = c.req.param('code').trim().toUpperCase();
  const viewer = c.get('user');

  const rows = await db
    .select({
      id: certificates.id,
      userId: certificates.userId,
      certificateCode: certificates.certificateCode,
      recipientName: certificates.recipientName,
      courseId: certificates.courseId,
      courseTitle: certificates.courseTitle,
      courseSlug: courses.slug,
      category: courses.category,
      level: courses.level,
      completedChapters: certificates.completedChapters,
      averageQuizScore: certificates.averageQuizScore,
      completedLabs: certificates.completedLabs,
      isPublic: certificates.isPublic,
      issuedAt: certificates.issuedAt
    })
    .from(certificates)
    .innerJoin(courses, eq(certificates.courseId, courses.id))
    .where(eq(certificates.certificateCode, code))
    .limit(1);

  const record = rows[0];
  if (!record) {
    throw new AppError('NOT_FOUND', 404, 'Certificate not found');
  }

  const canViewPrivate = Boolean(
    viewer && (viewer.id === record.userId || viewer.role === 'ADMIN')
  );
  if (!record.isPublic && !canViewPrivate) {
    throw new AppError(
      'NOT_FOUND',
      404,
      'This certificate has been set to private by its holder'
    );
  }

  const { userId: _hiddenUserId, ...publicCertificate } = record;
  const proof = signCertificateProof({
    certificateCode: record.certificateCode,
    recipientName: record.recipientName,
    courseTitle: record.courseTitle,
    issuedAtIso: record.issuedAt.toISOString()
  });
  return c.json({
    verified: true,
    certificate: publicCertificate,
    proof
  });
});

certificateRoutes.get('/:code/pdf', async (c) => {
  await enforcePublicCertRateLimit(
    'pdf',
    extractClientIp(c.req.raw.headers),
    PUBLIC_CERT_PDF_LIMIT_PER_MIN
  );

  const code = c.req.param('code').trim().toUpperCase();
  const viewer = c.get('user');

  const rows = await db
    .select({
      userId: certificates.userId,
      certificateCode: certificates.certificateCode,
      recipientName: certificates.recipientName,
      courseTitle: certificates.courseTitle,
      category: courses.category,
      level: courses.level,
      completedChapters: certificates.completedChapters,
      averageQuizScore: certificates.averageQuizScore,
      completedLabs: certificates.completedLabs,
      isPublic: certificates.isPublic,
      issuedAt: certificates.issuedAt
    })
    .from(certificates)
    .innerJoin(courses, eq(certificates.courseId, courses.id))
    .where(eq(certificates.certificateCode, code))
    .limit(1);

  const record = rows[0];
  if (!record) {
    throw new AppError('NOT_FOUND', 404, 'Certificate not found');
  }

  const canViewPrivate = Boolean(
    viewer && (viewer.id === record.userId || viewer.role === 'ADMIN')
  );
  if (!record.isPublic && !canViewPrivate) {
    throw new AppError(
      'NOT_FOUND',
      404,
      'This certificate has been set to private by its holder'
    );
  }

  const etag = `"cert-${record.certificateCode}-${record.issuedAt.getTime()}"`;
  if (c.req.raw.headers.get('if-none-match') === etag) {
    return new Response(null, {
      status: 304,
      headers: {
        ETag: etag,
        'Cache-Control': record.isPublic
          ? 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400'
          : 'private, no-store'
      }
    });
  }

  const appUrl = env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, '');
  const pdfBuffer = await generateCertificatePdfBuffer({
    certificateCode: record.certificateCode,
    recipientName: record.recipientName,
    courseTitle: record.courseTitle,
    category: record.category,
    level: record.level,
    completedChapters: record.completedChapters,
    completedLabs: record.completedLabs,
    averageQuizScore: record.averageQuizScore,
    issuedAt: record.issuedAt,
    verificationUrl: `${appUrl}/certificates/${record.certificateCode}`
  });

  return new Response(new Uint8Array(pdfBuffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${record.certificateCode}.pdf"`,
      ETag: etag,
      'Cache-Control': record.isPublic
        ? 'public, max-age=300, s-maxage=3600, stale-while-revalidate=86400'
        : 'private, no-store'
    }
  });
});
