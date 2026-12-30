import { Terminal } from 'lucide-react';
import Link from 'next/link';

export function SiteFooter() {
  return (
    <footer className="cv-auto-section mt-auto border-t border-black/10 bg-[#f2efe9] dark:border-white/10 dark:bg-[#101113]">
      <div className="mx-auto max-w-7xl px-4 py-12 sm:px-6">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-3 lg:col-span-2">
            <Link
              href="/"
              className="inline-flex items-center gap-2.5 text-[#1a1917] dark:text-[#eceae4]"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-md bg-[#1a1917] text-[#f8f6f1] dark:bg-[#eceae4] dark:text-[#151618]">
                <Terminal className="h-4 w-4" strokeWidth={1.5} />
              </span>
              <span className="text-base font-medium tracking-[-0.01em]">Tool School</span>
            </Link>
            <p className="max-w-sm text-sm leading-relaxed text-[#57534e] dark:text-[#a4a096]">
              Project-based engineering playbooks with chapter-cited tutoring, human-reviewed code
              labs, and verifiable credentials.
            </p>
            <p className="font-mono text-xs text-[#6f6a63] dark:text-[#848078]">
              PT Tool School Edukasi Teknologi
            </p>
          </div>

          <div className="space-y-3">
            <p className="text-xs font-medium text-[#6f6a63] dark:text-[#848078]">
              Platform
            </p>
            <nav aria-label="Platform links" className="flex flex-col gap-2 text-sm text-[#57534e] dark:text-[#a4a096]">
              <Link href="/courses" className="w-fit transition-colors hover:text-[#1a1917] dark:hover:text-[#eceae4]">
                Playbook catalog
              </Link>
              <Link href="/showcase" className="w-fit transition-colors hover:text-[#1a1917] dark:hover:text-[#eceae4]">
                Student lab showcase
              </Link>
              <Link href="/pricing" className="w-fit transition-colors hover:text-[#1a1917] dark:hover:text-[#eceae4]">
                Plans and pricing
              </Link>
              <Link href="/studio" className="w-fit transition-colors hover:text-[#1a1917] dark:hover:text-[#eceae4]">
                Creator studio (90% share)
              </Link>
            </nav>
          </div>

          <div className="space-y-3">
            <p className="text-xs font-medium text-[#6f6a63] dark:text-[#848078]">
              Company and legal
            </p>
            <nav aria-label="Legal links" className="flex flex-col gap-2 text-sm text-[#57534e] dark:text-[#a4a096]">
              <Link href="/contact" className="w-fit transition-colors hover:text-[#1a1917] dark:hover:text-[#eceae4]">
                Contact and partnerships
              </Link>
              <Link href="/privacy" className="w-fit transition-colors hover:text-[#1a1917] dark:hover:text-[#eceae4]">
                Privacy policy
              </Link>
              <Link href="/terms" className="w-fit transition-colors hover:text-[#1a1917] dark:hover:text-[#eceae4]">
                Terms of service
              </Link>
              <Link href="/refund" className="w-fit transition-colors hover:text-[#1a1917] dark:hover:text-[#eceae4]">
                Refund policy
              </Link>
            </nav>
          </div>
        </div>
      </div>
    </footer>
  );
}
