import { MasterDataAdminClient } from '@/components/admin/master-data-admin-client';

export const metadata = { title: 'Master data | RAH BY RABENDA', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default function AdminMasterDataPage() {
  return <main className="admin-page">
    <header className="admin-header">
      <a href="/" className="admin-wordmark">RAH <span>BY RABENDA</span></a>
      <nav aria-label="Staff workspace"><a href="/admin">Overview</a><span>Master data</span><a href="/admin/catalogue">Catalogue</a><a href="/admin/operations">Operations</a></nav>
      <form action="/api/auth/logout" method="post"><button className="admin-logout" type="submit">Sign out</button></form>
    </header>
    <MasterDataAdminClient />
  </main>;
}
