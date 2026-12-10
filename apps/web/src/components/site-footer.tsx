import { Terminal } from 'lucide-react';
import Link from 'next/link';

export function SiteFooter() {
  return (
    <footer className="mt-auto border-t border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-950">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-8 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <div className="space-y-1">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-sm font-semibold text-zinc-900 dark:text-zinc-50"
          >
            <span className="flex h-6 w-6 items-center justify-center rounded-md bg-indigo-600 text-white">
              <Terminal className="h-3.5 w-3.5" />
            </span>
            <span>Tool School</span>
          </Link>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            PT Tool School Edukasi Teknologi · Project-Based Playbooks &amp; Verified Labs
          </p>
        </div>

        <nav
          aria-label="Footer navigation"
          className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-zinc-600 dark:text-zinc-400"
        >
          <Link href="/courses" className="hover:text-zinc-900 dark:hover:text-zinc-100">
            Courses
          </Link>
          <Link href="/showcase" className="hover:text-zinc-900 dark:hover:text-zinc-100">
            Showcase
          </Link>
          <Link href="/pricing" className="hover:text-zinc-900 dark:hover:text-zinc-100">
            Pricing
          </Link>
          <Link href="/privacy" className="hover:text-zinc-900 dark:hover:text-zinc-100">
            Privacy
          </Link>
          <Link href="/terms" className="hover:text-zinc-900 dark:hover:text-zinc-100">
            Terms
          </Link>
          <Link href="/refund" className="hover:text-zinc-900 dark:hover:text-zinc-100">
            Refund Policy
          </Link>
          <Link href="/contact" className="hover:text-zinc-900 dark:hover:text-zinc-100">
            Contact &amp; Partnerships
          </Link>
        </nav>
      </div>
    </footer>
  );
}
