import { formatCourseCategoriesList } from '@tool-school/shared';
import type { Metadata, Viewport } from 'next';
import { JetBrains_Mono, Plus_Jakarta_Sans } from 'next/font/google';
import Script from 'next/script';
import type { ReactNode } from 'react';
import { Providers } from '@/components/providers';
import { SiteFooter } from '@/components/site-footer';
import { SiteHeader } from '@/components/site-header';
import './globals.css';

const plusJakartaSans = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-plus-jakarta-sans',
  display: 'swap',
  preload: true
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
  preload: false
});

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#fafafa' },
    { media: '(prefers-color-scheme: dark)', color: '#09090b' }
  ]
};

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000'),
  title: {
    default: 'Tool School — Technical Playbooks & AI-Guided Courses',
    template: '%s | Tool School'
  },
  description: `Learn ${formatCourseCategoriesList()} with course-scoped AI tutoring.`
};

function getOrigin(urlString: string | undefined): string | null {
  if (!urlString?.trim()) {
    return null;
  }
  try {
    return new URL(urlString.trim()).origin;
  } catch {
    return null;
  }
}

export default function RootLayout({ children }: { children: ReactNode }) {
  const plausibleDomain = process.env.NEXT_PUBLIC_PLAUSIBLE_DOMAIN?.trim();
  const plausibleScriptUrl =
    process.env.NEXT_PUBLIC_PLAUSIBLE_SCRIPT_URL?.trim() ||
    'https://plausible.io/js/script.tagged-events.js';
  const appOrigin = getOrigin(process.env.NEXT_PUBLIC_APP_URL) ?? 'http://localhost:3000';
  const apiOrigin = getOrigin(process.env.NEXT_PUBLIC_API_URL);
  const plausibleOrigin = plausibleDomain ? getOrigin(plausibleScriptUrl) : null;
  const shouldPreconnectApi = Boolean(apiOrigin && apiOrigin !== appOrigin);
  const shouldPreconnectPlausible = Boolean(
    plausibleOrigin && plausibleOrigin !== appOrigin && plausibleOrigin !== apiOrigin
  );

  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${plusJakartaSans.variable} ${jetbrainsMono.variable}`}
    >
      <head>
        {shouldPreconnectApi && apiOrigin && (
          <link rel="preconnect" href={apiOrigin} crossOrigin="anonymous" />
        )}
        {shouldPreconnectPlausible && plausibleOrigin && (
          <link rel="preconnect" href={plausibleOrigin} crossOrigin="anonymous" />
        )}
      </head>
      <body className="flex min-h-screen flex-col font-sans antialiased">
        {plausibleDomain && (
          <Script
            defer
            data-domain={plausibleDomain}
            src={plausibleScriptUrl}
            strategy="afterInteractive"
          />
        )}
        <Providers>
          <SiteHeader />
          <main className="flex-1">{children}</main>
          <SiteFooter />
        </Providers>
      </body>
    </html>
  );
}
