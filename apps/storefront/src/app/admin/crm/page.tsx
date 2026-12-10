import Link from 'next/link';
import { CrmAdminClient } from '@/components/admin/crm-admin-client';

export const metadata = { title: 'Customer CRM | RAH BY RABENDA', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default function AdminCrmPage() {
  return <main className="admin-page">
    <header className="admin-header">
      <a href="/" className="admin-wordmark">RAH <span>BY RABENDA</span></a>
      <nav aria-label="Staff workspace"><Link href="/admin">Overview</Link><Link href="/admin/operations">Operations</Link><Link href="/admin/marketing">Marketing</Link><span>CRM</span></nav>
      <form action="/api/auth/logout" method="post"><button className="admin-logout" type="submit">Sign out</button></form>
    </header>
    <CrmAdminClient />
  </main>;
}
