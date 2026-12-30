'use client';

import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from '@tool-school/ui';
import { Check, Copy, Gift, Share2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiClientFetch } from '@/lib/api-client';

interface ReferralRewardItem {
  id: string;
  promoCode: string;
  discountPercent: number;
  createdAt: string;
  expiresAt: string | null;
  isRedeemed: boolean;
  isRevoked?: boolean;
}

interface ReferralResponse {
  referralCode: string;
  referredCount: number;
  shareUrl: string;
  rewards?: ReferralRewardItem[];
}

export function ReferralShareCard() {
  const [data, setData] = useState<ReferralResponse | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    void apiClientFetch<ReferralResponse>('/api/billing/referral')
      .then((res) => setData(res))
      .catch(() => undefined);
  }, []);

  if (!data) {
    return null;
  }

  async function handleCopy(key: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((current) => (current === key ? null : current)), 2000);
    } catch {
      void 0;
    }
  }

  const rewards = data.rewards ?? [];

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Share2 className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            Invite Peers &amp; Earn 15% Off Rewards
          </CardTitle>
          <Badge variant="accent">{data.referredCount} referred</Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 space-y-1">
            <p className="text-xs text-zinc-600 dark:text-zinc-400">
              Share your link to the free Starter Lab. When a referred peer completes their first paid purchase, you automatically receive a single-use 15% promo code.
            </p>
            <p className="truncate font-mono text-xs text-indigo-600 dark:text-indigo-400">
              {data.shareUrl}
            </p>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void handleCopy('share', data.shareUrl)}
            className="shrink-0"
          >
            {copiedKey === 'share' ? (
              <Check className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            {copiedKey === 'share' ? 'Copied Link' : 'Copy Referral Link'}
          </Button>
        </div>

        {rewards.length > 0 && (
          <div className="space-y-2 border-t border-zinc-100 pt-3 dark:border-zinc-800">
            <p className="flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              <Gift className="h-3.5 w-3.5" />
              Earned Referral Promo Codes ({rewards.length})
            </p>
            <div className="flex flex-wrap gap-2">
              {rewards.map((reward) => {
                const isInactive = reward.isRedeemed || Boolean(reward.isRevoked);
                return (
                  <button
                    key={reward.id}
                    type="button"
                    disabled={isInactive}
                    onClick={() => void handleCopy(reward.id, reward.promoCode)}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 font-mono text-xs transition-colors ${
                      isInactive
                        ? 'cursor-not-allowed border-zinc-200 bg-zinc-50 text-zinc-400 line-through dark:border-zinc-800 dark:bg-zinc-900'
                        : 'cursor-pointer border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300'
                    }`}
                  >
                    <span>{reward.promoCode}</span>
                    <span className="text-[10px]">
                      {reward.isRevoked
                        ? '(Revoked)'
                        : reward.isRedeemed
                          ? '(Redeemed)'
                          : `(${reward.discountPercent}% off)`}
                    </span>
                    {!isInactive &&
                      (copiedKey === reward.id ? (
                        <Check className="h-3 w-3" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      ))}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
