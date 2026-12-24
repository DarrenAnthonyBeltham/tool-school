import { randomBytes } from 'node:crypto';
import { users } from '@tool-school/db';
import { claimReferralSchema } from '@tool-school/shared';
import { and, eq, isNull, sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { env } from '../../env';
import { db } from '../../lib/db';
import { parseJsonBody } from '../../lib/validation';
import { getAuthenticatedUser, requireAuth } from '../../middleware/auth';
import type { AppBindings } from '../../types';

export const billingReferralRoutes = new Hono<AppBindings>();

billingReferralRoutes.get('/referral', requireAuth, async (c) => {
  const user = getAuthenticatedUser(c);

  const userRows = await db
    .select({ referralCode: users.referralCode })
    .from(users)
    .where(eq(users.id, user.id))
    .limit(1);

  let code = userRows[0]?.referralCode ?? null;
  if (!code) {
    code = `TS-${randomBytes(4).toString('hex').toUpperCase()}`;
    await db
      .update(users)
      .set({ referralCode: code, updatedAt: new Date() })
      .where(eq(users.id, user.id));
  }

  const referredRows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(users)
    .where(eq(users.referredByUserId, user.id));

  const appUrl = env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, '');
  return c.json({
    referralCode: code,
    referredCount: referredRows[0]?.count ?? 0,
    shareUrl: `${appUrl}/courses/production-api-starter-kit-free-bootcamp?ref=${code}`
  });
});

billingReferralRoutes.post('/referral/claim', requireAuth, async (c) => {
  const user = getAuthenticatedUser(c);
  const body = await parseJsonBody(c, claimReferralSchema);
  const normalizedCode = body.referralCode.trim().toUpperCase();

  const [selfRows, referrerRows] = await Promise.all([
    db
      .select({ referredByUserId: users.referredByUserId })
      .from(users)
      .where(eq(users.id, user.id))
      .limit(1),
    db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.referralCode, normalizedCode))
      .limit(1)
  ]);

  if (selfRows[0]?.referredByUserId) {
    return c.json({ attributed: false, reason: 'already_attributed' });
  }

  const referrer = referrerRows[0];
  if (!referrer || referrer.id === user.id) {
    return c.json({ attributed: false, reason: 'invalid_code' });
  }

  const updated = await db
    .update(users)
    .set({ referredByUserId: referrer.id, updatedAt: new Date() })
    .where(and(eq(users.id, user.id), isNull(users.referredByUserId)))
    .returning({ id: users.id });

  if (!updated[0]) {
    return c.json({ attributed: false, reason: 'already_attributed' });
  }

  return c.json({ attributed: true, referralCode: normalizedCode });
});
