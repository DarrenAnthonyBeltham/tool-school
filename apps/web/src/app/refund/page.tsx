import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Refund Policy',
  description:
    'Tool School 7-day refund policy, eligibility criteria, Midtrans/Stripe settlement timelines, and chargeback handling.'
};

export default function RefundPolicyPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-8 px-4 py-12 sm:px-6">
      <div className="space-y-2 border-b border-zinc-200 pb-6 dark:border-zinc-800">
        <p className="font-mono text-xs uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
          Billing &amp; Consumer Protection
        </p>
        <h1 className="text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
          Refund Policy
        </h1>
        <p className="text-xs text-zinc-500">Last updated: December 10, 2026</p>
      </div>

      <section className="space-y-3 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
        <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
          1. 7-Day Course Refund Guarantee
        </h2>
        <p>
          Paid technical playbooks are eligible for a full refund within{' '}
          <strong>7 calendar days</strong> of purchase provided that you have completed fewer
          than 30% of the chapters and have not yet been issued a completion certificate for
          the course.
        </p>
      </section>

      <section className="space-y-3 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
        <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
          2. AI Plan Subscriptions
        </h2>
        <p>
          Monthly and Annual AI Pro / Max subscriptions are eligible for a full refund within
          7 calendar days of purchase if fewer than 25 AI Tutor messages have been consumed
          during the billing cycle. Duplicate or accidental charges are always refunded in full.
        </p>
      </section>

      <section className="space-y-3 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
        <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
          3. How to Request a Refund
        </h2>
        <p>
          Send your Order ID (found in your email receipt or Billing Portal) to{' '}
          <a
            href="mailto:billing@toolschool.dev"
            className="text-indigo-600 underline dark:text-indigo-400"
          >
            billing@toolschool.dev
          </a>{' '}
          or reach out through our{' '}
          <Link href="/contact" className="text-indigo-600 underline dark:text-indigo-400">
            Contact page
          </Link>
          . Approved refunds are processed back to your original Midtrans (VA, QRIS, e-wallet,
          card) or Stripe payment method within 3–7 business days depending on your issuing bank.
        </p>
      </section>

      <section className="space-y-3 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
        <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
          4. Automatic Access Revocation
        </h2>
        <p>
          Once a refund or payment chargeback is confirmed by our payment processor, the
          corresponding course enrollment is automatically revoked (or the AI subscription tier
          reverts to Free) and the order status updates to <code className="font-mono text-xs">REFUNDED</code>.
        </p>
      </section>
    </div>
  );
}
