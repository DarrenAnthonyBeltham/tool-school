import { formatCourseCategoriesList } from '@tool-school/shared';
import type { Metadata, Viewport } from 'next';
import { IBM_Plex_Sans, JetBrains_Mono, Newsreader } from 'next/font/google';
import Script from 'next/script';
import type { ReactNode } from 'react';
import { Providers } from '@/components/providers';
import { SiteFooter } from '@/components/site-footer';
import { SiteHeader } from '@/components/site-header';
import './globals.css';

const ibmPlexSans = IBM_Plex_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-ibm-plex-sans',
  display: 'swap',
  preload: true
});

const newsreader = Newsreader({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-newsreader',
  display: 'swap',
  preload: true
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-jetbrains-mono',
  display: 'swap',
  preload: false
});

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f8f6f1' },
    { media: '(prefers-color-scheme: dark)', color: '#151618' }
  ]
};

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3000'),
  title: {
    default: 'Tool School — Technical Playbooks & Reviewed Engineering Labs',
    template: '%s | Tool School'
  },
  description: `Learn ${formatCourseCategoriesList()} through structured engineering playbooks, chapter-cited tutoring, and human-reviewed code labs.`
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
      className={`${ibmPlexSans.variable} ${newsreader.variable} ${jetbrainsMono.variable}`}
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
