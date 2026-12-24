export default function LearnChapterLoading() {
  return (
    <div className="flex h-[calc(100vh-3.75rem)] overflow-hidden animate-pulse">
      <aside className="hidden w-72 shrink-0 border-r border-zinc-200 bg-white p-4 lg:block dark:border-zinc-800 dark:bg-zinc-950">
        <div className="h-5 w-40 rounded bg-zinc-200/80 dark:bg-zinc-800" />
        <div className="mt-4 space-y-2.5">
          {Array.from({ length: 7 }).map((_, idx) => (
            <div key={idx} className="h-9 rounded-lg bg-zinc-100 dark:bg-zinc-900" />
          ))}
        </div>
      </aside>
      <div className="flex-1 overflow-y-auto px-4 py-8 sm:px-8">
        <div className="mx-auto max-w-[70ch] space-y-4">
          <div className="h-6 w-32 rounded bg-zinc-200/80 dark:bg-zinc-800" />
          <div className="h-9 w-3/4 rounded-lg bg-zinc-200/80 dark:bg-zinc-800" />
          <div className="space-y-3 pt-4">
            <div className="h-4 w-full rounded bg-zinc-100 dark:bg-zinc-900" />
            <div className="h-4 w-11/12 rounded bg-zinc-100 dark:bg-zinc-900" />
            <div className="h-4 w-5/6 rounded bg-zinc-100 dark:bg-zinc-900" />
            <div className="h-40 w-full rounded-xl bg-zinc-100 dark:bg-zinc-900" />
          </div>
        </div>
      </div>
    </div>
  );
}
