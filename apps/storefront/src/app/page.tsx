import Image from 'next/image';
import Link from 'next/link';
import { StoreHeader, WishlistButton } from '@/components/storefront';
import { formatMoney } from '@/lib/format-money';

type Product = { id:string; slug:string; name:string; brand:string|null; priceMinor:number|string|null; media?:{url:string|null;altText:string}[]; categories?:{name:string;slug:string}[] };
type Category = { id:string; name:string; slug:string; departmentCode:string|null };
const api = process.env.API_BASE_URL ?? 'http://localhost:4000';
async function getFeatured():Promise<Product[]> {
  try { const r=await fetch(`${api}/api/v1/catalogue/products?limit=8`,{next:{revalidate:60}}); if(!r.ok)return []; return ((await r.json()) as {data:Product[]}).data ?? []; }
  catch { return []; }
}
async function getCategories():Promise<Category[]> {
  try { const r=await fetch(`${api}/api/v1/catalogue/categories`,{next:{revalidate:300}}); if(!r.ok)return []; return ((await r.json()) as {data:Category[]}).data ?? []; }
  catch { return []; }
}
const departmentFallback=[{name:'Women',slug:'women',departmentCode:'WOMEN'},{name:'Men',slug:'men',departmentCode:'MEN'},{name:'Kids',slug:'kids',departmentCode:'KIDS'},{name:'Lifestyle',slug:'lifestyle',departmentCode:'LIFESTYLE'}];
export default async function HomePage() {
  const [products,categories]=await Promise.all([getFeatured(),getCategories()]);
  const departments=departmentFallback.map((fallback)=>({ ...fallback, categories:categories.filter((c)=>c.departmentCode?.toUpperCase()===fallback.departmentCode) }));
  const categoryLinks=categories.slice(0,8);
  return <main className="home-page">
    <StoreHeader categories={categories}/>
    <section className="shop-hero">
      <div className="shop-hero-copy"><span className="shop-kicker">THE RAH EDIT · NEW SEASON</span><h1>Style that<br/><i>feels like you.</i></h1><p>Discover clothing and everyday finds, thoughtfully selected for the way you live.</p><div className="shop-hero-ctas"><Link className="shop-cta-dark" href="/collections/women">SHOP WOMEN <span>↗</span></Link><Link className="shop-cta-quiet" href="/collections/men">Shop men</Link></div><div className="shop-hero-foot"><span>01 — CONSIDERED STYLE</span><span>02 — EVERYDAY LIVING</span></div></div>
      <div className="shop-hero-art"><div className="shop-hero-photo"/><div className="shop-hero-stamp">RAH<br/><small>BY RABENDA</small></div><div className="shop-hero-note">A little more<br/><em>you.</em></div></div>
    </section>
    <div className="shop-service-row"><span>✳ Carefully selected</span><span>↗ Secure checkout</span><span>⌁ Easy order tracking</span><span>♡ Customer care</span></div>
    <section className="shop-category-section"><div className="shop-section-title"><div><span className="shop-kicker">EXPLORE THE STORE</span><h2>Shop by department</h2></div><span className="shop-section-aside">FIND YOUR EVERYDAY FAVOURITE <b>↗</b></span></div>
      <div className="shop-department-grid">{departments.map((d,i)=><Link className={`shop-department shop-department-${d.slug}`} href={`/collections/${d.slug}`} key={d.slug}><span className="shop-department-number">0{i+1} / SHOP</span><div><h3>{d.name}</h3><p>{d.categories.length?d.categories.slice(0,3).map(c=>c.name).join(' · '):'Explore the collection'}</p><b>DISCOVER <span>↗</span></b></div></Link>)}</div>
      {categoryLinks.length>0&&<div className="shop-category-chips" aria-label="Popular categories">{categoryLinks.map(c=><Link href={`/collections/${c.slug}`} key={c.id}>{c.name}<span>↗</span></Link>)}</div>}
    </section>
    <section className="shop-featured-section"><div className="shop-section-title"><div><span className="shop-kicker">SELECTED FOR YOU</span><h2>Fresh finds.</h2><p>Real pieces from the RAH catalogue.</p></div><Link className="shop-view-all" href="/collections/women">VIEW ALL PRODUCTS ↗</Link></div>
      {products.length===0?<div className="home-catalogue-empty"><p>Our collection is being prepared.</p><Link href="/collections/women">Explore departments ↗</Link></div>:<div className="shop-product-grid">{products.map(p=>{const media=p.media?.find(m=>m.url);return <article className="shop-product-card" key={p.id}><div className="shop-product-visual"><Link href={`/products/${p.slug}`} aria-label={`View ${p.name}`}>{media?<Image src={media.url!} alt={media.altText||p.name} width={800} height={1000} unoptimized/>:<span className="shop-product-placeholder">RAH</span>}</Link><WishlistButton productId={p.id}/><span className="shop-product-index">RAH / {p.categories?.[0]?.name??'EDIT'}</span></div><div className="shop-product-info"><div><small>{p.brand??'RAH BY RABENDA'}</small><h3><Link href={`/products/${p.slug}`}>{p.name}</Link></h3></div><strong>{p.priceMinor==null?'Coming soon':formatMoney(Number(p.priceMinor))}</strong></div></article>})}</div>}
    </section>
    <section className="shop-editorial"><div className="shop-editorial-image"><span>THE RAH POINT OF VIEW</span></div><div className="shop-editorial-copy"><span className="shop-kicker">MADE FOR REAL LIFE</span><h2>Good things.<br/><i>Every day.</i></h2><p>A growing edit of clothing and lifestyle pieces selected with care. Explore the store and find the things that feel right for you.</p><Link href="/collections/lifestyle" className="shop-cta-dark">EXPLORE THE EDIT ↗</Link></div></section>
    <footer className="shop-footer"><div><Link href="/" className="shop-footer-brand">RAH<span>BY RABENDA</span></Link><p>Thoughtful finds for everyday living.</p></div><div className="shop-footer-links"><Link href="/account">My account</Link><Link href="/wishlist">Wishlist</Link><Link href="/support">Customer care</Link><Link href="/cart">Shopping bag</Link></div><small>© {new Date().getFullYear()} RAH BY RABENDA</small></footer>
  </main>;
}
