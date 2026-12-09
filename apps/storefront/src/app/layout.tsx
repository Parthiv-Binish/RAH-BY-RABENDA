import type { Metadata } from 'next';
import './globals.css';
export const metadata: Metadata = { title: { default: 'RAH BY RABENDA — Thoughtful everyday style', template: '%s | RAH BY RABENDA' }, description: 'Discover considered essentials across clothing and lifestyle at RAH BY RABENDA.', applicationName: 'RAH BY RABENDA', robots: { index: false, follow: false } };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) { return <html lang="en-IN"><body>{children}</body></html>; }
