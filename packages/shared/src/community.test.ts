import { describe, expect, it } from 'vitest';
import {
  activateCreatorSchema,
  claimCertificateSchema,
  createChapterDiscussionSchema,
  labShowcaseQuerySchema,
  normalizeWhatsappPhone,
  reportCourseReviewSchema,
  reviewLabSubmissionSchema,
  submitLabSchema,
  trackAnalyticsEventSchema,
  updateAccountProfileSchema,
  updateChapterDiscussionSchema,
  updateCourseLabSchema,
  updateNotificationPreferencesSchema,
  updateUserRoleSchema,
  upsertCourseReviewSchema
} from './schemas/community';
import {
  calculatePromoDiscountIdr,
  createPromoCodeSchema
} from './schemas/billing';
import { courseCatalogQuerySchema } from './schemas/course';
import { upsertChapterNoteSchema } from './schemas/learning';

describe('Community, lab, and notification schemas', () => {
  it('validates course reviews and rejects out-of-range ratings', () => {
    expect(
      upsertCourseReviewSchema.safeParse({
        rating: 5,
        headline: 'Solid systems course',
        body: 'Built the pgvector pipeline and shipped it to staging.'
      }).success
    ).toBe(true);

    expect(
      upsertCourseReviewSchema.safeParse({
        rating: 6,
        body: 'Invalid star count'
      }).success
    ).toBe(false);
  });

  it('validates lab submissions with http/https URLs only', () => {
    expect(
      submitLabSchema.safeParse({
        repoUrl: 'https://github.com/toolschool/demo-api',
        liveUrl: 'https://demo.toolschool.dev',
        notes: 'All contract tests and rate limiter checks passing.',
        checkedItems: ['Return consistent error envelopes']
      }).success
    ).toBe(true);

    expect(
      submitLabSchema.safeParse({
        repoUrl: 'javascript:alert(1)',
        notes: 'Attempted non-http url',
        checkedItems: []
      }).success
    ).toBe(false);
  });

  it('normalizes Indonesian and international WhatsApp phone numbers', () => {
    expect(normalizeWhatsappPhone('0812-3456-7890')).toBe('6281234567890');
    expect(normalizeWhatsappPhone('+62 812 3456 7890')).toBe('6281234567890');
    expect(normalizeWhatsappPhone('')).toBeNull();

    expect(
      updateNotificationPreferencesSchema.safeParse({
        emailEnabled: true,
        whatsappEnabled: true,
        whatsappPhone: '081234567890',
        enrollmentAlerts: true,
        progressNudges: true,
        certificateAlerts: true
      }).success
    ).toBe(true);

    expect(
      updateNotificationPreferencesSchema.safeParse({
        emailEnabled: true,
        whatsappEnabled: true,
        whatsappPhone: '123',
        enrollmentAlerts: true,
        progressNudges: true,
        certificateAlerts: true
      }).success
    ).toBe(false);
  });

  it('requires actionable feedback on NEEDS_REVISION and parses freeOnly catalog filter', () => {
    expect(
      reviewLabSubmissionSchema.safeParse({
        status: 'NEEDS_REVISION',
        reviewerFeedback: ''
      }).success
    ).toBe(false);

    expect(
      reviewLabSubmissionSchema.safeParse({
        status: 'NEEDS_REVISION',
        reviewerFeedback: 'Add HMAC signature test before parsing JSON.'
      }).success
    ).toBe(true);

    expect(
      reviewLabSubmissionSchema.safeParse({
        status: 'PASSED'
      }).success
    ).toBe(true);

    expect(updateCourseLabSchema.safeParse({}).success).toBe(false);
    expect(
      reportCourseReviewSchema.safeParse({ reason: 'Spam promotional links' }).success
    ).toBe(true);

    const parsedQuery = courseCatalogQuerySchema.parse({ freeOnly: 'true', limit: '1' });
    expect(parsedQuery.freeOnly).toBe(true);
    expect(parsedQuery.limit).toBe(1);

    expect(
      trackAnalyticsEventSchema.safeParse({
        eventName: 'page_view',
        metadata: { blob: 'a'.repeat(5000) }
      }).success
    ).toBe(false);

    const tooManyKeys: Record<string, string> = {};
    for (let i = 0; i < 25; i += 1) {
      tooManyKeys[`k${i}`] = 'v';
    }
    expect(
      trackAnalyticsEventSchema.safeParse({
        eventName: 'page_view',
        metadata: tooManyKeys
      }).success
    ).toBe(false);

    expect(labShowcaseQuerySchema.parse({})).toEqual({ limit: 24, offset: 0 });
    expect(labShowcaseQuerySchema.safeParse({ limit: '99' }).success).toBe(false);
    expect(claimCertificateSchema.parse({ courseSlug: 'starter-kit' })).toEqual({
      courseSlug: 'starter-kit',
      isPublic: true
    });
    expect(
      claimCertificateSchema.parse({ courseSlug: 'starter-kit', isPublic: false })
    ).toEqual({
      courseSlug: 'starter-kit',
      isPublic: false
    });

    expect(
      calculatePromoDiscountIdr({
        baseAmountIdr: 200000,
        discountType: 'PERCENT',
        discountValue: 25
      })
    ).toEqual({ discountIdr: 50000, finalAmountIdr: 150000 });

    expect(
      calculatePromoDiscountIdr({
        baseAmountIdr: 50000,
        discountType: 'FIXED_IDR',
        discountValue: 999999
      })
    ).toEqual({ discountIdr: 49000, finalAmountIdr: 1000 });

    expect(
      createPromoCodeSchema.safeParse({
        code: 'launch20',
        discountType: 'PERCENT',
        discountValue: 95
      }).success
    ).toBe(false);

    expect(
      createChapterDiscussionSchema.safeParse({
        body: 'How should we handle Redis timeouts here?'
      }).success
    ).toBe(true);
    expect(updateAccountProfileSchema.safeParse({ name: 'A' }).success).toBe(false);
    expect(updateUserRoleSchema.safeParse({ role: 'CREATOR' }).success).toBe(true);
  });

  it('validates catalog sort modes, showcase filters, chapter notes, discussion edits, and creator activation', () => {
    expect(courseCatalogQuerySchema.parse({}).sort).toBe('newest');
    expect(courseCatalogQuerySchema.parse({ sort: 'popular' }).sort).toBe('popular');
    expect(courseCatalogQuerySchema.parse({ sort: 'rating' }).sort).toBe('rating');
    expect(courseCatalogQuerySchema.safeParse({ sort: 'random' }).success).toBe(false);

    expect(
      labShowcaseQuerySchema.parse({
        category: 'Developer Tools',
        level: 'ADVANCED',
        limit: '12'
      })
    ).toEqual({
      category: 'Developer Tools',
      level: 'ADVANCED',
      limit: 12,
      offset: 0
    });

    expect(upsertChapterNoteSchema.safeParse({}).success).toBe(false);
    expect(
      upsertChapterNoteSchema.safeParse({
        isBookmarked: true,
        contentMd: '## Key Takeaway\nUse HNSW cosine index with tenant filter.'
      }).success
    ).toBe(true);

    expect(updateChapterDiscussionSchema.safeParse({ body: 'ok' }).success).toBe(false);
    expect(
      updateChapterDiscussionSchema.safeParse({
        body: 'Updated benchmark numbers after adding composite index.'
      }).success
    ).toBe(true);

    expect(activateCreatorSchema.safeParse({ acceptedTerms: false }).success).toBe(false);
    expect(activateCreatorSchema.safeParse({ acceptedTerms: true }).success).toBe(true);
  });
});
