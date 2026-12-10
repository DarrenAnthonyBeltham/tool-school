import { Badge, Card, CardContent, CardHeader, CardTitle } from '@tool-school/ui';
import { Building2, GraduationCap, Mail, MapPin, ShieldCheck } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Contact & Partnerships',
  description:
    'Tool School official contact details, billing & privacy desk, and campus/bootcamp partnership tracks.'
};

export default function ContactPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-10 px-4 py-12 sm:px-6">
      <div className="space-y-2 border-b border-zinc-200 pb-6 dark:border-zinc-800">
        <Badge variant="accent">Official Identity &amp; Support</Badge>
        <h1 className="text-3xl font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
          Contact Tool School
        </h1>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          Reach our support, billing, privacy compliance, or campus partnership teams directly.
        </p>
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Building2 className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              Company Identity
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5 text-sm text-zinc-600 dark:text-zinc-300">
            <p className="font-semibold text-zinc-900 dark:text-zinc-100">
              PT Tool School Edukasi Teknologi
            </p>
            <p className="flex items-start gap-2 text-xs text-zinc-500 dark:text-zinc-400">
              <MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              Jakarta Selatan, DKI Jakarta 12950, Indonesia
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Operating hours: Monday – Friday, 09:00 – 18:00 WIB (UTC+7)
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Mail className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
              Support, Billing &amp; Privacy Desk
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2.5 text-sm text-zinc-600 dark:text-zinc-300">
            <p>
              General Support:{' '}
              <a
                href="mailto:support@toolschool.dev"
                className="font-mono text-xs text-indigo-600 underline dark:text-indigo-400"
              >
                support@toolschool.dev
              </a>
            </p>
            <p>
              Billing &amp; Refunds:{' '}
              <a
                href="mailto:billing@toolschool.dev"
                className="font-mono text-xs text-indigo-600 underline dark:text-indigo-400"
              >
                billing@toolschool.dev
              </a>
            </p>
            <p>
              Privacy (UU PDP):{' '}
              <a
                href="mailto:privacy@toolschool.dev"
                className="font-mono text-xs text-indigo-600 underline dark:text-indigo-400"
              >
                privacy@toolschool.dev
              </a>
            </p>
          </CardContent>
        </Card>
      </div>

      <section
        id="partnerships"
        className="rounded-2xl border border-indigo-200 bg-indigo-50/50 p-6 dark:border-indigo-500/30 dark:bg-indigo-500/10"
      >
        <div className="flex flex-wrap items-center gap-2">
          <GraduationCap className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
          <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-50">
            Campus, Bootcamp &amp; Engineering Team Partnerships
          </h2>
        </div>
        <p className="mt-2 text-sm leading-relaxed text-zinc-600 dark:text-zinc-300">
          Bring creator-verified hands-on engineering labs, proof-of-work certificates, and
          course-scoped AI tutoring to your university computer science cohort, coding
          bootcamp, or engineering onboarding program.
        </p>
        <ul className="mt-4 grid gap-2 text-xs text-zinc-700 sm:grid-cols-2 dark:text-zinc-300">
          <li className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            Cohort seat bundles with institutional invoicing (IDR / USD)
          </li>
          <li className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            Dedicated lab review SLA &amp; instructor review dashboards
          </li>
          <li className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            Employer-verifiable completion credentials &amp; capstone showcase
          </li>
          <li className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
            Free starter lab onboarding track for student clubs
          </li>
        </ul>
        <p className="mt-5 text-xs text-zinc-600 dark:text-zinc-400">
          Email{' '}
          <a
            href="mailto:partnerships@toolschool.dev"
            className="font-mono font-semibold text-indigo-600 underline dark:text-indigo-400"
          >
            partnerships@toolschool.dev
          </a>{' '}
          with your cohort size and target track, or explore our{' '}
          <Link href="/showcase" className="text-indigo-600 underline dark:text-indigo-400">
            Verified Proof-of-Work Gallery
          </Link>
          .
        </p>
      </section>
    </div>
  );
}
