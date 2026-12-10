import { WarehouseShippingAdminClient } from '@/components/admin/warehouse-shipping-admin-client';

export const metadata = { title: 'Warehouse settings | RAH BY RABENDA', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default function AdminWarehousePage() {
  return <main className="admin-page">
    <header className="admin-header">
      <a href="/" className="admin-wordmark">RAH <span>BY RABENDA</span></a>
      <nav aria-label="Staff workspace"><a href="/admin">Overview</a><span>Warehouses</span><a href="/admin/operations">Operations</a></nav>
      <form action="/api/auth/logout" method="post"><button className="admin-logout" type="submit">Sign out</button></form>
    </header>
    <WarehouseShippingAdminClient />
  </main>;
}
