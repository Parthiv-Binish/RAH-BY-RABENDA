import type { Metadata } from 'next';
import { CookieConsent } from '@/components/cookie-consent';
import './globals.css';

const siteUrl = process.env.WEB_BASE_URL ?? 'https://rah-by-rabenda.vercel.app';
const siteTitle = 'RAH BY RABENDA — Thoughtful everyday style';
const siteDescription = 'Discover considered essentials across clothing and lifestyle at RAH BY RABENDA.';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: siteTitle, template: '%s | RAH BY RABENDA' },
  description: siteDescription,
  applicationName: 'RAH BY RABENDA',
  alternates: { canonical: '/' },
  openGraph: {
    type: 'website',
    url: '/',
    siteName: 'RAH BY RABENDA',
    title: siteTitle,
    description: siteDescription,
    locale: 'en_IN',
  },
  twitter: {
    card: 'summary',
    title: siteTitle,
    description: siteDescription,
  },
  robots: { index: true, follow: true },
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en-IN"><body>{children}<CookieConsent /></body></html>;
}
