'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { readBag, readWishlist, writeBag, writeWishlist, type BagItem } from '@/lib/storefront-storage';

const departments = ['Men', 'Women', 'Kids', 'Lifestyle'];
export function StoreHeader() {
  const [bagCount,setBagCount]=useState(0), [wishCount,setWishCount]=useState(0), [query,setQuery]=useState('');
  useEffect(()=>{const update=()=>{setBagCount(readBag().reduce((n,x)=>n+x.quantity,0));setWishCount(readWishlist().length);};update();window.addEventListener('rah:bag',update);window.addEventListener('rah:wishlist',update);return()=>{window.removeEventListener('rah:bag',update);window.removeEventListener('rah:wishlist',update);};},[]);
  return <><div className="announcement">A considered collection for everyday living</div><header className="site-header"><Link className="wordmark" href="/" aria-label="RAH BY RABENDA home">RAH <span>BY RABENDA</span></Link><nav aria-label="Main navigation">{departments.map(x=><Link key={x} href={`/collections/${x.toLowerCase()}`}>{x}</Link>)}</nav><form className="header-search" action="/search"><label className="sr-only" htmlFor="site-search">Search products</label><input id="site-search" name="q" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search the collection" /><button aria-label="Submit search">⌕</button></form><div className="header-actions"><Link href="/wishlist">Saved ({wishCount})</Link><Link href="/cart">Bag ({bagCount})</Link></div></header></>;
}
export function WishlistButton({productId}:{productId:string}) {
 const [saved,setSaved]=useState(false);
 useEffect(()=>{setSaved(readWishlist().includes(productId));},[productId]);
 function toggle(){const current=readWishlist();const next=current.includes(productId)?current.filter(x=>x!==productId):[...current,productId];writeWishlist(next);setSaved(next.includes(productId));}
 return <button className="wishlist-button" type="button" aria-pressed={saved} aria-label={saved?'Remove from wishlist':'Save to wishlist'} onClick={toggle}>{saved?'♥':'♡'}</button>;
}
export function AddToBag({productId,slug,name,variantId,variantName,priceMinor}:{productId:string;slug:string;name:string;variantId:string;variantName:string;priceMinor:number}) {
 const [added,setAdded]=useState(false);
 function add(){const items=readBag();const key=variantId;const found=items.find(x=>x.key===key);if(found){if(found.quantity>=10)return;writeBag(items.map(x=>x.key===key?{...x,quantity:x.quantity+1}:x));}else writeBag([...items,{key,productId,slug,name,variantId,variantName,priceMinor,quantity:1} satisfies BagItem]);setAdded(true);}
 return <button className="primary-link" type="button" onClick={add} disabled={!variantId || priceMinor<0}>{added?'ADDED TO BAG ✓':'ADD TO BAG'}</button>;
}
export function CartContents() {
 const [items,setItems]=useState<BagItem[]>([]);
 useEffect(()=>{const update=()=>setItems(readBag());update();window.addEventListener('rah:bag',update);return()=>window.removeEventListener('rah:bag',update);},[]);
 const subtotal=items.reduce((n,x)=>n+x.priceMinor*x.quantity,0);
 const money=(n:number)=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(n/100);
 function update(key:string,quantity:number){writeBag(quantity<1?items.filter(x=>x.key!==key):items.map(x=>x.key===key?{...x,quantity:Math.min(10,quantity)}:x));}
 return <section className="cart-content" aria-live="polite">{items.length===0?<div className="empty-state"><h2>Your bag is taking a breather.</h2><p>Discover something considered for everyday living.</p><Link className="primary-link" href="/collections/men">Continue shopping ↗</Link></div>:<><div className="cart-lines">{items.map(item=><article className="cart-line" key={item.key}><div className="cart-thumb" aria-hidden="true">RAH</div><div className="cart-line-info"><Link href={`/products/${item.slug}`}>{item.name}</Link><p>{item.variantName}</p><strong>{money(item.priceMinor)}</strong><div className="quantity-control"><button aria-label={`Decrease ${item.name} quantity`} onClick={()=>update(item.key,item.quantity-1)}>−</button><span>{item.quantity}</span><button aria-label={`Increase ${item.name} quantity`} onClick={()=>update(item.key,item.quantity+1)} disabled={item.quantity>=10}>+</button><button className="remove-link" onClick={()=>update(item.key,0)}>Remove</button></div></div></article>)}</div><aside className="cart-summary"><p>Subtotal <strong>{money(subtotal)}</strong></p><small>Shipping and applicable taxes are calculated at checkout.</small><button className="primary-link" disabled>CHECKOUT — COMING SOON</button><p className="product-note">Checkout will be enabled after customer sign-in and payment services are configured.</p></aside></>}</section>;
}
export function WishlistContents({products}:{products:{id:string;slug:string;name:string;brand:string|null;priceMinor:number|string|null}[]}) {
 const [ids,setIds]=useState<string[]>([]);
 useEffect(()=>{const update=()=>setIds(readWishlist());update();window.addEventListener('rah:wishlist',update);return()=>window.removeEventListener('rah:wishlist',update);},[]);
 const saved=products.filter(p=>ids.includes(p.id));\n return <>{ids.length===0?<><h2>Your saved edit starts here.</h2><p>Save pieces you love and find them here later.</p><Link className="primary-link" href="/collections/men">Explore the collection ↗</Link></>:<><p>{ids.length} saved {ids.length===1?'piece':'pieces'}</p><button className="text-button" onClick={()=>{writeWishlist([]);setIds([]);}}>Clear wishlist</button><p className="product-note">Open a saved product from its collection to view details and add it to your bag.</p></>}</div>;
}
