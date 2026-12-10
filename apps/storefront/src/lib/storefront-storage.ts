export type BagItem = { key: string; productId: string; slug: string; name: string; variantId: string; variantName: string; priceMinor: number; quantity: number };
const BAG_KEY = 'rah-bag-v1';
const WISHLIST_KEY = 'rah-wishlist-v1';
export function readBag(): BagItem[] { try { const value = JSON.parse(localStorage.getItem(BAG_KEY) ?? '[]'); return Array.isArray(value) ? value : []; } catch { return []; } }
export function writeBag(items: BagItem[]) { localStorage.setItem(BAG_KEY, JSON.stringify(items)); window.dispatchEvent(new Event('rah:bag')); }
export function readWishlist(): string[] { try { const value = JSON.parse(localStorage.getItem(WISHLIST_KEY) ?? '[]'); return Array.isArray(value) ? value.filter((x): x is string => typeof x === 'string') : []; } catch { return []; } }
export function writeWishlist(items: string[]) { localStorage.setItem(WISHLIST_KEY, JSON.stringify(items)); window.dispatchEvent(new Event('rah:wishlist')); }
