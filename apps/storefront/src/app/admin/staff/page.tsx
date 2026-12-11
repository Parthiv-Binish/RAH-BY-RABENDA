import Link from 'next/link';
import { StaffAdminClient } from '@/components/admin/staff-admin-client';

export const metadata = { title: 'Staff accounts | RAH BY RABENDA', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default function AdminStaffPage() {
  return <main className="admin-page">
    <header className="admin-header">
      <a href="/" className="admin-wordmark">RAH <span>BY RABENDA</span></a>
      <nav aria-label="Staff workspace"><Link href="/admin/catalogue">Catalogue</Link><Link href="/admin/operations">Operations</Link><Link href="/admin/privacy">Privacy cases</Link><span>Staff accounts</span></nav>
      <form action="/api/auth/logout" method="post"><button className="admin-logout" type="submit">Sign out</button></form>
    </header>
    <StaffAdminClient />
  </main>;
}
