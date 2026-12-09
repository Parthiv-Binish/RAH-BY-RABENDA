import Link from 'next/link';
import Image from 'next/image';
import { notFound } from 'next/navigation';
import { formatMoney } from '@/lib/format-money';

type Variant = { id: string; sku: string; variantName: string | null; priceMinor: number | string | null; lowestPrior30DaysMinor: number | string | null; attributes: { code: string; label: string; value: string | null }[] };
type Product = { id: string; slug: string; name: string; description: string | null; brand: string | null; categories: { name: string; slug: string }[]; variants: Variant[]; media: { id: string; mediaType: string; altText: string; sortOrder: number; url: string | null }[] };
async function getProduct(slug: string): Promise<Product | null> {
  try {
    const response = await fetch(`${process.env.API_BASE_URL ?? 'http://localhost:4000'}/api/v1/catalogue/products/${encodeURIComponent(slug)}`, { next: { revalidate: 60 } });
    if (!response.ok) return null;
    const payload = await response.json() as { data: Product };
    return payload.data;
  } catch { return null; }
}

export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const product = await getProduct(slug);
  if (!product) notFound();
  const startingPrice = product.variants.map((variant) => variant.priceMinor == null ? null : Number(variant.priceMinor)).filter((value): value is number => value !== null).sort((a,b) => a-b)[0];
  return <main className="product-page">
    <header className="catalogue-header"><Link href="/" className="back-link">← RAH BY RABENDA</Link><span>PRODUCT / {product.name.toUpperCase()}</span><Link href="/cart">BAG (0)</Link></header>
    <div className="product-detail-layout">
      <section className="product-gallery" aria-label="Product images">
        {product.media.some((media) => media.url) ? <div className="product-gallery-grid">
          {product.media.filter((media) => media.url).map((media) => <figure className="product-media-item" key={media.id}>
            <Image src={media.url!} alt={media.altText} width={1200} height={1500} unoptimized />
          </figure>)}
        </div> : <div className="product-placeholder product-placeholder-large"><span>RAH</span></div>}
      </section>
      <section className="product-information"><p className="eyebrow">{product.brand ?? 'RAH BY RABENDA'}</p><h1>{product.name}</h1><p className="product-price">{startingPrice == null ? 'Price coming soon' : formatMoney(startingPrice)}</p>
        {product.categories.length > 0 && <p className="product-category">{product.categories.map((category) => category.name).join(' / ')}</p>}
        {product.description && <p className="product-description">{product.description}</p>}
        <div className="variant-list"><p className="eyebrow">AVAILABLE OPTIONS</p>{product.variants.length === 0 ? <p>Options are being updated.</p> : product.variants.map((variant) => <div className="variant-row" key={variant.id}><span>{variant.variantName ?? variant.attributes.map((attribute) => attribute.value).filter(Boolean).join(' / ') ?? variant.sku}</span><div className="variant-price"><strong>{variant.priceMinor == null ? '—' : formatMoney(Number(variant.priceMinor))}</strong>
            {variant.priceMinor != null && variant.lowestPrior30DaysMinor != null
              && Number(variant.priceMinor) < Number(variant.lowestPrior30DaysMinor)
              && <small>30-day prior price {formatMoney(Number(variant.lowestPrior30DaysMinor))}</small>}</div></div>)}</div>
        <button className="primary-link" disabled>ADD TO BAG — COMING SOON</button>
        <p className="product-note">Secure checkout and availability will be enabled when stock and payment services are connected.</p>
      </section>
    </div>
  </main>;
}
