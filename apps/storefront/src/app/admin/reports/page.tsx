import Link from 'next/link';
import {ReportsAdminClient} from '@/components/admin/reports-admin-client';
export const metadata={title:'Reports & Performance | RAH BY RABENDA',robots:{index:false,follow:false}};
export const dynamic='force-dynamic';
export default function ReportsPage(){return <main className="admin-page"><header className="admin-header"><a href="/" className="admin-wordmark">RAH <span>BY RABENDA</span></a><nav aria-label="Staff workspace"><Link href="/admin">Overview</Link><Link href="/admin/finance">Finance</Link><Link href="/admin/operations">Operations</Link><span>Reports</span></nav><form action="/api/auth/logout" method="post"><button className="admin-logout" type="submit">Sign out</button></form></header><ReportsAdminClient/></main>}
