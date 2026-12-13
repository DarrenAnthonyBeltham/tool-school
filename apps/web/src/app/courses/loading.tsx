export default function CoursesLoading() {
  return (
    <div className="flex flex-col">
      <div className="border-b border-zinc-200/80 bg-zinc-50/70 py-10 dark:border-zinc-800/80 dark:bg-zinc-950">
        <div className="mx-auto max-w-7xl space-y-3 px-4 sm:px-6">
          <div className="h-6 w-40 animate-pulse rounded-full bg-zinc-200 dark:bg-zinc-800" />
          <div className="h-9 w-64 animate-pulse rounded-lg bg-zinc-200 dark:bg-zinc-800" />
          <div className="h-4 w-96 max-w-full animate-pulse rounded bg-zinc-200/70 dark:bg-zinc-800/70" />
        </div>
      </div>
      <div className="mx-auto w-full max-w-7xl space-y-6 px-4 py-8 sm:px-6">
        <div className="flex flex-wrap gap-2">
          {Array.from({ length: 5 }).map((_, idx) => (
            <div key={idx} className="h-8 w-32 animate-pulse rounded-full bg-zinc-200/80 dark:bg-zinc-800/80" />
          ))}
        </div>
        <div className="h-14 w-full animate-pulse rounded-2xl bg-zinc-100 dark:bg-zinc-900" />
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div
              key={idx}
              className="h-64 animate-pulse rounded-2xl border border-zinc-200/80 bg-zinc-100/70 dark:border-zinc-800/80 dark:bg-zinc-900/60"
            />
          ))}
        </div>
      </div>
    </div>
  );
}
