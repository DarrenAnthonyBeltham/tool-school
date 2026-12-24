export default function CourseDetailLoading() {
  return (
    <div className="flex flex-col animate-pulse">
      <section className="border-b border-zinc-200/80 bg-zinc-50/60 dark:border-zinc-800/80 dark:bg-zinc-950">
        <div className="mx-auto max-w-6xl space-y-5 px-4 pb-10 pt-8 sm:px-6">
          <div className="h-4 w-36 rounded bg-zinc-200/80 dark:bg-zinc-800" />
          <div className="h-10 w-3/4 max-w-2xl rounded-lg bg-zinc-200/80 dark:bg-zinc-800" />
          <div className="h-5 w-2/3 max-w-xl rounded bg-zinc-200/70 dark:bg-zinc-800/70" />
          <div className="grid grid-cols-2 gap-3 pt-4 sm:grid-cols-4">
            {Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={idx}
                className="h-16 rounded-xl border border-zinc-200/80 bg-white dark:border-zinc-800 dark:bg-zinc-900"
              />
            ))}
          </div>
        </div>
      </section>
      <div className="mx-auto grid w-full max-w-6xl gap-8 px-4 py-10 sm:px-6 lg:grid-cols-3">
        <div className="space-y-3 lg:col-span-2">
          {Array.from({ length: 5 }).map((_, idx) => (
            <div
              key={idx}
              className="h-16 rounded-2xl border border-zinc-200/80 bg-white dark:border-zinc-800 dark:bg-zinc-900"
            />
          ))}
        </div>
        <div className="h-72 rounded-2xl border border-zinc-200/80 bg-white dark:border-zinc-800 dark:bg-zinc-900" />
      </div>
    </div>
  );
}
