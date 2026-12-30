'use client';

import { MIN_PAYOUT_REQUEST_IDR, type PayoutRequestStatus } from '@tool-school/shared';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  Input
} from '@tool-school/ui';
import { Banknote, CheckCircle2, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { apiClientFetch, ClientApiError } from '@/lib/api-client';
import { formatDate, formatIdr } from '@/lib/format';

interface PayoutRequestRow {
  id: string;
  amountIdr: number;
  bankName: string;
  accountNumber: string;
  accountHolder: string;
  status: PayoutRequestStatus;
  adminNote: string | null;
  createdAt: string;
  processedAt: string | null;
}

interface PayoutRequestsResponse {
  summary: {
    totalEarnedIdr: number;
    reservedOrPaidIdr: number;
    availableBalanceIdr: number;
  };
  items: PayoutRequestRow[];
}

export function CreatorPayoutRequestCard() {
  const [data, setData] = useState<PayoutRequestsResponse | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [amountIdr, setAmountIdr] = useState('');
  const [bankName, setBankName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [accountHolder, setAccountHolder] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadPayoutRequests = useCallback(async () => {
    setLoadError(null);
    try {
      const res = await apiClientFetch<PayoutRequestsResponse>(
        '/api/studio/payout-requests'
      );
      setData(res);
    } catch (err) {
      setLoadError(
        err instanceof ClientApiError
          ? err.message
          : 'Unable to load creator payout balance right now.'
      );
    }
  }, []);

  useEffect(() => {
    void loadPayoutRequests();
  }, [loadPayoutRequests]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setMessage(null);
    setError(null);
    try {
      await apiClientFetch('/api/studio/payout-requests', {
        method: 'POST',
        body: JSON.stringify({
          amountIdr: Number.parseInt(amountIdr, 10),
          bankName: bankName.trim(),
          accountNumber: accountNumber.trim(),
          accountHolder: accountHolder.trim()
        })
      });
      setAmountIdr('');
      setMessage('Payout withdrawal request submitted for admin review.');
      await loadPayoutRequests();
    } catch (err) {
      setError(
        err instanceof ClientApiError
          ? err.message
          : 'Unable to submit payout request.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  const available = data?.summary.availableBalanceIdr ?? 0;

  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-base">
              <Banknote className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              Request Payout Withdrawal
            </CardTitle>
            <CardDescription className="mt-1">
              Withdraw available net creator earnings (minimum {formatIdr(MIN_PAYOUT_REQUEST_IDR)}).
            </CardDescription>
          </div>
          <Badge variant="success">Available: {formatIdr(available)}</Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {loadError && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
            <span>{loadError}</span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void loadPayoutRequests()}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </Button>
          </div>
        )}
        <form onSubmit={(e) => void handleSubmit(e)} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <Input
            type="number"
            aria-label="Withdrawal amount in IDR"
            min={MIN_PAYOUT_REQUEST_IDR}
            max={Math.max(MIN_PAYOUT_REQUEST_IDR, available)}
            required
            placeholder="Amount (IDR)"
            value={amountIdr}
            onChange={(e) => setAmountIdr(e.target.value)}
          />
          <Input
            required
            aria-label="Bank or E-Wallet name"
            placeholder="Bank / E-Wallet (e.g. BCA)"
            value={bankName}
            onChange={(e) => setBankName(e.target.value)}
          />
          <Input
            required
            aria-label="Bank or E-Wallet account number"
            placeholder="Account Number"
            value={accountNumber}
            onChange={(e) => setAccountNumber(e.target.value)}
          />
          <Input
            required
            aria-label="Account holder full name"
            placeholder="Account Holder Name"
            value={accountHolder}
            onChange={(e) => setAccountHolder(e.target.value)}
          />
          <Button
            type="submit"
            disabled={submitting || available < MIN_PAYOUT_REQUEST_IDR}
          >
            {submitting ? 'Submitting...' : 'Request Payout'}
          </Button>
        </form>

        {message && (
          <p className="flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5" />
            {message}
          </p>
        )}
        {error && (
          <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
            {error}
          </p>
        )}

        {data && data.items.length > 0 && (
          <div className="divide-y divide-zinc-100 rounded-xl border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
            {data.items.map((req) => (
              <div
                key={req.id}
                className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs"
              >
                <div>
                  <span className="font-mono font-semibold text-zinc-900 dark:text-zinc-100">
                    {formatIdr(req.amountIdr)}
                  </span>{' '}
                  <span className="text-zinc-500">
                    · {req.bankName} ({req.accountHolder})
                  </span>
                  {req.adminNote && (
                    <p className="text-[11px] text-zinc-500">Note: {req.adminNote}</p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <Badge
                    variant={
                      req.status === 'PAID'
                        ? 'success'
                        : req.status === 'REJECTED'
                          ? 'danger'
                          : 'warning'
                    }
                  >
                    {req.status}
                  </Badge>
                  <span className="font-mono text-[11px] text-zinc-400">
                    {formatDate(req.createdAt)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
