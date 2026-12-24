import { Terminal } from 'lucide-react';
import Link from 'next/link';

export function SiteFooter() {
  return (
    <footer className="cv-auto-section mt-auto border-t border-zinc-200/80 bg-white dark:border-zinc-800/80 dark:bg-zinc-950">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-3 lg:col-span-2">
            <Link
              href="/"
              className="inline-flex items-center gap-2.5 text-sm font-semibold text-zinc-900 dark:text-zinc-50"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-xs">
                <Terminal className="h-3.5 w-3.5" />
              </span>
              <span className="text-[15px] font-bold tracking-tight">Tool School</span>
            </Link>
            <p className="max-w-sm text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
              Project-based engineering playbooks with hands-on deliverable labs, human creator
              review, verifiable PDF credentials, and course-scoped AI tutoring.
            </p>
            <p className="font-mono text-[11px] text-zinc-400 dark:text-zinc-500">
              PT Tool School Edukasi Teknologi
            </p>
          </div>

          <div className="space-y-3">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
              Platform
            </p>
            <nav aria-label="Platform links" className="flex flex-col gap-2 text-xs text-zinc-600 dark:text-zinc-400">
              <Link href="/courses" className="w-fit transition-colors hover:text-indigo-600 dark:hover:text-indigo-400">
                Course Catalog
              </Link>
              <Link href="/showcase" className="w-fit transition-colors hover:text-indigo-600 dark:hover:text-indigo-400">
                Student Lab Showcase
              </Link>
              <Link href="/pricing" className="w-fit transition-colors hover:text-indigo-600 dark:hover:text-indigo-400">
                AI Tutor Plans
              </Link>
              <Link href="/studio" className="w-fit transition-colors hover:text-indigo-600 dark:hover:text-indigo-400">
                Creator Studio (90% Share)
              </Link>
            </nav>
          </div>

          <div className="space-y-3">
            <p className="font-mono text-[11px] font-semibold uppercase tracking-wider text-zinc-400 dark:text-zinc-500">
              Company &amp; Legal
            </p>
            <nav aria-label="Legal links" className="flex flex-col gap-2 text-xs text-zinc-600 dark:text-zinc-400">
              <Link href="/contact" className="w-fit transition-colors hover:text-indigo-600 dark:hover:text-indigo-400">
                Contact &amp; Partnerships
              </Link>
              <Link href="/privacy" className="w-fit transition-colors hover:text-indigo-600 dark:hover:text-indigo-400">
                Privacy Policy
              </Link>
              <Link href="/terms" className="w-fit transition-colors hover:text-indigo-600 dark:hover:text-indigo-400">
                Terms of Service
              </Link>
              <Link href="/refund" className="w-fit transition-colors hover:text-indigo-600 dark:hover:text-indigo-400">
                Refund Policy
              </Link>
            </nav>
          </div>
        </div>
      </div>
    </footer>
  );
}
