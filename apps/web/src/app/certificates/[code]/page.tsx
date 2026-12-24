import { Badge, Button } from '@tool-school/ui';
import { Award, CheckCircle2, Terminal } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { CertificateActions } from '@/components/certificate-actions';
import { apiPublicServerFetch } from '@/lib/api-server';
import type { CertificateRecord } from '@/lib/api-types';
import { formatCourseLevel } from '@/lib/format';

export const dynamic = 'force-dynamic';

interface VerifyCertificateResponse {
  verified: boolean;
  certificate: CertificateRecord;
}

const getCertificateCached = cache(async (code: string) =>
  apiPublicServerFetch<VerifyCertificateResponse>(
    `/api/certificates/${encodeURIComponent(code)}`
  ).catch(() => null)
);

export async function generateMetadata({
  params
}: {
  params: Promise<{ code: string }>;
}): Promise<Metadata> {
  const { code } = await params;
  const data = await getCertificateCached(code);

  if (!data) {
    return {
      title: 'Certificate Not Found',
      robots: { index: false, follow: false }
    };
  }

  return {
    title: `${data.certificate.recipientName} — ${data.certificate.courseTitle}`,
    description: `Verified Tool School engineering completion certificate (${data.certificate.certificateCode}) for ${data.certificate.courseTitle}.`,
    robots: { index: false, follow: false }
  };
}

export default async function CertificateVerificationPage({
  params
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const data = await getCertificateCached(code);

  if (!data?.certificate) {
    notFound();
  }

  const cert = data.certificate;
  const issuedFormatted = new Intl.DateTimeFormat('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric'
  }).format(new Date(cert.issuedAt));

  return (
    <div className="mx-auto max-w-4xl space-y-8 px-4 py-12 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-2 rounded-full border border-emerald-200 bg-emerald-50 px-3.5 py-1.5 text-xs font-semibold text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4" />
          Verified Tool School Credential
        </div>
        <span className="font-mono text-xs text-zinc-500 dark:text-zinc-400">
          ID: {cert.certificateCode}
        </span>
      </div>

      <div className="relative overflow-hidden rounded-3xl border-2 border-indigo-600/80 bg-white p-8 shadow-xl sm:p-12 dark:border-indigo-500/70 dark:bg-zinc-950">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-100 pb-6 dark:border-zinc-800">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600 text-white">
              <Terminal className="h-5 w-5" />
            </span>
            <div>
              <p className="text-sm font-bold tracking-tight text-zinc-900 dark:text-zinc-50">
                Tool School
              </p>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Technical Playbooks &amp; Hands-On Engineering Labs
              </p>
            </div>
          </div>
          <Badge variant="accent">
            <Award className="h-3.5 w-3.5" />
            Certificate of Completion
          </Badge>
        </div>

        <div className="py-10 text-center">
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-indigo-600 dark:text-indigo-400">
            This Certifies That
          </p>
          <h1 className="mt-3 text-3xl font-bold tracking-tight text-zinc-900 sm:text-4xl dark:text-zinc-50">
            {cert.recipientName}
          </h1>
          <p className="mt-4 text-sm text-zinc-600 dark:text-zinc-400">
            has completed the curriculum and practical assessments for
          </p>
          <h2 className="mt-2 text-xl font-bold text-zinc-900 sm:text-2xl dark:text-zinc-50">
            {cert.courseTitle}
          </h2>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
            <Badge variant="neutral">{cert.category}</Badge>
            <Badge variant="accent">{formatCourseLevel(cert.level)}</Badge>
            <Badge variant="neutral">{cert.completedChapters} Chapters</Badge>
            {cert.completedLabs > 0 && (
              <Badge variant="success">
                {cert.completedLabs} Creator-Verified {cert.completedLabs === 1 ? 'Lab' : 'Labs'}
              </Badge>
            )}
            {cert.averageQuizScore !== null && (
              <Badge variant="neutral">Avg Quiz: {cert.averageQuizScore}%</Badge>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-zinc-100 pt-6 text-xs text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
          <div>
            <p className="font-semibold text-zinc-900 dark:text-zinc-100">{issuedFormatted}</p>
            <p className="font-mono text-[11px] uppercase tracking-wider">Issued Date</p>
          </div>
          <div className="text-right">
            <p className="font-mono font-semibold text-indigo-600 dark:text-indigo-400">
              {cert.certificateCode}
            </p>
            <p className="font-mono text-[11px] uppercase tracking-wider">
              Verification Registry
            </p>
          </div>
        </div>
      </div>

      <CertificateActions
        certificateCode={cert.certificateCode}
        courseTitle={cert.courseTitle}
        issuedAtIso={cert.issuedAt}
      />

      <div className="rounded-2xl border border-zinc-200 bg-zinc-50/70 p-5 text-xs text-zinc-600 dark:border-zinc-800 dark:bg-zinc-900/60 dark:text-zinc-400">
        <p className="font-semibold text-zinc-900 dark:text-zinc-100">
          Employer &amp; Recruiter Verification Summary
        </p>
        <p className="mt-1 leading-relaxed">
          This credential confirms that <strong>{cert.recipientName}</strong> completed all{' '}
          {cert.completedChapters} chapters
          {cert.completedLabs > 0
            ? ` and passed human creator review on ${cert.completedLabs} hands-on engineering lab(s)`
            : ''}{' '}
          for <strong>{cert.courseTitle}</strong>. Issued by Tool School (PT Tool School
          Edukasi Teknologi) on {issuedFormatted} UTC under registry ID{' '}
          <code className="font-mono text-indigo-600 dark:text-indigo-400">
            {cert.certificateCode}
          </code>
          .
        </p>
      </div>

      <div className="text-center">
        <Button variant="ghost" size="sm" asChild>
          <Link href={`/courses/${cert.courseSlug}`}>Inspect Course Syllabus</Link>
        </Button>
      </div>
    </div>
  );
}
