import Link from 'next/link';
import {ContentAdminClient} from '@/components/admin/content-admin-client';
export const metadata={title:'Homepage CMS | RAH BY RABENDA',robots:{index:false,follow:false}};
export const dynamic='force-dynamic';
export default function AdminContentPage(){return <main className="admin-page"><header className="admin-header"><a href="/" className="admin-wordmark">RAH <span>BY RABENDA</span></a><nav aria-label="Staff workspace"><Link href="/admin">Overview</Link><Link href="/admin/staff">Staff & Roles</Link><Link href="/admin/marketing">Marketing</Link><span>Homepage CMS</span></nav><form action="/api/auth/logout" method="post"><button className="admin-logout" type="submit">Sign out</button></form></header><ContentAdminClient/></main>}
