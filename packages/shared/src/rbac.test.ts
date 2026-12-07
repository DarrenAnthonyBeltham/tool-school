import { describe, expect, it } from 'vitest';
import {
  canAccessAdmin,
  canAccessStudio,
  canManageCourse,
  canReadChapter,
  type SessionUser
} from './rbac';
import { createCourseSchema } from './schemas/course';

const creatorUser: SessionUser = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'creator@toolschool.dev',
  name: 'Bima Pratama',
  avatarUrl: null,
  role: 'CREATOR',
  planTier: 'PRO'
};

const otherCreatorUser: SessionUser = {
  id: '22222222-2222-4222-8222-222222222222',
  email: 'other@toolschool.dev',
  name: 'Other Creator',
  avatarUrl: null,
  role: 'CREATOR',
  planTier: 'FREE'
};

const studentUser: SessionUser = {
  id: '33333333-3333-4333-8333-333333333333',
  email: 'student@toolschool.dev',
  name: 'Raka Wijaya',
  avatarUrl: null,
  role: 'STUDENT',
  planTier: 'FREE'
};

const adminUser: SessionUser = {
  id: '44444444-4444-4444-8444-444444444444',
  email: 'admin@toolschool.dev',
  name: 'Nadia Kusuma',
  avatarUrl: null,
  role: 'ADMIN',
  planTier: 'PRO'
};

describe('RBAC permissions', () => {
  it('restricts studio access to creators and admins', () => {
    expect(canAccessStudio(null)).toBe(false);
    expect(canAccessStudio(studentUser)).toBe(false);
    expect(canAccessStudio(creatorUser)).toBe(true);
    expect(canAccessStudio(adminUser)).toBe(true);
  });

  it('restricts admin access strictly to admins', () => {
    expect(canAccessAdmin(null)).toBe(false);
    expect(canAccessAdmin(studentUser)).toBe(false);
    expect(canAccessAdmin(creatorUser)).toBe(false);
    expect(canAccessAdmin(adminUser)).toBe(true);
  });

  it('enforces strict course creator ownership unless admin', () => {
    expect(canManageCourse(creatorUser, creatorUser.id)).toBe(true);
    expect(canManageCourse(otherCreatorUser, creatorUser.id)).toBe(false);
    expect(canManageCourse(studentUser, creatorUser.id)).toBe(false);
    expect(canManageCourse(adminUser, creatorUser.id)).toBe(true);
  });

  it('enforces chapter access across guest preview, enrollment, owner, and admin', () => {
    expect(
      canReadChapter({
        user: null,
        courseCreatorId: creatorUser.id,
        isFreePreview: true,
        hasActiveEnrollment: false
      })
    ).toBe(true);

    expect(
      canReadChapter({
        user: null,
        courseCreatorId: creatorUser.id,
        isFreePreview: false,
        hasActiveEnrollment: false
      })
    ).toBe(false);

    expect(
      canReadChapter({
        user: studentUser,
        courseCreatorId: creatorUser.id,
        isFreePreview: false,
        hasActiveEnrollment: false
      })
    ).toBe(false);

    expect(
      canReadChapter({
        user: studentUser,
        courseCreatorId: creatorUser.id,
        isFreePreview: false,
        hasActiveEnrollment: true
      })
    ).toBe(true);

    expect(
      canReadChapter({
        user: creatorUser,
        courseCreatorId: creatorUser.id,
        isFreePreview: false,
        hasActiveEnrollment: false
      })
    ).toBe(true);
  });
});

describe('Course schema validation', () => {
  it('rejects invalid slugs and negative prices', () => {
    const result = createCourseSchema.safeParse({
      title: 'Valid Course Title',
      slug: 'Invalid Slug!',
      summary: 'A thorough guide covering backend systems architecture.',
      category: 'Modern Software Engineering',
      level: 'INTERMEDIATE',
      priceIdr: -5000
    });

    expect(result.success).toBe(false);
  });
});