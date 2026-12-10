'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { formatMoney } from '@/lib/format-money';
import { WishlistButton } from '@/components/storefront';

type Product = {
  id: string;
  slug: string;
  name: string;
  brand: string | null;
  priceMinor: number | string | null;
  lowestPrior30DaysMinor: number | string | null;
  categories: { name: string; slug: string }[];
  media?: { url: string | null; altText: string }[];
};
type ListingPage = { data?: Product[]; page?: { limit?: number; nextCursor?: string | null }; error?: { message?: string } };

export function ProductListing({
  products,
  title,
  nextCursor: initialCursor = null,
  queryParams = {},
}: {
  products: Product[];
  title: string;
  nextCursor?: string | null;
  queryParams?: Record<string, string>;
}) {
  const [allProducts, setAllProducts] = useState(products);
  const [cursor, setCursor] = useState<string | null>(initialCursor);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [sort, setSort] = useState('featured');
  const [maxPrice, setMaxPrice] = useState('all');

  useEffect(() => {
    setAllProducts(products);
    setCursor(initialCursor);
    setLoadError('');
  }, [products, initialCursor]);

  const categories = useMemo(
    () => Array.from(new Map(allProducts.flatMap((product) => product.categories).map((item) => [item.slug, item] as const)).values()),
    [allProducts],
  );
  const shown = useMemo(
    () => allProducts
      .filter((product) => (!query || product.name.toLowerCase().includes(query.toLowerCase())
        || (product.brand ?? '').toLowerCase().includes(query.toLowerCase()))
        && (!category || product.categories.some((item) => item.slug === category))
        && (maxPrice === 'all' || (product.priceMinor != null && Number(product.priceMinor) <= Number(maxPrice))))
      .sort((a, b) => sort === 'price-low'
        ? Number(a.priceMinor ?? Infinity) - Number(b.priceMinor ?? Infinity)
        : sort === 'price-high'
          ? Number(b.priceMinor ?? -1) - Number(a.priceMinor ?? -1)
          : 0),
    [allProducts, query, category, sort, maxPrice],
  );

  async function loadMore() {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    setLoadError('');
    try {
      const params = new URLSearchParams(queryParams);
      params.set('limit', '48');
      params.set('cursor', cursor);
      const response = await fetch(`/api/catalogue/products?${params.toString()}`, { cache: 'no-store' });
      const payload = await response.json() as ListingPage;
      if (!response.ok || !payload.data || !payload.page) {
        throw new Error(payload.error?.message ?? 'More products could not be loaded.');
      }
      setAllProducts((current) => {
        const known = new Set(current.map((item) => item.id));
        return [...current, ...payload.data!.filter((item) => !known.has(item.id))];
      });
      setCursor(payload.page.nextCursor ?? null);
    } catch (cause) {
      setLoadError(cause instanceof Error ? cause.message : 'More products could not be loaded.');
    } finally {
      setLoadingMore(false);
    }
  }

  return <>
    <div className="listing-tools">
      <label><span>Search this collection</span><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find your piece…" /></label>
      <label><span>Category</span><select value={category} onChange={(event) => setCategory(event.target.value)}><option value="">All categories</option>{categories.map((item) => <option key={item.slug} value={item.slug}>{item.name}</option>)}</select></label>
      <label><span>Price</span><select value={maxPrice} onChange={(event) => setMaxPrice(event.target.value)}><option value="all">Any price</option><option value="100000">Under ₹1,000</option><option value="250000">Under ₹2,500</option><option value="500000">Under ₹5,000</option><option value="1000000">Under ₹10,000</option></select></label>
      <label><span>Sort by</span><select value={sort} onChange={(event) => setSort(event.target.value)}><option value="featured">Featured</option><option value="price-low">Price: low to high</option><option value="price-high">Price: high to low</option></select></label>
    </div>
    {shown.length === 0
      ? <div className="empty-state"><h2>No pieces found</h2><p>Try another search or clear your filters.</p><button className="text-button" onClick={() => { setQuery(''); setCategory(''); setMaxPrice('all'); setSort('featured'); }}>Clear filters</button></div>
      : <>
        <p className="result-count">{shown.length} {shown.length === 1 ? 'piece' : 'pieces'} in {title}</p>
        <section className="product-grid" aria-label={`${title} products`}>{shown.map((product) => <article className="product-card" key={product.id}>
          <div className="product-card-visual"><Link href={`/products/${product.slug}`} className="product-placeholder" aria-label={`View ${product.name}`}>{product.media?.find((item) => item.url) ? <Image src={product.media.find((item) => item.url)!.url!} alt={product.media.find((item) => item.url)!.altText || product.name} width={800} height={1000} unoptimized/> : <span>RAH</span>}</Link><WishlistButton productId={product.id}/></div>
          <div className="product-card-meta"><div><p>{product.brand ?? 'RAH BY RABENDA'}</p><h2><Link href={`/products/${product.slug}`}>{product.name}</Link></h2></div><div className="product-card-price"><strong>{product.priceMinor == null ? 'Coming soon' : formatMoney(Number(product.priceMinor))}</strong>{product.priceMinor != null && product.lowestPrior30DaysMinor != null && Number(product.priceMinor) < Number(product.lowestPrior30DaysMinor) && <small>30-day prior price {formatMoney(Number(product.lowestPrior30DaysMinor))}</small>}</div></div>
        </article>)}</section>
      </>}
    {loadError && <p className="empty-state" role="alert">{loadError}</p>}
    {cursor && <div className="listing-pagination"><button className="primary-link" type="button" onClick={() => void loadMore()} disabled={loadingMore}>{loadingMore ? 'LOADING…' : 'LOAD MORE'}</button></div>}
  </>;
}
