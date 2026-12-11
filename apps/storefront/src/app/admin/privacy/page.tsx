import Link from 'next/link';
import { PrivacyAdminClient } from '@/components/admin/privacy-admin-client';

export const metadata = { title: 'Privacy request cases | RAH BY RABENDA', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default function AdminPrivacyPage() {
  return <main className="admin-page">
    <header className="admin-header">
      <a href="/" className="admin-wordmark">RAH <span>BY RABENDA</span></a>
      <nav aria-label="Staff workspace"><Link href="/admin/catalogue">Catalogue</Link><Link href="/admin/operations">Operations</Link><span>Privacy</span><Link href="/admin/staff">Staff</Link></nav>
      <form action="/api/auth/logout" method="post"><button className="admin-logout" type="submit">Sign out</button></form>
    </header>
    <PrivacyAdminClient />
  </main>;
}
