'use client';

import type { PayoutRequestStatus } from '@tool-school/shared';
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  Input
} from '@tool-school/ui';
import { Banknote, RefreshCw, ShieldCheck } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { apiClientFetch, ClientApiError } from '@/lib/api-client';
import { formatDate, formatIdr } from '@/lib/format';

interface AdminPayoutRequestRow {
  id: string;
  creatorName: string;
  creatorEmail: string;
  amountIdr: number;
  bankName: string;
  accountNumber: string;
  accountHolder: string;
  status: PayoutRequestStatus;
  adminNote: string | null;
  createdAt: string;
}

interface AuditLogRow {
  id: string;
  action: string;
  targetType: string;
  targetId: string | null;
  ipAddress: string | null;
  actorName: string | null;
  actorEmail: string | null;
  createdAt: string;
}

export function AdminOpsExtraPanels({ refreshTick = 0 }: { refreshTick?: number }) {
  const [payouts, setPayouts] = useState<AdminPayoutRequestRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [payoutRes, auditRes] = await Promise.all([
        apiClientFetch<{ items: AdminPayoutRequestRow[] }>('/api/admin/payout-requests'),
        apiClientFetch<{ items: AuditLogRow[] }>('/api/admin/audit-logs?limit=25')
      ]);
      setPayouts(payoutRes.items ?? []);
      setAuditLogs(auditRes.items ?? []);
    } catch (err) {
      setLoadError(
        err instanceof ClientApiError
          ? err.message
          : 'Unable to load payout requests and audit trail.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData, refreshTick]);

  async function processPayout(
    req: AdminPayoutRequestRow,
    status: 'APPROVED' | 'PAID' | 'REJECTED'
  ) {
    if (status === 'PAID' || status === 'REJECTED') {
      const confirmed = window.confirm(
        `Mark payout request of ${formatIdr(req.amountIdr)} for ${req.creatorName} as ${status}? This terminal action cannot be undone.`
      );
      if (!confirmed) {
        return;
      }
    }

    setBusyId(req.id);
    setError(null);
    try {
      const adminNote = noteDrafts[req.id]?.trim();
      await apiClientFetch(`/api/admin/payout-requests/${req.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          status,
          ...(adminNote ? { adminNote } : {})
        })
      });
      setNoteDrafts((prev) => {
        const next = { ...prev };
        delete next[req.id];
        return next;
      });
      await loadData();
    } catch (err) {
      setError(
        err instanceof ClientApiError ? err.message : 'Unable to update payout status.'
      );
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6 pt-4">
      {loadError && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
          <span>{loadError}</span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => void loadData()}
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </Button>
        </div>
      )}

      {error && (
        <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300">
          {error}
        </p>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Banknote className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            Creator Payout Requests ({payouts.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {loading && payouts.length === 0 ? (
            <p className="text-xs text-zinc-500">Loading creator payout requests...</p>
          ) : payouts.length === 0 ? (
            <p className="text-xs text-zinc-500">No creator payout requests submitted yet.</p>
          ) : (
            <div className="divide-y divide-zinc-100 rounded-xl border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
              {payouts.map((req) => {
                const isActionable = req.status === 'PENDING' || req.status === 'APPROVED';
                return (
                  <div
                    key={req.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                  >
                    <div className="space-y-0.5">
                      <p className="font-semibold text-zinc-900 dark:text-zinc-100">
                        {req.creatorName}{' '}
                        <span className="font-mono text-emerald-700 dark:text-emerald-400">
                          {formatIdr(req.amountIdr)}
                        </span>
                      </p>
                      <p className="font-mono text-[11px] text-zinc-500">
                        {req.bankName} · {req.accountNumber} ({req.accountHolder}) ·{' '}
                        {formatDate(req.createdAt)}
                      </p>
                      {req.adminNote && (
                        <p className="text-[11px] text-zinc-500">Note: {req.adminNote}</p>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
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
                      {isActionable && (
                        <>
                          <Input
                            aria-label={`Admin note for ${req.creatorName} payout`}
                            placeholder="Optional transfer ref / note"
                            value={noteDrafts[req.id] ?? ''}
                            onChange={(e) =>
                              setNoteDrafts((prev) => ({
                                ...prev,
                                [req.id]: e.target.value
                              }))
                            }
                            className="h-8 w-full text-xs sm:w-44"
                          />
                          {req.status === 'PENDING' && (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busyId === req.id}
                              onClick={() => void processPayout(req, 'APPROVED')}
                            >
                              Approve
                            </Button>
                          )}
                          <Button
                            size="sm"
                            variant="primary"
                            disabled={busyId === req.id}
                            onClick={() => void processPayout(req, 'PAID')}
                          >
                            Mark Paid
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            disabled={busyId === req.id}
                            onClick={() => void processPayout(req, 'REJECTED')}
                          >
                            Reject
                          </Button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="h-4 w-4 text-[#1d4ed8] dark:text-[#60a5fa]" strokeWidth={1.5} />
            Immutable admin audit trail ({auditLogs.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {loading && auditLogs.length === 0 ? (
            <p className="text-xs text-[#6f6a63] dark:text-[#848078]">Loading audit logs...</p>
          ) : auditLogs.length === 0 ? (
            <p className="text-xs text-[#6f6a63] dark:text-[#848078]">No admin actions recorded yet.</p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-black/10 dark:border-white/10">
              <table className="w-full text-left text-xs tabular-nums">
                <thead className="border-b border-black/10 bg-[#f2efe9] text-xs font-medium text-[#6f6a63] dark:border-white/10 dark:bg-[#101113] dark:text-[#848078]">
                  <tr>
                    <th className="whitespace-nowrap px-3 py-2.5 font-medium">Action</th>
                    <th className="whitespace-nowrap px-3 py-2.5 font-medium">Actor</th>
                    <th className="whitespace-nowrap px-3 py-2.5 font-medium">Target</th>
                    <th className="whitespace-nowrap px-3 py-2.5 font-medium">IP</th>
                    <th className="whitespace-nowrap px-3 py-2.5 text-right font-medium">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-black/10 dark:divide-white/10">
                  {auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="whitespace-nowrap px-3 py-2.5 font-mono font-medium text-[#1d4ed8] dark:text-[#60a5fa]">
                        {log.action}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-[#1a1917] dark:text-[#eceae4]">
                        {log.actorEmail ?? log.actorName ?? 'System / Secret'}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 font-mono text-xs text-[#6f6a63] dark:text-[#848078]">
                        {log.targetType}
                        {log.targetId ? `:${log.targetId.slice(0, 8)}` : ''}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 font-mono text-xs text-[#6f6a63] dark:text-[#848078]">
                        {log.ipAddress ?? '—'}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-right font-mono text-xs text-[#6f6a63] dark:text-[#848078]">
                        {formatDate(log.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
