import { CatalogueAdminClient } from '@/components/admin/catalogue-admin-client';
export const metadata = { title: 'Catalogue administration | RAH BY RABENDA', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default function AdminCataloguePage() {
  return <main className="admin-page">
    <header className="admin-header">
      <a href="/" className="admin-wordmark">RAH <span>BY RABENDA</span></a>
      <span>STAFF WORKSPACE / CATALOGUE</span>
      <form action="/api/auth/logout" method="post"><button className="admin-logout" type="submit">Sign out</button></form>
    </header>
    <CatalogueAdminClient />
  </main>;
}
