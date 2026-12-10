import Image from 'next/image';
import Link from 'next/link';
import { StoreHeader, WishlistButton } from '@/components/storefront';
import { formatMoney } from '@/lib/format-money';

type Product = { id:string; slug:string; name:string; brand:string|null; priceMinor:number|string|null; media?:{url:string|null;altText:string}[] };
async function getFeatured():Promise<Product[]>{
  try{
    const response=await fetch(`${process.env.API_BASE_URL??'http://localhost:4000'}/api/v1/catalogue/products?limit=8`,{next:{revalidate:60}});
    if(!response.ok)return [];
    return ((await response.json()) as {data:Product[]}).data;
  }catch{return [];}
}
const departments=[{name:'Men',slug:'men',note:'Everyday essentials'},{name:'Women',slug:'women',note:'A considered wardrobe'},{name:'Kids',slug:'kids',note:'Made for little moments'},{name:'Lifestyle',slug:'lifestyle',note:'Objects for daily rituals'}];
export default async function HomePage(){
  const products=await getFeatured();
  return <main className="home-page"><StoreHeader/>
    <section className="hero"><div className="hero-copy"><p className="eyebrow">RAH BY RABENDA / THE EVERYDAY EDIT</p><h1>Good things.<br/>Every day.</h1><p className="hero-description">Discover clothing and lifestyle pieces chosen to bring a little more ease, character and confidence to everyday living.</p><div className="hero-actions"><Link className="primary-link" href="/collections/men">SHOP THE COLLECTION <span aria-hidden="true">↗</span></Link><Link className="secondary-link" href="#departments">Explore departments</Link></div><p className="hero-footnote">Thoughtfully considered. Made to be lived in.</p></div><div className="hero-art" role="img" aria-label="Editorial composition in warm neutral tones"><div className="hero-art-image"/><div className="hero-art-label"><span>THE RAH EDIT</span><strong>Everyday, elevated.</strong></div></div></section>
    <section className="trust-strip" aria-label="Shopping information"><span>CONSIDERED COLLECTIONS</span><span>SECURE CUSTOMER ACCOUNT</span><span>SUPPORT WHEN YOU NEED IT</span></section>
    <section className="home-departments" id="departments"><div className="section-heading"><div><p className="eyebrow">SHOP YOUR WAY</p><h2>Find your department.</h2></div><Link href="/collections/men">View all collections ↗</Link></div><div className="department-cards">{departments.map((item,i)=><Link className={`department-card department-card-${i+1}`} href={`/collections/${item.slug}`} key={item.slug}><span>0{i+1}</span><strong>{item.name}</strong><small>{item.note}</small><b>SHOP NOW ↗</b></Link>)}</div></section>
    <section className="featured-section"><div className="section-heading"><div><p className="eyebrow">A PLACE TO START</p><h2>Explore the collection.</h2><p>Discover pieces currently available from our catalogue.</p></div><Link href="/collections/men">Shop all ↗</Link></div>{products.length===0?<div className="home-catalogue-empty"><p>Our collection is being prepared.</p><Link href="/collections/men">Explore departments ↗</Link></div>:<div className="home-product-grid">{products.slice(0,8).map(product=>{const image=product.media?.find(m=>m.url);return <article className="product-card" key={product.id}><div className="product-card-visual"><Link href={`/products/${product.slug}`} className="home-product-visual">{image?<Image src={image.url!} alt={image.altText||product.name} width={800} height={1000} unoptimized/>:<span>RAH</span>}</Link><WishlistButton productId={product.id}/></div><div className="product-card-meta"><div><p>{product.brand??'RAH BY RABENDA'}</p><h3><Link href={`/products/${product.slug}`}>{product.name}</Link></h3></div><strong>{product.priceMinor==null?'Coming soon':formatMoney(Number(product.priceMinor))}</strong></div></article>})}</div>}</section>
    <section className="home-story"><div><p className="eyebrow">THE RAH POINT OF VIEW</p><h2>Less noise.<br/>More of what matters.</h2></div><p>We believe the best things earn their place in your everyday. Explore a growing collection across clothing and lifestyle, with clear product details and a shopping experience designed to feel easy.</p></section>
    <footer className="home-footer"><div><strong>RAH BY RABENDA</strong><p>Thoughtfully considered. Everyday.</p></div><nav aria-label="Customer links"><Link href="/account">My account</Link><Link href="/wishlist">Wishlist</Link><Link href="/support">Help & support</Link><Link href="/shipping-returns">Shipping & returns</Link><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link></nav><span>© {new Date().getFullYear()} RAH BY RABENDA</span></footer>
  </main>;
}
