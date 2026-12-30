import { createHash, randomUUID } from 'node:crypto';
import {
  chapters,
  courses,
  enrollments,
  notificationLogs,
  notificationPreferences,
  orders,
  promoCodes,
  users
} from '@tool-school/db';
import { eq, inArray, like } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from './app';
import { env } from './env';
import { auth } from './lib/auth';
import { db } from './lib/db';
import { dispatchLifecycleNotification } from './lib/notifications';
import {
  runProgressNudgeSweep,
  runSubscriptionLifecycleSweep
} from './lib/nudge-worker';
import {
  consumeMonthlyQuotaSlot,
  releaseMonthlyQuotaSlot
} from './lib/rate-limit';
import { redis } from './lib/redis';
import {
  createPublicInvoiceToken,
  createUnsubscribeToken
} from './lib/signed-tokens';

interface TestSessionActor {
  id: string;
  email: string;
  name: string;
  role: 'STUDENT' | 'CREATOR' | 'ADMIN';
  planTier: 'FREE' | 'PRO' | 'MAX';
}

describe('Authenticated moat happy-path integration flows', () => {
  const app = createApp();
  const runId = randomUUID().slice(0, 8);
  let dbAvailable = false;

  let creator!: TestSessionActor;
  let student!: TestSessionActor;
  let reporter!: TestSessionActor;
  let otherCreator!: TestSessionActor;
  let adminActor!: TestSessionActor;

  let testCourseId = '';
  let testCourseSlug = '';
  let otherCourseId = '';
  let otherChapterId = '';
  const testChapterIds: string[] = [];
  let createdLabId = '';
  let secondLabId = '';
  let submissionId = '';
  let freeOrderId = '';
  let issuedCertificateCode = '';
  let createdReviewId = '';

  const actorMap = new Map<string, TestSessionActor>();

  function authHeaders(actor: TestSessionActor, extra?: Record<string, string>) {
    return {
      'x-test-actor': actor.id,
      ...(extra ?? {})
    };
  }

  beforeAll(async () => {
    try {
      await db.select({ id: users.id }).from(users).limit(1);
      dbAvailable = true;
    } catch {
      dbAvailable = false;
      return;
    }

    vi.spyOn(auth.api, 'getSession').mockImplementation((async (input?: { headers?: Headers }) => {
      const actorId = input?.headers?.get('x-test-actor');
      if (!actorId) {
        return null;
      }
      const actor = actorMap.get(actorId);
      if (!actor) {
        return null;
      }
      return {
        session: {
          id: `test-session-${actor.id}`,
          userId: actor.id,
          token: `tok-${actor.id}`,
          expiresAt: new Date(Date.now() + 3600_000),
          createdAt: new Date(),
          updatedAt: new Date()
        },
        user: {
          id: actor.id,
          email: actor.email,
          name: actor.name,
          image: null,
          emailVerified: true,
          role: actor.role,
          planTier: actor.planTier,
          createdAt: new Date(),
          updatedAt: new Date()
        }
      };
    }) as unknown as typeof auth.api.getSession);

    const insertedUsers = await db
      .insert(users)
      .values([
        {
          email: `creator-${runId}@toolschool.test`,
          name: 'Test Creator',
          role: 'CREATOR',
          planTier: 'PRO'
        },
        {
          email: `student-${runId}@toolschool.test`,
          name: 'Test Student',
          role: 'STUDENT',
          planTier: 'FREE'
        },
        {
          email: `reporter-${runId}@toolschool.test`,
          name: 'Test Reporter',
          role: 'STUDENT',
          planTier: 'FREE'
        },
        {
          email: `other-creator-${runId}@toolschool.test`,
          name: 'Other Creator',
          role: 'CREATOR',
          planTier: 'PRO'
        },
        {
          email: `admin-${runId}@toolschool.test`,
          name: 'Test Admin',
          role: 'ADMIN',
          planTier: 'MAX'
        }
      ])
      .returning();

    creator = insertedUsers[0] as TestSessionActor;
    student = insertedUsers[1] as TestSessionActor;
    reporter = insertedUsers[2] as TestSessionActor;
    otherCreator = insertedUsers[3] as TestSessionActor;
    adminActor = insertedUsers[4] as TestSessionActor;

    for (const actor of [creator, student, reporter, otherCreator, adminActor]) {
      actorMap.set(actor.id, actor);
    }

    testCourseSlug = `moat-free-course-${runId}`;
    const insertedCourses = await db
      .insert(courses)
      .values([
        {
          creatorId: creator.id,
          slug: testCourseSlug,
          title: `Moat Free Course ${runId}`,
          summary: 'A free project-based test course covering verified labs and certificates.',
          category: 'Modern Software Engineering',
          level: 'BEGINNER',
          priceIdr: 0,
          status: 'PUBLISHED'
        },
        {
          creatorId: otherCreator.id,
          slug: `other-course-${runId}`,
          title: `Other Course ${runId}`,
          summary: 'Another creator course used to verify cross-course chapter isolation.',
          category: 'Applied AI Engineering',
          level: 'INTERMEDIATE',
          priceIdr: 199000,
          status: 'PUBLISHED'
        }
      ])
      .returning();

    testCourseId = insertedCourses[0]!.id;
    otherCourseId = insertedCourses[1]!.id;

    const insertedChapters = await db
      .insert(chapters)
      .values([
        {
          courseId: testCourseId,
          position: 1,
          title: 'Chapter 1: Typed Envelopes',
          slug: `ch-1-${runId}`,
          contentMd: '# Chapter 1\n\nContent for chapter one.',
          isFreePreview: true,
          indexStatus: 'READY',
          chunkCount: 1
        },
        {
          courseId: testCourseId,
          position: 2,
          title: 'Chapter 2: Idempotency Keys',
          slug: `ch-2-${runId}`,
          contentMd: '# Chapter 2\n\nContent for chapter two.',
          isFreePreview: false,
          indexStatus: 'READY',
          chunkCount: 1
        },
        {
          courseId: otherCourseId,
          position: 1,
          title: 'Foreign Chapter',
          slug: `foreign-ch-${runId}`,
          contentMd: '# Foreign\n\nBelongs to another course.',
          isFreePreview: false,
          indexStatus: 'READY',
          chunkCount: 1
        }
      ])
      .returning();

    testChapterIds.push(insertedChapters[0]!.id, insertedChapters[1]!.id);
    otherChapterId = insertedChapters[2]!.id;
  }, 30_000);

  afterAll(async () => {
    vi.restoreAllMocks();
    if (!dbAvailable) {
      return;
    }
    if (testCourseId) {
      await db.delete(orders).where(eq(orders.courseId, testCourseId));
      await db.delete(courses).where(eq(courses.id, testCourseId));
    }
    if (otherCourseId) {
      await db.delete(orders).where(eq(orders.courseId, otherCourseId));
      await db.delete(courses).where(eq(courses.id, otherCourseId));
    }
    const staleTestCourses = await db
      .select({ id: courses.id })
      .from(courses)
      .where(like(courses.slug, 'moat-free-course-%'));
    for (const row of staleTestCourses) {
      await db.delete(orders).where(eq(orders.courseId, row.id));
      await db.delete(courses).where(eq(courses.id, row.id));
    }
    const staleOtherCourses = await db
      .select({ id: courses.id })
      .from(courses)
      .where(like(courses.slug, 'other-course-%'));
    for (const row of staleOtherCourses) {
      await db.delete(orders).where(eq(orders.courseId, row.id));
      await db.delete(courses).where(eq(courses.id, row.id));
    }
    const testUsers = await db
      .select({ id: users.id })
      .from(users)
      .where(like(users.email, '%@toolschool.test'));
    await db.delete(promoCodes).where(like(promoCodes.code, 'TESTPROMO%'));
    const testUserIds = testUsers.map((row) => row.id);
    if (testUserIds.length > 0) {
      await db.delete(orders).where(inArray(orders.userId, testUserIds));
    }
    await db.delete(users).where(like(users.email, '%@toolschool.test'));
  }, 30_000);

  it('rejects cross-course chapterId on Studio lab creation and supports lab CRUD + reorder', async () => {
    if (!dbAvailable) {
      return;
    }

    const crossCourseRes = await app.request(`/api/studio/courses/${testCourseId}/labs`, {
      method: 'POST',
      headers: authHeaders(creator, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        chapterId: otherChapterId,
        title: 'Cross Course Lab Attempt',
        slug: `cross-lab-${runId}`,
        summary: 'Should be rejected because chapter belongs to another course.',
        instructionsMd: '## Invalid\n\nThis should fail ownership verification.',
        deliverableChecklist: ['Item one valid length', 'Item two valid length'],
        estimatedMinutes: 45
      })
    });
    expect(crossCourseRes.status).toBe(400);

    const createLab1 = await app.request(`/api/studio/courses/${testCourseId}/labs`, {
      method: 'POST',
      headers: authHeaders(creator, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        chapterId: testChapterIds[0],
        title: 'Build Idempotent API Lab',
        slug: `lab-one-${runId}`,
        summary: 'Ship an idempotent endpoint with validation and integration tests.',
        instructionsMd: '## Lab 1\n\nBuild and submit your repo link.',
        deliverableChecklist: [
          'Validate input with Zod schema',
          'Enforce idempotency key uniqueness'
        ],
        estimatedMinutes: 45
      })
    });
    expect(createLab1.status).toBe(201);
    const lab1Json = (await createLab1.json()) as { lab: { id: string } };
    createdLabId = lab1Json.lab.id;

    const createLab2 = await app.request(`/api/studio/courses/${testCourseId}/labs`, {
      method: 'POST',
      headers: authHeaders(creator, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        title: 'Second Optional Lab To Reorder And Delete',
        slug: `lab-two-${runId}`,
        summary: 'Second lab created to test reorder and delete cleanly.',
        instructionsMd: '## Lab 2\n\nTemporary lab for reorder test.',
        deliverableChecklist: ['Deliverable alpha check', 'Deliverable beta check'],
        estimatedMinutes: 30
      })
    });
    expect(createLab2.status).toBe(201);
    const lab2Json = (await createLab2.json()) as { lab: { id: string } };
    secondLabId = lab2Json.lab.id;

    const reorderRes = await app.request(`/api/studio/courses/${testCourseId}/labs/reorder`, {
      method: 'PATCH',
      headers: authHeaders(creator, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ labIds: [secondLabId, createdLabId] })
    });
    expect(reorderRes.status).toBe(200);
    const reorderBody = (await reorderRes.json()) as { labs: Array<{ id: string; position: number }> };
    expect(reorderBody.labs[0]?.id).toBe(secondLabId);
    expect(reorderBody.labs[0]?.position).toBe(1);

    const deleteLab2 = await app.request(
      `/api/studio/courses/${testCourseId}/labs/${secondLabId}`,
      {
        method: 'DELETE',
        headers: authHeaders(creator)
      }
    );
    expect(deleteLab2.status).toBe(200);
  });

  it('enrolls free learner, invalidates enrollment cache, logs LOG_ONLY welcome, and deduplicates by idempotencyKey', async () => {
    if (!dbAvailable) {
      return;
    }

    const freeCatalogRes = await app.request('/api/courses?freeOnly=true&limit=10');
    expect(freeCatalogRes.status).toBe(200);
    const freeCatalogBody = (await freeCatalogRes.json()) as {
      items: Array<{ slug: string; priceIdr: number }>;
    };
    expect(freeCatalogBody.items.some((item) => item.slug === testCourseSlug)).toBe(true);
    expect(freeCatalogBody.items.every((item) => item.priceIdr <= 0)).toBe(true);

    const preEnrollLearn = await app.request(`/api/learn/${testCourseSlug}`, {
      headers: authHeaders(student)
    });
    expect(preEnrollLearn.status).toBe(200);
    const preBody = (await preEnrollLearn.json()) as { hasActiveEnrollment: boolean };
    expect(preBody.hasActiveEnrollment).toBe(false);

    const checkoutRes = await app.request('/api/checkout', {
      method: 'POST',
      headers: authHeaders(student, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        orderType: 'COURSE_PURCHASE',
        courseSlug: testCourseSlug
      })
    });
    expect(checkoutRes.status).toBe(201);
    const checkoutBody = (await checkoutRes.json()) as {
      mode: string;
      order: { id: string };
    };
    expect(checkoutBody.mode).toBe('free');
    freeOrderId = checkoutBody.order.id;

    const publicInvoiceToken = createPublicInvoiceToken(freeOrderId);
    const invoiceTestIp = `198.51.100.${Math.floor(Math.random() * 200) + 10}`;
    const publicInvoiceRes = await app.request(
      `/api/billing/invoices/public/${publicInvoiceToken}`,
      { headers: { 'x-forwarded-for': invoiceTestIp } }
    );
    expect(publicInvoiceRes.status).toBe(200);
    const invoiceEtag = publicInvoiceRes.headers.get('etag');
    expect(invoiceEtag).toBeTruthy();
    const invoicePdf = Buffer.from(await publicInvoiceRes.arrayBuffer());
    expect(invoicePdf.subarray(0, 5).toString('utf8')).toBe('%PDF-');

    const invoiceNotModifiedRes = await app.request(
      `/api/billing/invoices/public/${publicInvoiceToken}`,
      {
        headers: {
          'x-forwarded-for': invoiceTestIp,
          'if-none-match': invoiceEtag!
        }
      }
    );
    expect(invoiceNotModifiedRes.status).toBe(304);

    const badInvoiceRes = await app.request('/api/billing/invoices/public/tampered.token', {
      headers: { 'x-forwarded-for': invoiceTestIp }
    });
    expect(badInvoiceRes.status).toBe(401);

    const burstIp = `203.0.113.${Math.floor(Math.random() * 200) + 10}`;
    for (let i = 0; i < 15; i += 1) {
      const hit = await app.request(`/api/billing/invoices/public/${publicInvoiceToken}`, {
        headers: { 'x-forwarded-for': burstIp, 'if-none-match': invoiceEtag! }
      });
      expect(hit.status).toBe(304);
    }
    const throttledInvoiceRes = await app.request(
      `/api/billing/invoices/public/${publicInvoiceToken}`,
      { headers: { 'x-forwarded-for': burstIp, 'if-none-match': invoiceEtag! } }
    );
    expect(throttledInvoiceRes.status).toBe(429);

    const postEnrollLearn = await app.request(`/api/learn/${testCourseSlug}`, {
      headers: authHeaders(student)
    });
    expect(postEnrollLearn.status).toBe(200);
    const postBody = (await postEnrollLearn.json()) as { hasActiveEnrollment: boolean };
    expect(postBody.hasActiveEnrollment).toBe(true);

    const duplicateDispatch = await dispatchLifecycleNotification({
      userId: student.id,
      eventType: 'WELCOME_ENROLLMENT',
      idempotencyKey: `WELCOME_ENROLLMENT:${checkoutBody.order.id}`,
      subject: 'Duplicate test',
      textBody: 'Should be deduplicated'
    });
    expect(duplicateDispatch[0]?.deduplicated).toBe(true);

    const logs = await db
      .select()
      .from(notificationLogs)
      .where(eq(notificationLogs.userId, student.id));
    expect(logs.length).toBe(1);
    expect(logs[0]?.status).toBe('LOG_ONLY');
  });

  it('enforces SUBMITTED -> creator review -> PASSED lab semantics and consistent certificate eligibility', async () => {
    if (!dbAvailable) {
      return;
    }

    for (const chapterId of testChapterIds) {
      const progRes = await app.request(
        `/api/learn/${testCourseSlug}/chapters/${chapterId}/progress`,
        {
          method: 'PUT',
          headers: authHeaders(student, { 'Content-Type': 'application/json' }),
          body: JSON.stringify({ isCompleted: true, quizScore: 95 })
        }
      );
      expect(progRes.status).toBe(200);
    }

    const submitLabRes = await app.request(`/api/labs/${createdLabId}/submit`, {
      method: 'PUT',
      headers: authHeaders(student, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        repoUrl: 'https://github.com/toolschool/student-lab-repo',
        notes: 'Implemented all Zod validation and idempotency key checks.',
        isShowcased: true,
        checkedItems: [
          'Validate input with Zod schema',
          'Enforce idempotency key uniqueness'
        ]
      })
    });
    expect(submitLabRes.status).toBe(200);
    const subBody = (await submitLabRes.json()) as {
      submission: { id: string; status: string };
    };
    submissionId = subBody.submission.id;
    expect(subBody.submission.status).toBe('SUBMITTED');

    const blockedClaimRes = await app.request('/api/certificates/claim', {
      method: 'POST',
      headers: authHeaders(student, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ courseSlug: testCourseSlug })
    });
    expect(blockedClaimRes.status).toBe(409);

    const revisionRes = await app.request(
      `/api/studio/courses/${testCourseId}/lab-submissions/${submissionId}`,
      {
        method: 'PATCH',
        headers: authHeaders(creator, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          status: 'NEEDS_REVISION',
          reviewerFeedback: 'Please add a test case for duplicate key handling.'
        })
      }
    );
    expect(revisionRes.status).toBe(200);
    const revBody = (await revisionRes.json()) as { submission: { status: string } };
    expect(revBody.submission.status).toBe('NEEDS_REVISION');

    const approveRes = await app.request(
      `/api/studio/courses/${testCourseId}/lab-submissions/${submissionId}`,
      {
        method: 'PATCH',
        headers: authHeaders(creator, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          status: 'PASSED',
          reviewerFeedback: 'Verified tests and clean architecture.'
        })
      }
    );
    expect(approveRes.status).toBe(200);
    const approveBody = (await approveRes.json()) as { submission: { status: string } };
    expect(approveBody.submission.status).toBe('PASSED');

    const claim1 = await app.request('/api/certificates/claim', {
      method: 'POST',
      headers: authHeaders(student, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ courseSlug: testCourseSlug })
    });
    expect(claim1.status).toBe(201);
    const cert1Body = (await claim1.json()) as {
      newlyIssued: boolean;
      certificate: { certificateCode: string; completedLabs: number };
    };
    expect(cert1Body.newlyIssued).toBe(true);
    expect(cert1Body.certificate.completedLabs).toBe(1);
    expect(cert1Body.certificate.certificateCode).toMatch(/^TS-\d{4}-[A-F0-9]{12}$/);
    issuedCertificateCode = cert1Body.certificate.certificateCode;

    const claim2 = await app.request('/api/certificates/claim', {
      method: 'POST',
      headers: authHeaders(student, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ courseSlug: testCourseSlug })
    });
    expect(claim2.status).toBe(200);
    const cert2Body = (await claim2.json()) as {
      newlyIssued: boolean;
      certificate: { certificateCode: string };
    };
    expect(cert2Body.newlyIssued).toBe(false);
    expect(cert2Body.certificate.certificateCode).toBe(issuedCertificateCode);

    const pdfRes = await app.request(`/api/certificates/${issuedCertificateCode}/pdf`);
    expect(pdfRes.status).toBe(200);
    const etag = pdfRes.headers.get('etag');
    expect(etag).toBeTruthy();
    const pdfBytes = Buffer.from(await pdfRes.arrayBuffer());
    expect(pdfBytes.subarray(0, 5).toString('utf8')).toBe('%PDF-');

    const notModifiedRes = await app.request(`/api/certificates/${issuedCertificateCode}/pdf`, {
      headers: { 'if-none-match': etag! }
    });
    expect(notModifiedRes.status).toBe(304);

    const showcaseRes = await app.request('/api/labs/showcase?limit=20');
    expect(showcaseRes.status).toBe(200);
    const showcaseBody = (await showcaseRes.json()) as {
      items: Array<Record<string, unknown>>;
    };
    const showcasedMatch = showcaseBody.items.find((item) => item.id === submissionId);
    expect(showcasedMatch).toBeTruthy();
    expect(showcasedMatch?.notes).toBeUndefined();

    const invalidShowcaseQueryRes = await app.request('/api/labs/showcase?limit=999');
    expect(invalidShowcaseQueryRes.status).toBe(400);

    const hideCertRes = await app.request(
      `/api/certificates/${issuedCertificateCode}/visibility`,
      {
        method: 'PATCH',
        headers: authHeaders(student, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({ isPublic: false })
      }
    );
    expect(hideCertRes.status).toBe(200);

    const anonPrivateLookup = await app.request(`/api/certificates/${issuedCertificateCode}`);
    expect(anonPrivateLookup.status).toBe(404);

    const ownerPrivateLookup = await app.request(`/api/certificates/${issuedCertificateCode}`, {
      headers: authHeaders(student)
    });
    expect(ownerPrivateLookup.status).toBe(200);
  }, 20_000);

  it('enforces verified review rules, hides userId in public responses, and supports report + pagination', async () => {
    if (!dbAvailable) {
      return;
    }

    const createReviewRes = await app.request(`/api/reviews/course/${testCourseSlug}`, {
      method: 'PUT',
      headers: authHeaders(student, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        rating: 5,
        headline: 'Best hands-on API lab',
        body: 'Creator review feedback on the lab really sharpened my error handling.'
      })
    });
    expect(createReviewRes.status).toBe(200);

    const listRes = await app.request(
      `/api/reviews/course/${testCourseSlug}?limit=5&offset=0`,
      { headers: authHeaders(student) }
    );
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as {
      pagination: { limit: number; total: number; hasMore: boolean };
      items: Array<Record<string, unknown>>;
    };
    expect(listBody.pagination.total).toBe(1);
    expect(listBody.items[0]?.userId).toBeUndefined();
    expect(listBody.items[0]?.isMine).toBe(true);
    expect(listBody.items[0]?.verifiedEnrollment).toBe(true);
    createdReviewId = String(listBody.items[0]?.id ?? '');

    const reportRes = await app.request(`/api/reviews/${createdReviewId}/report`, {
      method: 'POST',
      headers: authHeaders(reporter, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ reason: 'Testing moderation report workflow.' })
    });
    expect(reportRes.status).toBe(200);
    const reportBody = (await reportRes.json()) as {
      review: { reportCount: number; isHidden: boolean };
    };
    expect(reportBody.review.reportCount).toBe(1);
    expect(reportBody.review.isHidden).toBe(false);

    const duplicateReportRes = await app.request(`/api/reviews/${createdReviewId}/report`, {
      method: 'POST',
      headers: authHeaders(reporter, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ reason: 'Trying to brigade the same review twice.' })
    });
    expect(duplicateReportRes.status).toBe(409);

    const secondReporterRes = await app.request(`/api/reviews/${createdReviewId}/report`, {
      method: 'POST',
      headers: authHeaders(creator, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ reason: 'Second distinct account confirming report.' })
    });
    expect(secondReporterRes.status).toBe(200);
    const secondReportBody = (await secondReporterRes.json()) as {
      review: { reportCount: number; isHidden: boolean };
    };
    expect(secondReportBody.review.reportCount).toBe(2);
    expect(secondReportBody.review.isHidden).toBe(false);
  }, 15_000);

  it('rate-limits test notifications and deduplicates weekly progress nudges', async () => {
    if (!dbAvailable) {
      return;
    }

    for (let i = 0; i < 5; i += 1) {
      const res = await app.request('/api/notifications/test', {
        method: 'POST',
        headers: authHeaders(reporter, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({ channel: 'EMAIL' })
      });
      expect(res.status).toBe(200);
    }

    const rateLimited = await app.request('/api/notifications/test', {
      method: 'POST',
      headers: authHeaders(reporter, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ channel: 'EMAIL' })
    });
    expect(rateLimited.status).toBe(429);

    const fixedNow = new Date('2026-12-10T10:00:00.000Z');
    const tenDaysAgo = new Date(fixedNow.getTime() - 10 * 24 * 60 * 60 * 1000);
    await db.insert(enrollments).values({
      userId: reporter.id,
      courseId: testCourseId,
      status: 'ACTIVE',
      enrolledAt: tenDaysAgo
    });

    const sweep1 = await runProgressNudgeSweep(fixedNow);
    expect(sweep1.inactivityNudges).toBeGreaterThanOrEqual(1);

    const sweep2 = await runProgressNudgeSweep(fixedNow);
    expect(sweep2.inactivityNudges).toBe(0);
  }, 15_000);

  it('handles refund webhook revocation, subscription expiry downgrade, lab appeal -> admin override, referrals, and analytics funnel', async () => {
    if (!dbAvailable) {
      return;
    }

    const grossAmount = '0.00';
    const statusCode = '200';
    const refundSig = createHash('sha512')
      .update(`${freeOrderId}${statusCode}${grossAmount}${env.MIDTRANS_SERVER_KEY}`)
      .digest('hex');

    const refundRes = await app.request('/api/webhooks/payment?provider=MIDTRANS', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        order_id: freeOrderId,
        status_code: statusCode,
        gross_amount: grossAmount,
        signature_key: refundSig,
        transaction_status: 'refund',
        transaction_id: `tx-refund-${runId}`
      })
    });
    expect(refundRes.status).toBe(200);

    const enrollmentAfterRefund = await db
      .select({ status: enrollments.status })
      .from(enrollments)
      .where(eq(enrollments.userId, student.id))
      .limit(1);
    expect(enrollmentAfterRefund[0]?.status).toBe('REVOKED');

    const lateSettlementRes = await app.request('/api/webhooks/payment?provider=MIDTRANS', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        order_id: freeOrderId,
        status_code: statusCode,
        gross_amount: grossAmount,
        signature_key: refundSig,
        transaction_status: 'settlement',
        transaction_id: `tx-late-settle-${runId}`
      })
    });
    expect(lateSettlementRes.status).toBe(200);

    const [orderAfterLateSettle, enrollmentAfterLateSettle] = await Promise.all([
      db.select({ status: orders.status }).from(orders).where(eq(orders.id, freeOrderId)).limit(1),
      db
        .select({ status: enrollments.status })
        .from(enrollments)
        .where(eq(enrollments.userId, student.id))
        .limit(1)
    ]);
    expect(orderAfterLateSettle[0]?.status).toBe('REFUNDED');
    expect(enrollmentAfterLateSettle[0]?.status).toBe('REVOKED');

    const pendingMismatchOrder = await db
      .insert(orders)
      .values({
        userId: reporter.id,
        courseId: null,
        orderType: 'AI_PRO_SUBSCRIPTION',
        targetPlanTier: 'PRO',
        billingCycle: 'MONTHLY',
        amountIdr: 149000,
        platformFeeIdr: 149000,
        creatorNetIdr: 0,
        status: 'PENDING',
        provider: 'MIDTRANS',
        providerRef: `pending-mismatch-${runId}`
      })
      .returning();

    const mismatchOrderId = pendingMismatchOrder[0]!.id;
    const mismatchAmount = '1000.00';
    const mismatchSig = createHash('sha512')
      .update(`${mismatchOrderId}${statusCode}${mismatchAmount}${env.MIDTRANS_SERVER_KEY}`)
      .digest('hex');

    const mismatchRes = await app.request('/api/webhooks/payment?provider=MIDTRANS', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        order_id: mismatchOrderId,
        status_code: statusCode,
        gross_amount: mismatchAmount,
        signature_key: mismatchSig,
        transaction_status: 'settlement',
        transaction_id: `tx-mismatch-${runId}`
      })
    });
    expect(mismatchRes.status).toBe(400);

    const orderAfterMismatch = await db
      .select({ status: orders.status })
      .from(orders)
      .where(eq(orders.id, mismatchOrderId))
      .limit(1);
    expect(orderAfterMismatch[0]?.status).toBe('PENDING');

    const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
    await db
      .update(users)
      .set({ planTier: 'PRO', planBillingCycle: 'MONTHLY', planExpiresAt: yesterday })
      .where(eq(users.id, reporter.id));

    const subSweep = await runSubscriptionLifecycleSweep(new Date());
    expect(subSweep.downgradedCount).toBeGreaterThanOrEqual(1);

    const downgradedUser = await db
      .select({ planTier: users.planTier, planExpiresAt: users.planExpiresAt })
      .from(users)
      .where(eq(users.id, reporter.id))
      .limit(1);
    expect(downgradedUser[0]?.planTier).toBe('FREE');
    expect(downgradedUser[0]?.planExpiresAt).toBeNull();

    const reporterSubRes = await app.request(`/api/labs/${createdLabId}/submit`, {
      method: 'PUT',
      headers: authHeaders(reporter, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        repoUrl: 'https://github.com/toolschool/reporter-lab',
        notes: 'Submitting lab for admin appeal and override testing.',
        checkedItems: ['Validate input with Zod schema']
      })
    });
    expect(reporterSubRes.status).toBe(200);
    const reporterSub = (await reporterSubRes.json()) as { submission: { id: string } };

    const prematureAppealRes = await app.request(
      `/api/labs/submissions/${reporterSub.submission.id}/appeal`,
      {
        method: 'POST',
        headers: authHeaders(reporter, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          reason: 'Attempting to appeal while submission is still pending review.'
        })
      }
    );
    expect(prematureAppealRes.status).toBe(409);

    const requestRevisionRes = await app.request(
      `/api/studio/courses/${testCourseId}/lab-submissions/${reporterSub.submission.id}`,
      {
        method: 'PATCH',
        headers: authHeaders(creator, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          status: 'NEEDS_REVISION',
          reviewerFeedback: 'Please document edge-case handling in README.'
        })
      }
    );
    expect(requestRevisionRes.status).toBe(200);

    const appealRes = await app.request(
      `/api/labs/submissions/${reporterSub.submission.id}/appeal`,
      {
        method: 'POST',
        headers: authHeaders(reporter, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          reason: 'Disputing revision request because edge-case documentation is already present.'
        })
      }
    );
    expect(appealRes.status).toBe(200);
    const appealBody = (await appealRes.json()) as {
      submission: { appealCount: number; reportCount: number };
    };
    expect(appealBody.submission.appealCount).toBe(1);
    expect(appealBody.submission.reportCount).toBe(0);

    const duplicateAppealRes = await app.request(
      `/api/labs/submissions/${reporterSub.submission.id}/appeal`,
      {
        method: 'POST',
        headers: authHeaders(reporter, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          reason: 'Submitting duplicate appeal while one is already open.'
        })
      }
    );
    expect(duplicateAppealRes.status).toBe(409);

    const adminQueueRes = await app.request('/api/admin/moderation/labs', {
      headers: authHeaders(adminActor)
    });
    expect(adminQueueRes.status).toBe(200);
    const adminQueueBody = (await adminQueueRes.json()) as {
      items: Array<{ id: string }>;
    };
    expect(adminQueueBody.items.some((item) => item.id === reporterSub.submission.id)).toBe(true);

    const adminOverrideRes = await app.request(
      `/api/admin/moderation/labs/${reporterSub.submission.id}`,
      {
        method: 'PATCH',
        headers: authHeaders(adminActor, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          status: 'PASSED',
          reviewerFeedback: 'Verified via admin moderation queue.'
        })
      }
    );
    expect(adminOverrideRes.status).toBe(200);

    const refGenRes = await app.request('/api/billing/referral', {
      headers: authHeaders(student)
    });
    expect(refGenRes.status).toBe(200);
    const refGenBody = (await refGenRes.json()) as { referralCode: string };

    const refClaimRes = await app.request('/api/billing/referral/claim', {
      method: 'POST',
      headers: authHeaders(reporter, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ referralCode: refGenBody.referralCode })
    });
    expect(refClaimRes.status).toBe(200);
    const refClaimBody = (await refClaimRes.json()) as { attributed: boolean };
    expect(refClaimBody.attributed).toBe(true);

    const eventRes = await app.request('/api/analytics/events', {
      method: 'POST',
      headers: authHeaders(reporter, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        eventName: 'pricing_view',
        courseSlug: testCourseSlug,
        metadata: { source: 'integration_test' }
      })
    });
    expect(eventRes.status).toBe(201);

    const funnelRes = await app.request('/api/admin/analytics/funnel?days=30', {
      headers: authHeaders(adminActor)
    });
    expect(funnelRes.status).toBe(200);
    const funnelBody = (await funnelRes.json()) as {
      events: Record<string, { count: number }>;
    };
    expect((funnelBody.events.pricing_view?.count ?? 0)).toBeGreaterThanOrEqual(1);

    const bogusCourseEventRes = await app.request('/api/analytics/events', {
      method: 'POST',
      headers: authHeaders(reporter, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        eventName: 'page_view',
        courseId: '99999999-9999-4999-8999-999999999999',
        metadata: { utm_source: 'test_campaign' }
      })
    });
    expect(bogusCourseEventRes.status).toBe(201);

    const oversizedAnalyticsRes = await app.request('/api/analytics/events', {
      method: 'POST',
      headers: authHeaders(reporter, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        eventName: 'page_view',
        metadata: { spam: 'x'.repeat(5000) }
      })
    });
    expect(oversizedAnalyticsRes.status).toBe(400);

    const escapedWildcardRes = await app.request('/api/courses?q=%25_no_match_wildcard_%25');
    expect(escapedWildcardRes.status).toBe(200);
    const escapedWildcardBody = (await escapedWildcardRes.json()) as { items: unknown[] };
    expect(escapedWildcardBody.items).toHaveLength(0);

    const nextMonth = new Date(Date.now() + 25 * 24 * 60 * 60 * 1000);
    await db
      .update(users)
      .set({ planTier: 'PRO', planBillingCycle: 'MONTHLY', planExpiresAt: nextMonth })
      .where(eq(users.id, reporter.id));

    const deferredCancelRes = await app.request('/api/billing/subscription/change', {
      method: 'POST',
      headers: authHeaders(reporter, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ targetPlanTier: 'FREE' })
    });
    expect(deferredCancelRes.status).toBe(200);
    const deferredBody = (await deferredCancelRes.json()) as {
      mode: string;
      planTier: string;
      effectiveAt: string;
    };
    expect(deferredBody.mode).toBe('SCHEDULED_END_OF_CYCLE');
    expect(deferredBody.planTier).toBe('PRO');
    expect(deferredBody.effectiveAt).toBeTruthy();

    const oldSubOrder = await db
      .insert(orders)
      .values({
        userId: reporter.id,
        courseId: null,
        orderType: 'AI_PRO_SUBSCRIPTION',
        targetPlanTier: 'PRO',
        billingCycle: 'MONTHLY',
        amountIdr: 149000,
        platformFeeIdr: 149000,
        creatorNetIdr: 0,
        status: 'PAID',
        provider: 'MIDTRANS',
        providerRef: `old-sub-${runId}`,
        paidAt: new Date(Date.now() - 40 * 24 * 60 * 60 * 1000)
      })
      .returning();

    await db.insert(orders).values({
      userId: reporter.id,
      courseId: null,
      orderType: 'AI_PRO_SUBSCRIPTION',
      targetPlanTier: 'PRO',
      billingCycle: 'MONTHLY',
      amountIdr: 149000,
      platformFeeIdr: 149000,
      creatorNetIdr: 0,
      status: 'PAID',
      provider: 'MIDTRANS',
      providerRef: `new-sub-${runId}`,
      paidAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000)
    });

    const oldRefundSig = createHash('sha512')
      .update(`${oldSubOrder[0]!.id}200149000.00${env.MIDTRANS_SERVER_KEY}`)
      .digest('hex');

    const oldSubRefundRes = await app.request('/api/webhooks/payment?provider=MIDTRANS', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        order_id: oldSubOrder[0]!.id,
        status_code: '200',
        gross_amount: '149000.00',
        signature_key: oldRefundSig,
        transaction_status: 'refund',
        transaction_id: `tx-old-sub-refund-${runId}`
      })
    });
    expect(oldSubRefundRes.status).toBe(200);

    const stillProUser = await db
      .select({ planTier: users.planTier })
      .from(users)
      .where(eq(users.id, reporter.id))
      .limit(1);
    expect(stillProUser[0]?.planTier).toBe('PRO');

    const immediateCancelRes = await app.request('/api/billing/subscription/change', {
      method: 'POST',
      headers: authHeaders(reporter, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ targetPlanTier: 'FREE', immediate: true })
    });
    expect(immediateCancelRes.status).toBe(200);
    const immediateBody = (await immediateCancelRes.json()) as {
      mode: string;
      planTier: string;
    };
    expect(immediateBody.mode).toBe('UPDATED');
    expect(immediateBody.planTier).toBe('FREE');
  }, 25_000);

  it('supports RFC 8058 one-click email unsubscribe without an auth session', async () => {
    if (!dbAvailable) {
      return;
    }

    const token = createUnsubscribeToken(student.id);
    const unsubscribeRes = await app.request(`/api/notifications/unsubscribe/${token}`, {
      method: 'POST'
    });
    expect(unsubscribeRes.status).toBe(200);

    const prefs = await db
      .select({ emailEnabled: notificationPreferences.emailEnabled })
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, student.id))
      .limit(1);
    expect(prefs[0]?.emailEnabled).toBe(false);

    const suppressedNudge = await dispatchLifecycleNotification({
      userId: student.id,
      eventType: 'PROGRESS_NUDGE',
      subject: 'Nudge after unsubscribe',
      textBody: 'Should not send to unsubscribed learner.'
    });
    expect(suppressedNudge).toHaveLength(0);

    const transactionalReceipt = await dispatchLifecycleNotification({
      userId: student.id,
      eventType: 'WELCOME_ENROLLMENT',
      idempotencyKey: `RECEIPT_EXEMPT_${runId}`,
      subject: 'Order Receipt (Exempt From Unsubscribe)',
      textBody: 'Your order receipt is always delivered.',
      receipt: {
        orderId: freeOrderId,
        itemTitle: 'Moat Free Course',
        amountIdr: 0,
        invoiceUrl: 'https://toolschool.dev/api/billing/invoices/public/demo'
      }
    });
    expect(transactionalReceipt.some((item) => item.channel === 'EMAIL')).toBe(true);

    const certEmail = await dispatchLifecycleNotification({
      userId: student.id,
      eventType: 'CERTIFICATE_ISSUED',
      idempotencyKey: `CERT_EXEMPT_${runId}`,
      subject: 'Certificate Earned (Exempt From Unsubscribe)',
      textBody: 'Your earned credential link is always delivered.'
    });
    expect(certEmail.some((item) => item.channel === 'EMAIL')).toBe(true);

    const invalidRes = await app.request('/api/notifications/unsubscribe/not-a-real-token', {
      method: 'GET'
    });
    expect(invalidRes.status).toBe(400);

    const quotaKey = `ts:quota:test-concurrency:${runId}`;
    let redisReady = false;
    try {
      if (redis.status === 'wait') {
        await redis.connect();
      }
      if (redis.status === 'ready') {
        await redis.ping();
        redisReady = true;
      }
    } catch {
      redisReady = false;
    }

    if (redisReady) {
      try {
        const parallelReservations = await Promise.all(
          Array.from({ length: 8 }, () =>
            consumeMonthlyQuotaSlot({
              client: redis,
              key: quotaKey,
              limit: 3,
              ttlSeconds: 120,
              seed: 0
            })
          )
        );
        expect(parallelReservations.filter((item) => item.allowed)).toHaveLength(3);
        expect(parallelReservations.filter((item) => !item.allowed)).toHaveLength(5);

        const refundedCount = await releaseMonthlyQuotaSlot({
          client: redis,
          key: quotaKey
        });
        expect(refundedCount).toBe(2);

        const nextReservation = await consumeMonthlyQuotaSlot({
          client: redis,
          key: quotaKey,
          limit: 3,
          ttlSeconds: 120,
          seed: 0
        });
        expect(nextReservation.allowed).toBe(true);
        expect(nextReservation.used).toBe(3);
      } finally {
        await redis.del(quotaKey).catch(() => undefined);
      }
    }
  });

  it('supports account profile updates, promo checkout, pending order cancel, admin roles, chapter Q&A, studio inbox/payouts, and public portfolios', async () => {
    if (!dbAvailable) {
      return;
    }

    const authConfigRes = await app.request('/api/auth-config');
    expect(authConfigRes.status).toBe(200);
    const authConfigBody = (await authConfigRes.json()) as { googleEnabled: boolean };
    expect(typeof authConfigBody.googleEnabled).toBe('boolean');

    const updateNameRes = await app.request('/api/me', {
      method: 'PATCH',
      headers: authHeaders(student, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ name: 'Test Student Updated' })
    });
    expect(updateNameRes.status).toBe(200);
    const updatedMe = (await updateNameRes.json()) as { user: { name: string } };
    expect(updatedMe.user.name).toBe('Test Student Updated');

    const overviewRes = await app.request('/api/billing/overview', {
      headers: authHeaders(reporter)
    });
    expect(overviewRes.status).toBe(200);
    const overviewBody = (await overviewRes.json()) as {
      ownedCourses: Array<{ totalChapters?: number; completedChapters?: number }>;
    };
    expect(overviewBody.ownedCourses.length).toBeGreaterThanOrEqual(1);
    expect(typeof overviewBody.ownedCourses[0]?.totalChapters).toBe('number');

    const promoCodeValue = `TESTPROMO${runId.toUpperCase()}`;
    const createPromoRes = await app.request('/api/admin/promos', {
      method: 'POST',
      headers: authHeaders(adminActor, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        code: promoCodeValue,
        discountType: 'PERCENT',
        discountValue: 20,
        maxUses: 5
      })
    });
    expect(createPromoRes.status).toBe(201);

    const validatePromoRes = await app.request('/api/checkout/validate-promo', {
      method: 'POST',
      headers: authHeaders(reporter, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        code: promoCodeValue,
        orderType: 'AI_PRO_SUBSCRIPTION',
        targetPlanTier: 'PRO',
        billingCycle: 'MONTHLY'
      })
    });
    expect(validatePromoRes.status).toBe(200);
    const validatedPromo = (await validatePromoRes.json()) as {
      promo: { code: string; discountIdr: number; finalAmountIdr: number };
    };
    expect(validatedPromo.promo.code).toBe(promoCodeValue);
    expect(validatedPromo.promo.discountIdr).toBeGreaterThan(0);

    await db
      .update(promoCodes)
      .set({ usedCount: 1 })
      .where(eq(promoCodes.code, promoCodeValue));

    const pendingOrderToCancel = await db
      .insert(orders)
      .values({
        userId: reporter.id,
        courseId: null,
        orderType: 'AI_MAX_SUBSCRIPTION',
        targetPlanTier: 'MAX',
        billingCycle: 'MONTHLY',
        amountIdr: 279200,
        discountIdr: 69800,
        promoCode: promoCodeValue,
        platformFeeIdr: 279200,
        creatorNetIdr: 0,
        status: 'PENDING',
        provider: 'MIDTRANS',
        providerRef: `cancel-me-${runId}`
      })
      .returning();

    const cancelOrderRes = await app.request(
      `/api/billing/orders/${pendingOrderToCancel[0]!.id}`,
      {
        method: 'DELETE',
        headers: authHeaders(reporter)
      }
    );
    expect(cancelOrderRes.status).toBe(200);

    const promoAfterCancel = await db
      .select({ usedCount: promoCodes.usedCount })
      .from(promoCodes)
      .where(eq(promoCodes.code, promoCodeValue))
      .limit(1);
    expect(promoAfterCancel[0]?.usedCount).toBe(0);

    const selfDemoteRes = await app.request(`/api/admin/users/${adminActor.id}/role`, {
      method: 'PATCH',
      headers: authHeaders(adminActor, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ role: 'STUDENT' })
    });
    expect(selfDemoteRes.status).toBe(409);

    const promoteRes = await app.request(`/api/admin/users/${reporter.id}/role`, {
      method: 'PATCH',
      headers: authHeaders(adminActor, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ role: 'CREATOR' })
    });
    expect(promoteRes.status).toBe(200);
    const promoted = (await promoteRes.json()) as { user: { role: string } };
    expect(promoted.user.role).toBe('CREATOR');

    const askRes = await app.request(
      `/api/learn/${testCourseSlug}/chapters/${testChapterIds[0]}/discussions`,
      {
        method: 'POST',
        headers: authHeaders(reporter, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          body: 'Should we run health checks on a separate timeout?'
        })
      }
    );
    expect(askRes.status).toBe(201);
    const askBody = (await askRes.json()) as { discussion: { id: string } };

    const replyRes = await app.request(
      `/api/learn/${testCourseSlug}/chapters/${testChapterIds[0]}/discussions`,
      {
        method: 'POST',
        headers: authHeaders(creator, { 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          parentId: askBody.discussion.id,
          body: 'Yes, keep readiness checks under 2 seconds.'
        })
      }
    );
    expect(replyRes.status).toBe(201);
    const replyBody = (await replyRes.json()) as {
      discussion: { isCreatorAnswer: boolean };
    };
    expect(replyBody.discussion.isCreatorAnswer).toBe(true);

    const pinRes = await app.request(`/api/learn/discussions/${askBody.discussion.id}/pin`, {
      method: 'PATCH',
      headers: authHeaders(creator, { 'Content-Type': 'application/json' }),
      body: JSON.stringify({ isPinned: true })
    });
    expect(pinRes.status).toBe(200);

    const listQaRes = await app.request(
      `/api/learn/${testCourseSlug}/chapters/${testChapterIds[0]}/discussions`,
      { headers: authHeaders(reporter) }
    );
    expect(listQaRes.status).toBe(200);
    const listQaBody = (await listQaRes.json()) as {
      items: Array<{ id: string; isPinned: boolean }>;
    };
    expect(listQaBody.items.length).toBeGreaterThanOrEqual(2);
    expect(listQaBody.items[0]?.isPinned).toBe(true);

    const deleteQaRes = await app.request(
      `/api/learn/discussions/${askBody.discussion.id}`,
      {
        method: 'DELETE',
        headers: authHeaders(creator)
      }
    );
    expect(deleteQaRes.status).toBe(200);

    const [pendingLabsRes, payoutsRes, portfolioRes] = await Promise.all([
      app.request('/api/studio/pending-labs', { headers: authHeaders(creator) }),
      app.request('/api/studio/payouts', { headers: authHeaders(creator) }),
      app.request(`/api/certificates/portfolio/${student.id}`)
    ]);
    expect(pendingLabsRes.status).toBe(200);
    expect(payoutsRes.status).toBe(200);
    expect(portfolioRes.status).toBe(200);
    const portfolioBody = (await portfolioRes.json()) as {
      profile: { name: string };
      showcasedLabs: Array<Record<string, unknown>>;
    };
    expect(portfolioBody.profile.name).toBe('Test Student Updated');
    expect(portfolioBody.showcasedLabs.every((lab) => lab.notes === undefined)).toBe(true);
  }, 20_000);
});
