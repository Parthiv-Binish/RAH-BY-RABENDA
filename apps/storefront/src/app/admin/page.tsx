import type { Metadata } from 'next';
import Link from 'next/link';
import { AdminHomeClient } from '@/components/admin/admin-home-client';

export const metadata: Metadata = {
  title: 'Staff workspace | RAH BY RABENDA',
  robots: { index: false, follow: false },
};
export const dynamic = 'force-dynamic';

export default function AdminHomePage() {
  return <main className="admin-page">
    <header className="admin-header">
      <a href="/" className="admin-wordmark">RAH <span>BY RABENDA</span></a>
      <nav aria-label="Staff workspace">
        <span>Overview</span>
        <Link href="/admin/catalogue">Catalogue</Link>
        <Link href="/admin/crm">CRM</Link>
        <Link href="/admin/staff">Staff & Roles</Link>
        <Link href="/admin/content">Homepage CMS</Link>
        <Link href="/admin/reports">Reports</Link>
        <Link href="/admin/suppliers">Suppliers</Link>
        <Link href="/admin/operations">Operations</Link>
        <Link href="/admin/finance">Finance</Link>
        <Link href="/admin/audit">Audit</Link>
      </nav>
      <form action="/api/auth/logout" method="post"><button className="admin-logout" type="submit">Sign out</button></form>
    </header>
    <AdminHomeClient />
  </main>;
}
