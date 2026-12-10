import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Privacy Policy',
  description:
    'How Tool School collects, processes, and protects learner and creator personal data in accordance with Indonesian Personal Data Protection Law (UU PDP).'
};

export default function PrivacyPolicyPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-8 px-4 py-12 sm:px-6">
      <div className="space-y-2 border-b border-zinc-200 pb-6 dark:border-zinc-800">
        <p className="font-mono text-xs uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
          Legal · UU PDP Compliance
        </p>
        <h1 className="text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
          Privacy Policy
        </h1>
        <p className="text-xs text-zinc-500">Last updated: December 10, 2026</p>
      </div>

      <section className="space-y-3 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
        <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
          1. Data Controller &amp; Scope
        </h2>
        <p>
          Tool School (&quot;we&quot;, &quot;our&quot;) operates the Tool School technical
          learning platform, hands-on engineering lab review system, and verifiable certificate
          registry. We process personal data in compliance with Indonesia Law No. 27 of 2022 on
          Personal Data Protection (UU PDP) and applicable international privacy standards.
        </p>
      </section>

      <section className="space-y-3 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
        <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
          2. Personal Data We Collect
        </h2>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>Account Identity:</strong> Name, email address, optional profile avatar,
            and authentication session records.
          </li>
          <li>
            <strong>Learning &amp; Proof-of-Skill Records:</strong> Chapter completion status,
            quiz scores, submitted lab repository/demo links, creator review feedback, and
            issued completion certificates.
          </li>
          <li>
            <strong>Billing &amp; Transaction Metadata:</strong> Order history, IDR amounts,
            and payment references processed securely by Midtrans or Stripe. We never store
            raw credit card numbers or CVVs.
          </li>
          <li>
            <strong>Communication Preferences:</strong> Optional WhatsApp phone number and
            notification opt-in preferences managed in your Billing Portal.
          </li>
        </ul>
      </section>

      <section className="space-y-3 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
        <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
          3. Certificate Privacy &amp; Public Showcase Opt-In
        </h2>
        <p>
          Verification pages at <code className="font-mono text-xs">/certificates/[code]</code>{' '}
          are marked <code className="font-mono text-xs">noindex</code> to prevent search
          engine scraping. Certificate holders may toggle any certificate between public and
          private at any time from{' '}
          <Link href="/learn" className="text-indigo-600 underline dark:text-indigo-400">
            My Learning
          </Link>
          . Project submissions only appear in the public{' '}
          <Link href="/showcase" className="text-indigo-600 underline dark:text-indigo-400">
            Proof-of-Work Showcase
          </Link>{' '}
          when you explicitly opt in during submission and the lab passes creator review.
        </p>
      </section>

      <section className="space-y-3 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
        <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
          4. AI Tutor &amp; Sub-Processors
        </h2>
        <p>
          Course-scoped AI Tutor questions are sent to our configured model gateway
          (OpenRouter) strictly to generate grounded answers for your active course. We also
          rely on trusted infrastructure sub-processors for PostgreSQL hosting (Neon), Redis
          caching/queues, transactional email (Resend), WhatsApp notifications (Fonnte / Meta
          Cloud API), and payment settlement (Midtrans / Stripe).
        </p>
      </section>

      <section className="space-y-3 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
        <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">
          5. Your Data Subject Rights
        </h2>
        <p>
          Under UU PDP, you have the right to access, correct, export, withdraw consent for
          optional alerts, or request erasure of your personal data. Contact our Privacy Desk
          via the{' '}
          <Link href="/contact" className="text-indigo-600 underline dark:text-indigo-400">
            Contact &amp; Compliance page
          </Link>{' '}
          and we will respond within 3 business days.
        </p>
      </section>
    </div>
  );
}
