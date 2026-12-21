import type { Metadata, Viewport } from 'next';
import { Instrument_Serif, Manrope, Noto_Sans_JP } from 'next/font/google';
import type { ReactNode } from 'react';
import { Footer } from '@/components/layout/Footer';
import { NavDock } from '@/components/layout/NavDock';
import { LibraryProvider } from '@/components/providers/LibraryProvider';
import { DEFAULT_PREVIEW_IMAGE, SITE_DESCRIPTION, SITE_NAME, SITE_TITLE, SITE_URL } from '@/lib/metadata';
import './globals.css';

const display = Instrument_Serif({
  subsets: ['latin'],
  weight: '400',
  style: ['normal', 'italic'],
  variable: '--font-display',
  display: 'swap',
});

const sans = Manrope({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-sans',
  display: 'swap',
});

const jp = Noto_Sans_JP({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-jp',
  display: 'swap',
});

const siteUrl = SITE_URL;

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: SITE_TITLE,
    template: '%s · AKARI',
  },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  keywords: ['anime', 'open films', 'Blender open movies', 'streaming', 'cinema', 'watchlist'],
  openGraph: {
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    type: 'website',
    siteName: SITE_NAME,
    url: '/',
    images: [DEFAULT_PREVIEW_IMAGE],
  },
  twitter: {
    card: 'summary_large_image',
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    images: [{ url: DEFAULT_PREVIEW_IMAGE.url, alt: DEFAULT_PREVIEW_IMAGE.alt }],
  },
  appleWebApp: {
    capable: true,
    title: SITE_NAME,
    statusBarStyle: 'black-translucent',
  },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: '#08090b',
  colorScheme: 'dark',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${sans.variable} ${jp.variable}`}>
      <body className="font-sans">
        <LibraryProvider>
          <a
            href="#main-content"
            className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:bg-bone-50 focus:px-4 focus:py-3 focus:text-sm focus:font-semibold focus:text-ink-950"
          >
            Skip to main content
          </a>
          <NavDock />
          <main id="main-content" className="min-h-[70vh]">
            {children}
          </main>
          <Footer />
        </LibraryProvider>
      </body>
    </html>
  );
}
