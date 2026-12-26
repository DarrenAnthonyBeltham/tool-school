'use client';

import type { PayoutRequestStatus } from '@tool-school/shared';
import { Badge, Button, Card, CardContent, CardHeader, CardTitle } from '@tool-school/ui';
import { Banknote, ShieldCheck } from 'lucide-react';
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

export function AdminOpsExtraPanels() {
  const [payouts, setPayouts] = useState<AdminPayoutRequestRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogRow[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    try {
      const [payoutRes, auditRes] = await Promise.all([
        apiClientFetch<{ items: AdminPayoutRequestRow[] }>('/api/admin/payout-requests'),
        apiClientFetch<{ items: AuditLogRow[] }>('/api/admin/audit-logs?limit=25')
      ]);
      setPayouts(payoutRes.items ?? []);
      setAuditLogs(auditRes.items ?? []);
    } catch {
      void 0;
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function processPayout(id: string, status: 'APPROVED' | 'PAID' | 'REJECTED') {
    setBusyId(id);
    setError(null);
    try {
      await apiClientFetch(`/api/admin/payout-requests/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status })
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
          {payouts.length === 0 ? (
            <p className="text-xs text-zinc-500">No creator payout requests submitted yet.</p>
          ) : (
            <div className="divide-y divide-zinc-100 rounded-xl border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
              {payouts.map((req) => (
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
                    {req.status === 'PENDING' && (
                      <>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busyId === req.id}
                          onClick={() => void processPayout(req.id, 'PAID')}
                        >
                          Mark Paid
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busyId === req.id}
                          onClick={() => void processPayout(req.id, 'REJECTED')}
                        >
                          Reject
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
            Immutable Admin Audit Trail ({auditLogs.length})
          </CardTitle>
        </CardHeader>
        <CardContent>
          {auditLogs.length === 0 ? (
            <p className="text-xs text-zinc-500">No admin actions recorded yet.</p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-800">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-200 bg-zinc-50 text-[11px] uppercase tracking-wider text-zinc-500 dark:border-zinc-800 dark:bg-zinc-900">
                  <tr>
                    <th className="px-3 py-2 font-medium">Action</th>
                    <th className="px-3 py-2 font-medium">Actor</th>
                    <th className="px-3 py-2 font-medium">Target</th>
                    <th className="px-3 py-2 font-medium">IP</th>
                    <th className="px-3 py-2 text-right font-medium">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
                  {auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td className="px-3 py-2 font-mono font-semibold text-indigo-700 dark:text-indigo-300">
                        {log.action}
                      </td>
                      <td className="px-3 py-2 text-zinc-700 dark:text-zinc-300">
                        {log.actorEmail ?? log.actorName ?? 'System / Secret'}
                      </td>
                      <td className="px-3 py-2 font-mono text-[11px] text-zinc-500">
                        {log.targetType}
                        {log.targetId ? `:${log.targetId.slice(0, 8)}` : ''}
                      </td>
                      <td className="px-3 py-2 font-mono text-[11px] text-zinc-500">
                        {log.ipAddress ?? '—'}
                      </td>
                      <td className="px-3 py-2 text-right font-mono text-[11px] text-zinc-500">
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
