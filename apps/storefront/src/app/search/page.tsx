import type { Metadata } from 'next';
import { ProductListing } from '@/components/product-listing';
import { StoreHeader } from '@/components/storefront';

export const metadata: Metadata = { title: 'Search', description: 'Search considered clothing and lifestyle pieces at RAH BY RABENDA.' };
type Product = { id: string; slug: string; name: string; brand: string | null; priceMinor: number | string | null; lowestPrior30DaysMinor: number | string | null; categories: { name: string; slug: string }[]; media?: { url: string | null; altText: string }[] };
type ListingResponse = { data: Product[]; page: { limit: number; nextCursor: string | null } };

async function searchProducts(q: string): Promise<ListingResponse | null> {
  try {
    const params = new URLSearchParams({ q, limit: '48' });
    const response = await fetch(`${process.env.API_BASE_URL ?? 'http://localhost:4000'}/api/v1/catalogue/products?${params}`, { next: { revalidate: 30 } });
    if (!response.ok) return null;
    return await response.json() as ListingResponse;
  } catch {
    return null;
  }
}

export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = '' } = await searchParams;
  const result = q.trim() ? await searchProducts(q.trim()) : null;
  return <main className="catalogue-page">
    <StoreHeader/>
    <section className="collection-intro"><p className="eyebrow">FIND YOUR PIECE</p><h1>Search</h1><p>{q ? `Results for “${q}”` : 'Search clothing and lifestyle.'}</p></section>
    {!q.trim()
      ? <p className="empty-state">Enter a search term above to discover the collection.</p>
      : result === null
        ? <p className="empty-state" role="alert">Search is temporarily unavailable. Please try again shortly.</p>
        : result.data.length === 0
          ? <p className="empty-state">No results for “{q}”. Try another search.</p>
          : <ProductListing products={result.data} title="Search results" nextCursor={result.page.nextCursor} queryParams={{ q: q.trim() }}/>}
  </main>;
}
