import Link from 'next/link';
import { StoreHeader } from '@/components/storefront';

export const metadata = { title: 'My account | RAH BY RABENDA', robots: { index: false, follow: false } };

const sections = [
  { href: '/account/orders', number: '01', title: 'Orders & invoices', description: 'Track deliveries, view order details and download issued invoices.' },
  { href: '/account/returns', number: '02', title: 'Returns & exchanges', description: 'Review return eligibility, request quantities and follow existing requests.' },
  { href: '/account/addresses', number: '03', title: 'Delivery addresses', description: 'Keep your delivery details up to date.' },
  { href: '/wishlist', number: '04', title: 'Your wishlist', description: 'Come back to the pieces you have saved.' },
  { href: '/privacy-preferences', number: '05', title: 'Privacy & preferences', description: 'Manage optional marketing choices and submit privacy requests.' },
];

export default function CustomerAccountPage() {
  return <main className="catalogue-page"><StoreHeader />
    <section className="account-intro"><p className="eyebrow">RAH BY RABENDA / YOUR SPACE</p><h1>My account.</h1><p>Everything you need for a smoother everyday.</p></section>
    <section className="account-hub">
      <div className="account-hub-heading"><div><p className="eyebrow">ACCOUNT OVERVIEW</p><h2>Manage your RAH experience</h2></div><Link href="/login">Sign in ↗</Link></div>
      <div className="account-hub-grid">{sections.map(item => <Link className="account-hub-card" href={item.href} key={item.href}><span>{item.number}</span><h3>{item.title}</h3><p>{item.description}</p><strong>Explore ↗</strong></Link>)}</div>
      <p className="account-hub-note">Your order and address information is available after secure customer sign-in.</p>
    </section>
  </main>;
}
