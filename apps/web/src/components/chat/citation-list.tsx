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
          className="inline-flex max-w-full cursor-pointer items-center gap-1 rounded-md border border-indigo-200 bg-indigo-50/80 px-2 py-1 text-left font-mono text-[10px] font-medium leading-tight text-indigo-700 transition-colors hover:bg-indigo-100 dark:border-indigo-500/35 dark:bg-indigo-500/15 dark:text-indigo-300 dark:hover:bg-indigo-500/25"
        >
          <BookMarked className="h-2.5 w-2.5 shrink-0" />
          <span className="truncate">
            [{source.index}] Ch {source.chapterPosition}:{' '}
            {source.heading ?? source.chapterTitle}
          </span>
        </button>
      ))}
    </div>
  );
}
