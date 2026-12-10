import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Terms of Service',
  description:
    'Terms governing Tool School course access, hands-on lab verification, certificates, AI plans, and creator publishing.'
};

export default function TermsOfServicePage() {
  return (
    <div className="mx-auto max-w-3xl space-y-8 px-4 py-12 sm:px-6">
      <div className="space-y-2 border-b border-zinc-200 pb-6 dark:border-zinc-800">
        <p className="font-mono text-xs uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
          Legal
        </p>
        <h1 className="text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
          Terms of Service
        </h1>
        <p className="text-xs text-zinc-500">Last updated: December 10, 2026</p>
      </div>

      <section className="space-y-3 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
        <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
          1. Course Access &amp; Licensing
        </h2>
        <p>
          Purchasing or enrolling in a Tool School playbook grants you a personal,
          non-transferable, lifetime license to read its chapters, download attached PDFs,
          submit hands-on labs, and use course-scoped AI tutoring under your active AI plan.
          Redistribution or commercial resale of course materials is prohibited.
        </p>
      </section>

      <section className="space-y-3 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
        <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
          2. Lab Verification &amp; Completion Certificates
        </h2>
        <p>
          Completion certificates are issued only after you finish all published chapters and
          pass human creator (or Tool School Admin Moderation) review on every required
          hands-on lab in the course. Submitting plagiarized repositories or falsified
          deliverables may result in lab rejection or certificate revocation. If a creator does
          not review your submission within 48 hours, you may escalate it to Tool School Admin
          Moderation directly from the lab workspace.
        </p>
      </section>

      <section className="space-y-3 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
        <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
          3. Tool School AI Subscriptions
        </h2>
        <p>
          Paid AI plans (Pro and Max) expand monthly AI Tutor message quotas, deep RAG context
          retrieval, study modes, and priority model routing for the purchased Monthly (30-day)
          or Annual (365-day) billing period. At the end of a billing cycle without renewal,
          your account automatically transitions back to the Free AI tier while preserving full
          access to all owned courses and earned certificates.
        </p>
      </section>

      <section className="space-y-3 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
        <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
          4. Payments, Refunds &amp; Chargebacks
        </h2>
        <p>
          All transactions are denominated in Indonesian Rupiah (IDR) and settled through
          Midtrans or Stripe. Refund requests and chargeback handling are governed by our{' '}
          <Link href="/refund" className="text-indigo-600 underline dark:text-indigo-400">
            Refund Policy
          </Link>
          . Settled refunds or chargebacks automatically revoke access to the refunded course
          or subscription tier.
        </p>
      </section>

      <section className="space-y-3 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
        <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
          5. Creator Obligations
        </h2>
        <p>
          Creators publishing courses through Tool School Studio warrant that their curriculum
          is original and agree to review learner lab submissions within the 48-hour SLA.
          Creator payouts are recorded transparently in the Studio payout ledger after the
          applicable platform fee.
        </p>
      </section>
    </div>
  );
}
