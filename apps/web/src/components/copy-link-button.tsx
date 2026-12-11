'use client';

import { Button } from '@tool-school/ui';
import { Check, Copy } from 'lucide-react';
import { useState } from 'react';

export function CopyLinkButton({
  path,
  label = 'Copy Link'
}: {
  path: string;
  label?: string;
}) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      const url = path.startsWith('http')
        ? path
        : `${window.location.origin}${path}`;
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      void 0;
    }
  }

  return (
    <Button type="button" size="sm" variant="outline" onClick={() => void handleCopy()}>
      {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
      {copied ? 'Copied' : label}
    </Button>
  );
}
