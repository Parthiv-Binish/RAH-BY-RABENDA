import { CatalogueAdminClient } from '@/components/admin/catalogue-admin-client';
import { CatalogueToolsClient } from '@/components/admin/catalogue-tools-client';
import { CategoryManagementClient } from '@/components/admin/category-management-client';
export const metadata = { title: 'Catalogue administration | RAH BY RABENDA', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default function AdminCataloguePage() {
  return <main className="admin-page">
    <header className="admin-header">
      <a href="/" className="admin-wordmark">RAH <span>BY RABENDA</span></a>
      <nav aria-label="Staff workspace"><span>Catalogue</span><a href="/admin/operations">Operations</a><a href="/admin/staff">Staff</a></nav>
      <form action="/api/auth/logout" method="post"><button className="admin-logout" type="submit">Sign out</button></form>
    </header>
    <CatalogueAdminClient />
    <CatalogueToolsClient />
    <CategoryManagementClient />
  </main>;
}
