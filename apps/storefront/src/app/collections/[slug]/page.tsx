import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ProductListing } from '@/components/product-listing';
import { StoreHeader } from '@/components/storefront';

type Product = { id: string; slug: string; name: string; brand: string | null; priceMinor: number | string | null; lowestPrior30DaysMinor: number | string | null; categories: { name: string; slug: string }[]; media?: { url: string | null; altText: string }[] };
type ListingResponse = { data: Product[]; page: { limit: number; nextCursor: string | null } };
type Category = { id: string; name: string; slug: string; departmentCode: string | null };
const departments: Record<string, string> = { men: 'Men', women: 'Women', kids: 'Kids', lifestyle: 'Lifestyle' };

async function getCategories(): Promise<Category[]> {\n  try { const response = await fetch(`${process.env.API_BASE_URL ?? 'http://localhost:4000'}/api/v1/catalogue/categories`, { next: { revalidate: 300 } }); if (!response.ok) return []; return ((await response.json()) as { data: Category[] }).data ?? []; } catch { return []; }\n}\n\nasync function getProducts(slug: string): Promise<ListingResponse | null> {
  const queryParams = departments[slug] ? { department: slug.toUpperCase() } : { category: slug };
  const params = new URLSearchParams({ ...queryParams, limit: '48' });
  try {
    const response = await fetch(`${process.env.API_BASE_URL ?? 'http://localhost:4000'}/api/v1/catalogue/products?${params}`, { next: { revalidate: 60 } });
    if (!response.ok) return null;
    return await response.json() as ListingResponse;
  } catch {
    return null;
  }
}

export default async function CollectionPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const [result, categories] = await Promise.all([getProducts(slug), getCategories()]);
  if (result === null && !departments[slug]) notFound();
  const title = departments[slug] ?? slug.replaceAll('-', ' ');
  const queryParams = departments[slug] ? { department: slug.toUpperCase() } : { category: slug };

  return <main className="catalogue-page">
    <header className="catalogue-header"><Link href="/" className="back-link">← RAH BY RABENDA</Link><span>COLLECTION / {title.toUpperCase()}</span><Link href="/cart">BAG</Link></header>
    <section className="collection-intro"><p className="eyebrow">THE COLLECTION</p><h1>{title}</h1><p>Considered pieces, selected for everyday living.</p></section>
    {result === null
      ? <p className="empty-state" role="alert">The collection is temporarily unavailable. Please try again shortly.</p>
      : result.data.length === 0
        ? <p className="empty-state">No products are available in this collection yet.</p>
        : <ProductListing products={result.data} title={title} nextCursor={result.page.nextCursor} queryParams={queryParams}/>}
  </main>;
}
