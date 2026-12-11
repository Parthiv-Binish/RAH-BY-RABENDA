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
const departments=[
  {name:'Women',slug:'women',note:'Everyday style, thoughtfully chosen',className:'women'},
  {name:'Men',slug:'men',note:'The pieces you reach for',className:'men'},
  {name:'Kids',slug:'kids',note:'Little looks, big personality',className:'kids'},
  {name:'Lifestyle',slug:'lifestyle',note:'Make room for the good things',className:'lifestyle'}
];
export default async function HomePage(){
  const products=await getFeatured();
  return <main className="home-page"><StoreHeader/>
    <section className="retail-hero">
      <div className="retail-hero-copy"><p className="eyebrow">THE NEW SEASON / RAH BY RABENDA</p><h1>Find your<br/><em>everyday</em> favourite.</h1><p>Good design. Great finds. Pieces that make everyday feel a little more you.</p><div className="retail-hero-actions"><Link className="primary-link" href="/collections/women">SHOP THE COLLECTION <span>↗</span></Link><Link className="hero-text-link" href="#departments">Explore all departments</Link></div><div className="hero-proof"><span>✦ Curated for everyday</span><span>✦ Easy, secure shopping</span></div></div>
      <div className="retail-hero-image" role="img" aria-label="Warm editorial fashion still life"><span className="hero-image-tag">THE EVERYDAY EDIT <b>01 / 04</b></span><div className="hero-image-caption">Wear what<br/>feels like you.</div></div>
    </section>
    <div className="retail-benefits"><span><b>01</b> Thoughtfully selected</span><span><b>02</b> Secure checkout</span><span><b>03</b> Here when you need us</span><span><b>04</b> Easy order tracking</span></div>
    <section className="retail-departments" id="departments"><div className="retail-section-heading"><div><p className="eyebrow">A GOOD PLACE TO START</p><h2>Shop by department</h2></div><Link href="/collections/men">View all departments ↗</Link></div><div className="retail-department-grid">{departments.map((item,index)=><Link className={`retail-department-card retail-department-${item.className}`} href={`/collections/${item.slug}`} key={item.slug}><span className="department-index">0{index+1} / DEPARTMENT</span><div><h3>{item.name}</h3><p>{item.note}</p><b>SHOP NOW <span>↗</span></b></div></Link>)}</div></section>
    <section className="retail-products"><div className="retail-section-heading"><div><p className="eyebrow">FRESH FROM THE STORE</p><h2>Worth a closer look.</h2><p>Discover pieces available in our latest collection.</p></div><Link href="/collections/men">Shop all products ↗</Link></div>
      {products.length===0?<div className="home-catalogue-empty"><p>Our collection is being prepared.</p><Link href="/collections/men">Explore departments ↗</Link></div>:<div className="retail-product-grid">{products.slice(0,8).map(product=>{const image=product.media?.find(m=>m.url);return <article className="retail-product-card" key={product.id}><div className="retail-product-image"><Link href={`/products/${product.slug}`} aria-label={`View ${product.name}`}>{image?<Image src={image.url!} alt={image.altText||product.name} width={800} height={1000} unoptimized/>:<span className="product-image-fallback">RAH</span>}</Link><WishlistButton productId={product.id}/><span className="product-card-label">DISCOVER</span></div><div className="retail-product-meta"><div><p>{product.brand??'RAH BY RABENDA'}</p><h3><Link href={`/products/${product.slug}`}>{product.name}</Link></h3></div><strong>{product.priceMinor==null?'Coming soon':formatMoney(Number(product.priceMinor))}</strong></div></article>})}</div>}
    </section>
    <section className="retail-editorial"><div className="editorial-image" role="img" aria-label="Neutral toned lifestyle editorial"><span>RAH / THE POINT OF VIEW</span></div><div className="editorial-copy"><p className="eyebrow">A LITTLE MORE YOU</p><h2>Everyday things.<br/><em>Extraordinary</em> feeling.</h2><p>We believe the things you live in, use and love should feel just right. Explore a growing edit of clothing and lifestyle pieces, selected with care and made for real life.</p><Link className="primary-link" href="/collections/lifestyle">EXPLORE THE RAH EDIT ↗</Link></div></section>
    <section className="retail-newsletter"><p className="eyebrow">A NOTE FROM RAH</p><h2>Good things are<br/>always worth sharing.</h2><p>New arrivals, considered edits and updates from our store.</p><Link href="/register" className="newsletter-link">CREATE YOUR ACCOUNT ↗</Link></section>
    <footer className="home-footer"><div><strong>RAH BY RABENDA</strong><p>Good things for every day.</p></div><nav aria-label="Customer links"><Link href="/account">My account</Link><Link href="/wishlist">Wishlist</Link><Link href="/support">Help & support</Link><Link href="/shipping-returns">Shipping & returns</Link><Link href="/privacy">Privacy</Link><Link href="/terms">Terms</Link></nav><span>© {new Date().getFullYear()} RAH BY RABENDA</span></footer>
  </main>;
}
