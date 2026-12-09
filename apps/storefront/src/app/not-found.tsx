import Link from 'next/link';
export default function NotFound() { return <main className="not-found"><p className="eyebrow">404 / NOT FOUND</p><h1>This page is not here.</h1><Link href="/" className="primary-link">Return home <span aria-hidden="true">↗</span></Link></main>; }
