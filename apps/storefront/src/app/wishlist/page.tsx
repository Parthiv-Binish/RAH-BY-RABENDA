import type { Metadata } from 'next';
import { StoreHeader, WishlistContents } from '@/components/storefront';
export const metadata:Metadata={title:'Wishlist',description:'Your saved RAH BY RABENDA pieces.'};
type Product={id:string;slug:string;name:string;brand:string|null;priceMinor:number|string|null};
async function getProducts():Promise<Product[]>{try{const r=await fetch(`${process.env.API_BASE_URL??'http://localhost:4000'}/api/v1/catalogue/products?limit=48`,{next:{revalidate:60}});if(!r.ok)return [];return ((await r.json()) as {data:Product[]}).data;}catch{return [];}}
export default async function WishlistPage(){const products=await getProducts();return <main className="catalogue-page"><StoreHeader/><section className="collection-intro"><p className="eyebrow">KEEP CLOSE</p><h1>Your wishlist</h1><p>The pieces you want to come back to.</p></section><WishlistContents products={products}/></main>;}