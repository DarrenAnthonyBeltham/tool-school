'use client';

import { Check, Copy } from 'lucide-react';
import { memo, useEffect, useState } from 'react';

type ShikiHighlighterModule = typeof import('shiki/bundle/web');

let shikiPromise: Promise<ShikiHighlighterModule> | null = null;
const MAX_HIGHLIGHT_CACHE = 100;
const highlightCache = new Map<string, string>();

function loadShiki(): Promise<ShikiHighlighterModule> {
  if (!shikiPromise) {
    shikiPromise = import('shiki/bundle/web');
  }
  return shikiPromise;
}

function getCachedHtml(cacheKey: string): string | null {
  const cached = highlightCache.get(cacheKey);
  if (!cached) {
    return null;
  }
  highlightCache.delete(cacheKey);
  highlightCache.set(cacheKey, cached);
  return cached;
}

function setCachedHtml(cacheKey: string, html: string): void {
  if (highlightCache.size >= MAX_HIGHLIGHT_CACHE) {
    const oldestKey = highlightCache.keys().next().value;
    if (oldestKey) {
      highlightCache.delete(oldestKey);
    }
  }
  highlightCache.set(cacheKey, html);
}

export const CodeBlock = memo(function CodeBlock({
  code,
  language
}: {
  code: string;
  language?: string;
}) {
  const normalizedLang = (language ?? '').toLowerCase().replace(/[^a-z0-9_+-]/g, '');
  const label = normalizedLang || 'text';
  const cacheKey = `${normalizedLang}:${code}`;
  const [highlightedHtml, setHighlightedHtml] = useState<string | null>(() =>
    getCachedHtml(cacheKey)
  );
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;

    if (!normalizedLang || normalizedLang === 'text' || normalizedLang === 'plaintext') {
      setHighlightedHtml(null);
      return () => {
        active = false;
      };
    }

    const cached = getCachedHtml(cacheKey);
    if (cached) {
      setHighlightedHtml(cached);
      return () => {
        active = false;
      };
    }

    setHighlightedHtml(null);
    void loadShiki()
      .then((shiki) =>
        shiki.codeToHtml(code, {
          lang: normalizedLang,
          theme: 'github-dark-default'
        })
      )
      .then((html) => {
        setCachedHtml(cacheKey, html);
        if (active) {
          setHighlightedHtml(html);
        }
      })
      .catch(() => {
        if (active) {
          setHighlightedHtml(null);
        }
      });

    return () => {
      active = false;
    };
  }, [cacheKey, code, normalizedLang]);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      void 0;
    }
  }

  return (
    <div className="my-2 overflow-hidden rounded-lg border border-black/15 bg-[#101113] dark:border-white/10">
      <div className="flex items-center justify-between border-b border-white/10 bg-[#1b1d20] px-3 py-1.5">
        <span className="font-mono text-xs lowercase text-[#a4a096]">{label}</span>
        <button
          type="button"
          onClick={() => void handleCopy()}
          aria-label="Copy code"
          className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 font-mono text-xs text-[#a4a096] transition-colors hover:bg-[#24262b] hover:text-[#eceae4]"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-400" strokeWidth={1.5} />
              Copied
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
              Copy
            </>
          )}
        </button>
      </div>
      {highlightedHtml ? (
        <div
          className="code-scroll overflow-x-auto p-3 font-mono text-xs leading-relaxed [&_pre]:m-0 [&_pre]:bg-transparent [&_pre]:p-0 [&_code]:font-mono"
          dangerouslySetInnerHTML={{ __html: highlightedHtml }}
        />
      ) : (
        <pre className="code-scroll overflow-x-auto p-3 font-mono text-xs leading-relaxed text-[#eceae4]">
          <code>{code}</code>
        </pre>
      )}
    </div>
  );
});
