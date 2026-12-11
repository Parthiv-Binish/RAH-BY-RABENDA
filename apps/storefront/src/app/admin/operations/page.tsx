import Link from 'next/link';
import { OperationsAdminClient } from '@/components/admin/operations-admin-client';
import { ProcurementAdminClient } from '@/components/admin/procurement-admin-client';

export const metadata = { title: 'Operations administration | RAH BY RABENDA', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default function AdminOperationsPage() {
  return <main className="admin-page">
    <header className="admin-header">
      <a href="/" className="admin-wordmark">RAH <span>BY RABENDA</span></a>
      <nav aria-label="Staff workspace"><Link href="/admin/catalogue">Catalogue</Link><span>Operations</span><Link href="/admin/privacy">Privacy cases</Link></nav>
      <form action="/api/auth/logout" method="post"><button className="admin-logout" type="submit">Sign out</button></form>
    </header>
    <OperationsAdminClient />
    <ProcurementAdminClient />
  </main>;
}
