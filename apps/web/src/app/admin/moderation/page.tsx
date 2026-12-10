import { redirect } from 'next/navigation';
import { AdminModerationClient } from '@/components/admin-moderation-client';
import { getServerSession } from '@/lib/api-server';

export const dynamic = 'force-dynamic';

export default async function AdminModerationPage() {
  const user = await getServerSession();
  if (!user) {
    redirect('/login?next=/admin/moderation');
  }
  if (user.role !== 'ADMIN') {
    redirect('/learn');
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-10 sm:px-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
          Admin Moderation &amp; Funnel Ops
        </h1>
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
          Review 48-hour SLA lab escalations, learner appeals, flagged course reviews, and first-party funnel metrics.
        </p>
      </div>
      <AdminModerationClient />
    </div>
  );
}
