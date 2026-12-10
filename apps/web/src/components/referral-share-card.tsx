'use client';

import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from '@tool-school/ui';
import { Check, Copy, Share2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiClientFetch } from '@/lib/api-client';

interface ReferralResponse {
  referralCode: string;
  referredCount: number;
  shareUrl: string;
}

export function ReferralShareCard() {
  const [data, setData] = useState<ReferralResponse | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    void apiClientFetch<ReferralResponse>('/api/billing/referral')
      .then((res) => setData(res))
      .catch(() => undefined);
  }, []);

  if (!data) {
    return null;
  }

  async function handleCopy() {
    if (!data) {
      return;
    }
    try {
      await navigator.clipboard.writeText(data.shareUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      void 0;
    }
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Share2 className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            Invite Peers to the Free Starter Lab
          </CardTitle>
          <Badge variant="accent">{data.referredCount} referred</Badge>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0 space-y-1">
          <p className="text-xs text-zinc-600 dark:text-zinc-400">
            Share your personal link to the free Production API Starter Lab so teammates can ship a creator-verified build at Rp 0.
          </p>
          <p className="truncate font-mono text-xs text-indigo-600 dark:text-indigo-400">
            {data.shareUrl}
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={() => void handleCopy()} className="shrink-0">
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? 'Copied Link' : 'Copy Referral Link'}
        </Button>
      </CardContent>
    </Card>
  );
}
