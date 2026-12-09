import Link from 'next/link';
import { notFound } from 'next/navigation';
import { formatMoney } from '@/lib/format-money';

type Product = { id: string; slug: string; name: string; brand: string | null; priceMinor: number | string | null; lowestPrior30DaysMinor: number | string | null; categories: { name: string; slug: string }[] };
type ListingResponse = { data: Product[]; page: { limit: number; nextCursor: string | null } };
const departments: Record<string, string> = { men: 'Men', women: 'Women', kids: 'Kids', lifestyle: 'Lifestyle' };

async function getProducts(slug: string): Promise<Product[] | null> {
  const params = new URLSearchParams({ limit: '24' });
  if (departments[slug]) params.set('department', slug.toUpperCase()); else params.set('category', slug);
  try {
    const response = await fetch(`${process.env.API_BASE_URL ?? 'http://localhost:4000'}/api/v1/catalogue/products?${params.toString()}`, { next: { revalidate: 60 } });
    if (!response.ok) return null;
    const payload = await response.json() as ListingResponse;
    return payload.data;
  } catch { return null; }
}

export default async function CollectionPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const products = await getProducts(slug);
  if (!products && !departments[slug]) notFound();
  const title = departments[slug] ?? slug.replaceAll('-', ' ');
  return <main className="catalogue-page">
    <header className="catalogue-header"><Link href="/" className="back-link">← RAH BY RABENDA</Link><span>COLLECTION / {title.toUpperCase()}</span><Link href="/cart">BAG (0)</Link></header>
    <section className="collection-intro"><p className="eyebrow">THE COLLECTION</p><h1>{title}</h1><p>Considered pieces, selected for everyday living.</p></section>
    {products === null ? <p className="empty-state">The collection is being prepared. Please check back soon.</p> : products.length === 0 ? <p className="empty-state">No products are available in this collection yet.</p> : <section className="product-grid" aria-label={`${title} products`}>
      {products.map((product) => <Link href={`/products/${product.slug}`} className="product-card" key={product.id}>
        <div className="product-placeholder" aria-hidden="true"><span>RAH</span></div>
        <div className="product-card-meta"><div><p>{product.brand ?? 'RAH BY RABENDA'}</p><h2>{product.name}</h2></div><div className="product-card-price"><strong>{product.priceMinor == null ? 'Coming soon' : formatMoney(Number(product.priceMinor))}</strong>
          {product.priceMinor != null && product.lowestPrior30DaysMinor != null
            && Number(product.priceMinor) < Number(product.lowestPrior30DaysMinor)
            && <small>30-day prior price {formatMoney(Number(product.lowestPrior30DaysMinor))}</small>}</div></div>
      </Link>)}
    </section>}
  </main>;
}
