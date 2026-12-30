import { accounts, sessions, users, verifications } from '@tool-school/db';
import { drizzleAdapter } from '@better-auth/drizzle-adapter';
import { betterAuth } from 'better-auth';
import { env, resolveAllowedCorsOrigins } from '../env';
import { db } from './db';
import { sendTransactionalAuthEmail } from './notifications';

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export const isGoogleOAuthEnabled =
  Boolean(env.GOOGLE_CLIENT_ID) &&
  Boolean(env.GOOGLE_CLIENT_SECRET) &&
  env.GOOGLE_CLIENT_ID !== 'replace-with-google-oauth-client-id';

export const auth = betterAuth({
  secret: env.BETTER_AUTH_SECRET,
  baseURL: env.BETTER_AUTH_URL,
  trustedOrigins: resolveAllowedCorsOrigins(env),
  database: drizzleAdapter(db, {
    provider: 'pg',
    schema: {
      user: users,
      session: sessions,
      account: accounts,
      verification: verifications
    }
  }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
    resetPasswordTokenExpiresIn: 3600,
    sendResetPassword: async ({ user, token }) => {
      const appUrl = env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, '');
      const resetLink = `${appUrl}/reset-password?token=${encodeURIComponent(token)}`;
      const safeName = user.name || 'Learner';
      const escapedNameHtml = escapeHtml(safeName);
      await sendTransactionalAuthEmail({
        to: user.email,
        subject: 'Reset your Tool School password',
        textBody: `Hi ${safeName},\n\nUse this link to reset your Tool School password (expires in 1 hour):\n${resetLink}\n\nIf you did not request this, you can safely ignore this email.`,
        htmlBody: `<div style="font-family:sans-serif;max-width:520px;margin:0 auto;padding:24px;color:#18181b;"><h2 style="margin:0 0 12px;">Reset your password</h2><p>Hi ${escapedNameHtml},</p><p>Click the button below to choose a new Tool School password. This link expires in 1 hour.</p><p style="margin:24px 0;"><a href="${resetLink}" style="display:inline-block;padding:10px 18px;background:#4f46e5;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;">Reset Password</a></p><p style="font-size:12px;color:#71717a;">If you didn't request this, you can safely ignore this email.</p></div>`
      });
    }
  },
  socialProviders: isGoogleOAuthEnabled
    ? {
        google: {
          clientId: env.GOOGLE_CLIENT_ID ?? '',
          clientSecret: env.GOOGLE_CLIENT_SECRET ?? ''
        }
      }
    : undefined,
  user: {
    fields: {
      image: 'avatarUrl'
    },
    additionalFields: {
      role: {
        type: 'string',
        required: false,
        defaultValue: 'STUDENT',
        input: false
      },
      planTier: {
        type: 'string',
        required: false,
        defaultValue: 'FREE',
        input: false
      }
    }
  },
  advanced: {
    database: {
      generateId: 'uuid'
    },
    useSecureCookies: env.NODE_ENV === 'production',
    defaultCookieAttributes: {
      httpOnly: true,
      sameSite: 'lax',
      secure: env.NODE_ENV === 'production',
      path: '/'
    }
  }
});