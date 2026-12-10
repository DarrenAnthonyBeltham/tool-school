'use client';

import { Button } from '@tool-school/ui';
import { Check, Copy, Download, ExternalLink } from 'lucide-react';
import { useState } from 'react';
import { trackAnalyticsEvent } from '@/lib/analytics';

export function CertificateActions({
  certificateCode,
  courseTitle,
  issuedAtIso
}: {
  certificateCode: string;
  courseTitle: string;
  issuedAtIso: string;
}) {
  const [copied, setCopied] = useState(false);

  const issuedDate = new Date(issuedAtIso);
  const issueYear = issuedDate.getUTCFullYear();
  const issueMonth = issuedDate.getUTCMonth() + 1;

  function buildVerificationUrl(): string {
    return `${window.location.origin}/certificates/${certificateCode}`;
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(buildVerificationUrl());
      setCopied(true);
      trackAnalyticsEvent({
        eventName: 'cert_share',
        metadata: { certificateCode, channel: 'copy_link' }
      });
      setTimeout(() => setCopied(false), 2000);
    } catch {
      void 0;
    }
  }

  function handleAddToLinkedIn() {
    trackAnalyticsEvent({
      eventName: 'cert_share',
      metadata: { certificateCode, channel: 'linkedin_profile' }
    });
    const linkedinParams = new URLSearchParams({
      startTask: 'CERTIFICATION_NAME',
      name: courseTitle,
      organizationName: 'Tool School',
      issueYear: String(issueYear),
      issueMonth: String(issueMonth),
      certId: certificateCode,
      certUrl: buildVerificationUrl()
    });
    window.open(
      `https://www.linkedin.com/profile/add?${linkedinParams.toString()}`,
      '_blank',
      'noopener,noreferrer'
    );
  }

  return (
    <div className="space-y-2 text-center">
      <div className="flex flex-wrap items-center justify-center gap-3">
        <Button asChild>
          <a
            href={`/api/certificates/${encodeURIComponent(certificateCode)}/pdf`}
            target="_blank"
            rel="noreferrer"
          >
            <Download className="h-4 w-4" />
            Download Official PDF
          </a>
        </Button>

        <Button type="button" variant="outline" onClick={() => void handleCopy()}>
          {copied ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
          {copied ? 'Copied Verification URL' : 'Copy Verification Link'}
        </Button>

        <Button type="button" variant="outline" onClick={handleAddToLinkedIn}>
          Add to LinkedIn Profile
          <ExternalLink className="h-3.5 w-3.5" />
        </Button>
      </div>
      <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
        Pre-fills your LinkedIn Licenses &amp; Certifications form with this verified credential ID and URL.
      </p>
    </div>
  );
}
