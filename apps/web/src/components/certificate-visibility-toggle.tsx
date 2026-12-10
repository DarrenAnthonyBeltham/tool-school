'use client';

import { Switch } from '@tool-school/ui';
import { useState } from 'react';
import { apiClientFetch } from '@/lib/api-client';

export function CertificateVisibilityToggle({
  certificateCode,
  initialIsPublic
}: {
  certificateCode: string;
  initialIsPublic: boolean;
}) {
  const [isPublic, setIsPublic] = useState(initialIsPublic);
  const [saving, setSaving] = useState(false);

  async function handleToggle(next: boolean) {
    setSaving(true);
    setIsPublic(next);
    try {
      await apiClientFetch(`/api/certificates/${encodeURIComponent(certificateCode)}/visibility`, {
        method: 'PATCH',
        body: JSON.stringify({ isPublic: next })
      });
    } catch {
      setIsPublic(!next);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex items-center justify-between gap-2 rounded-lg bg-zinc-50 px-3 py-2 text-xs dark:bg-zinc-900">
      <span className="text-zinc-600 dark:text-zinc-400">
        {isPublic ? 'Public verification enabled' : 'Private (only visible to you)'}
      </span>
      <Switch
        checked={isPublic}
        disabled={saving}
        onCheckedChange={(checked) => void handleToggle(checked)}
        aria-label={`Toggle public visibility for certificate ${certificateCode}`}
      />
    </div>
  );
}
