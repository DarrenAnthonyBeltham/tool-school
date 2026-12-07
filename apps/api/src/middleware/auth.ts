import {
  AppError,
  hasRequiredRole,
  sessionUserSchema,
  type SessionUser,
  type UserRole
} from '@tool-school/shared';
import type { Context, MiddlewareHandler } from 'hono';
import { auth } from '../lib/auth';
import type { AppBindings } from '../types';

export const sessionMiddleware: MiddlewareHandler<AppBindings> = async (c, next) => {
  const sessionResult = await auth.api.getSession({
    headers: c.req.raw.headers
  });

  if (!sessionResult) {
    c.set('user', null);
    c.set('sessionId', null);
    await next();
    return;
  }

  const parsedUser = sessionUserSchema.safeParse({
    id: sessionResult.user.id,
    email: sessionResult.user.email,
    name: sessionResult.user.name,
    avatarUrl: sessionResult.user.image ?? null,
    role: sessionResult.user.role,
    planTier: sessionResult.user.planTier
  });

  if (!parsedUser.success) {
    c.get('logger').warn(
      { issues: parsedUser.error.flatten().fieldErrors },
      'invalid_session_user_payload'
    );
    c.set('user', null);
    c.set('sessionId', null);
    await next();
    return;
  }

  c.set('user', parsedUser.data);
  c.set('sessionId', sessionResult.session.id);
  await next();
};

export const requireAuth: MiddlewareHandler<AppBindings> = async (c, next) => {
  if (!c.get('user')) {
    throw new AppError('UNAUTHORIZED', 401, 'Authentication is required to access this resource');
  }
  await next();
};

export function requireRole(allowedRoles: readonly UserRole[]): MiddlewareHandler<AppBindings> {
  return async (c, next) => {
    const user = c.get('user');
    if (!user) {
      throw new AppError('UNAUTHORIZED', 401, 'Authentication is required to access this resource');
    }
    if (!hasRequiredRole(user, allowedRoles)) {
      throw new AppError(
        'FORBIDDEN',
        403,
        'You do not have permission to perform this action'
      );
    }
    await next();
  };
}

export function getAuthenticatedUser(c: Context<AppBindings>): SessionUser {
  const user = c.get('user');
  if (!user) {
    throw new AppError('UNAUTHORIZED', 401, 'Authentication is required');
  }
  return user;
}