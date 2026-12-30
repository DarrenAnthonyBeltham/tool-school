'use client';

import type { ChatSourceCitation } from '@tool-school/shared';
import { BookMarked } from 'lucide-react';

export function CitationList({
  sources,
  onSelectCitation
}: {
  sources: ChatSourceCitation[];
  onSelectCitation: (citation: ChatSourceCitation) => void;
}) {
  if (sources.length === 0) {
    return null;
  }

  return (
    <div className="mt-2.5 flex flex-wrap gap-1.5">
      {sources.map((source) => (
        <button
          key={source.chunkId}
          type="button"
          onClick={() => onSelectCitation(source)}
          className="inline-flex max-w-full cursor-pointer items-center gap-1.5 rounded-md border border-[#1d4ed8]/20 bg-[#1d4ed8]/8 px-2 py-1 text-left font-mono text-xs font-medium leading-tight tabular-nums text-[#1d4ed8] transition-colors hover:bg-[#1d4ed8]/15 dark:border-[#60a5fa]/25 dark:bg-[#60a5fa]/10 dark:text-[#60a5fa] dark:hover:bg-[#60a5fa]/20"
        >
          <BookMarked className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
          <span className="truncate">
            [{source.index}] Ch {source.chapterPosition}:{' '}
            {source.heading ?? source.chapterTitle}
          </span>
        </button>
      ))}
    </div>
  );
}
