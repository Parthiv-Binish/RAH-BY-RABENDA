import { afterEach, describe, expect, it, vi } from 'vitest';
import { readBag, readWishlist, writeBag, writeWishlist } from './storefront-storage';
const values=new Map<string,string>();
const storage={getItem:(key:string)=>values.get(key)??null,setItem:(key:string,value:string)=>{values.set(key,value);},removeItem:(key:string)=>values.delete(key)};
describe('storefront persistence',()=>{afterEach(()=>{values.clear();vi.unstubAllGlobals();});
 it('returns an empty bag when storage is empty or malformed',()=>{vi.stubGlobal('localStorage',storage);expect(readBag()).toEqual([]);values.set('rah-bag-v1','{');expect(readBag()).toEqual([]);});
 it('persists bag contents and dispatches a change event',()=>{vi.stubGlobal('localStorage',storage);const dispatch=vi.fn();vi.stubGlobal('window',{dispatchEvent:dispatch});const items=[{key:'v1',productId:'p1',slug:'shirt',name:'Shirt',variantId:'v1',variantName:'M',priceMinor:120000,quantity:2}];writeBag(items);expect(readBag()).toEqual(items);expect(dispatch).toHaveBeenCalledOnce();});
 it('persists only string wishlist identifiers',()=>{vi.stubGlobal('localStorage',storage);vi.stubGlobal('window',{dispatchEvent:vi.fn()});writeWishlist(['p1','p2']);expect(readWishlist()).toEqual(['p1','p2']);values.set('rah-wishlist-v1','[1,null,"p3"]');expect(readWishlist()).toEqual(['p3']);});
});