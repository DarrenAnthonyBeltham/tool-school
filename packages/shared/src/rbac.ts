import { z } from 'zod';
import { planTierSchema, userRoleSchema, type UserRole } from './enums';

export const sessionUserSchema = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  name: z.string().min(1),
  avatarUrl: z.string().nullable().optional(),
  role: userRoleSchema,
  planTier: planTierSchema
});

export type SessionUser = z.infer<typeof sessionUserSchema>;

export function hasRequiredRole(
  user: SessionUser | null,
  allowedRoles: readonly UserRole[]
): boolean {
  if (!user) {
    return false;
  }
  return allowedRoles.includes(user.role);
}

export function canAccessStudio(user: SessionUser | null): boolean {
  return hasRequiredRole(user, ['CREATOR', 'ADMIN']);
}

export function canAccessAdmin(user: SessionUser | null): boolean {
  return hasRequiredRole(user, ['ADMIN']);
}

export function canManageCourse(
  user: SessionUser | null,
  courseCreatorId: string
): boolean {
  if (!user) {
    return false;
  }
  if (user.role === 'ADMIN') {
    return true;
  }
  return user.role === 'CREATOR' && user.id === courseCreatorId;
}

export interface ChapterAccessContext {
  user: SessionUser | null;
  courseCreatorId: string;
  isFreePreview: boolean;
  hasActiveEnrollment: boolean;
}

export function canReadChapter(context: ChapterAccessContext): boolean {
  if (context.isFreePreview) {
    return true;
  }
  if (!context.user) {
    return false;
  }
  if (context.user.role === 'ADMIN') {
    return true;
  }
  if (context.user.id === context.courseCreatorId) {
    return true;
  }
  return context.hasActiveEnrollment;
}