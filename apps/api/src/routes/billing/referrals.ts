import { randomBytes } from 'node:crypto';
import { promoCodes, referralRewards, users } from '@tool-school/db';
import { claimReferralSchema } from '@tool-school/shared';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';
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

  const [referredRows, rewardRows] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(users)
      .where(eq(users.referredByUserId, user.id)),
    db
      .select({
        id: referralRewards.id,
        promoCode: referralRewards.promoCode,
        discountPercent: referralRewards.discountPercent,
        createdAt: referralRewards.createdAt,
        usedCount: promoCodes.usedCount,
        maxUses: promoCodes.maxUses,
        expiresAt: promoCodes.expiresAt
      })
      .from(referralRewards)
      .leftJoin(promoCodes, eq(referralRewards.promoCode, promoCodes.code))
      .where(eq(referralRewards.referrerUserId, user.id))
      .orderBy(desc(referralRewards.createdAt))
      .limit(20)
  ]);

  const appUrl = env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, '');
  return c.json({
    referralCode: code,
    referredCount: referredRows[0]?.count ?? 0,
    shareUrl: `${appUrl}/courses/production-api-starter-kit-free-bootcamp?ref=${code}`,
    rewards: rewardRows.map((row) => ({
      id: row.id,
      promoCode: row.promoCode,
      discountPercent: row.discountPercent,
      createdAt: row.createdAt,
      expiresAt: row.expiresAt,
      isRedeemed: row.maxUses !== null && (row.usedCount ?? 0) >= row.maxUses
    }))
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
