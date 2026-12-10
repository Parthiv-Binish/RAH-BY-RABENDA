'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';

type Product = {
  id: string; productCode: string; slug: string; name: string; description: string | null;
  brandId: string | null; taxCategoryId: string | null; sourceStrategy: 'OWN_PRODUCTION' | 'SUPPLIER_PURCHASE' | 'MIXED';
  seoTitle: string | null; seoDescription: string | null; categoryId: string | null; status: string;
};
type Variant = {
  id: string; sku: string; barcode: string | null; variantName: string | null; weightGrams: number | null;
  dimensions: { lengthMm: number; widthMm: number; heightMm: number } | null;
  currentPrice: { priceMinor: string; compareAtMinor: string | null } | null;
};
type Category = { id: string; name: string };
type ProductMedia = { id: string; variantId: string | null; mediaType: string; contentType: string; byteSize: number; altText: string; visibility: string; uploadStatus: string; focalPoint: { x?: number; y?: number } | null; sortOrder: number; previewUrl: string | null; createdAt: string; uploadedAt: string | null };
type Envelope<T> = { data?: T; error?: { code?: string; message?: string } };

export function CatalogueProductEditor() {
  const params = useParams<{ productId: string }>();
  const router = useRouter();
  const productId = params.productId;
  const [product, setProduct] = useState<Product | null>(null);
  const [variants, setVariants] = useState<Variant[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [media, setMedia] = useState<ProductMedia[]>([]);
  const [mediaAltDrafts, setMediaAltDrafts] = useState<Record<string, string>>({});
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [form, setForm] = useState({ name: '', description: '', categoryId: '', sourceStrategy: 'SUPPLIER_PURCHASE', seoTitle: '', seoDescription: '' });
  const [variantForms, setVariantForms] = useState<Record<string, { barcode: string; variantName: string; weightGrams: string }>>({});
  const [priceForms, setPriceForms] = useState<Record<string, { priceMinor: string; compareAtMinor: string }>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const sessionResponse = await fetch('/api/auth/session', { cache: 'no-store' });
      const session = await sessionResponse.json() as { authenticated?: boolean };
      if (!session.authenticated) { router.replace('/admin/login'); return; }
      const [productResponse, variantResponse, categoryResponse, mediaResponse] = await Promise.all([
        fetch(`/api/admin/catalogue/products/${productId}`, { cache: 'no-store' }),
        fetch(`/api/admin/catalogue/products/${productId}/variants`, { cache: 'no-store' }),
        fetch('/api/admin/catalogue/categories', { cache: 'no-store' }),
        fetch('/api/admin/catalogue/products/' + productId + '/media', { cache: 'no-store' }),
      ]);
      const p = await productResponse.json() as Envelope<Product>;
      const v = await variantResponse.json() as Envelope<Variant[]>;
      const c = await categoryResponse.json() as Envelope<Category[]>;
      const m = await mediaResponse.json() as Envelope<ProductMedia[]>;
      if (productResponse.status === 401 || variantResponse.status === 401) { router.replace('/admin/login'); return; }
      if (!productResponse.ok || !p.data) throw new Error(p.error?.message ?? 'Product details could not be loaded.');
      if (!variantResponse.ok) throw new Error(v.error?.message ?? 'Product variants could not be loaded.');
      setProduct(p.data);
      setForm({ name: p.data.name, description: p.data.description ?? '', categoryId: p.data.categoryId ?? '', sourceStrategy: p.data.sourceStrategy, seoTitle: p.data.seoTitle ?? '', seoDescription: p.data.seoDescription ?? '' });
      const nextVariants = v.data ?? [];
      setVariants(nextVariants);
      setVariantForms(Object.fromEntries(nextVariants.map((item) => [item.id, { barcode: item.barcode ?? '', variantName: item.variantName ?? '', weightGrams: item.weightGrams == null ? '' : String(item.weightGrams) }])));
      setPriceForms(Object.fromEntries(nextVariants.map((item) => [item.id, { priceMinor: item.currentPrice?.priceMinor ?? '', compareAtMinor: item.currentPrice?.compareAtMinor ?? '' }])));
      setCategories(c.data ?? []);
      if (mediaResponse.ok) {
        const nextMedia = m.data ?? [];
        setMedia(nextMedia);
        setMediaAltDrafts(Object.fromEntries(nextMedia.map((item) => [item.id, item.altText])));
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load product editor.');
    } finally { setLoading(false); }
  }, [productId, router]);

  useEffect(() => { void load(); }, [load]);

  async function send(path: string, method: string, body?: unknown) {
    const response = await fetch(path, { method, ...(body !== undefined ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
    const payload = await response.json().catch(() => ({})) as Envelope<unknown>;
    if (!response.ok) throw new Error(payload.error?.message ?? 'The requested change could not be saved.');
    return payload;
  }

  async function saveProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!product) return;
    setBusy('product'); setError(''); setSuccess('');
    try {
      await send(`/api/admin/catalogue/products/${product.id}`, 'PATCH', {
        name: form.name.trim(), description: form.description.trim() || null,
        categoryId: form.categoryId || undefined, sourceStrategy: form.sourceStrategy,
        seoTitle: form.seoTitle.trim() || null, seoDescription: form.seoDescription.trim() || null,
      });
      setSuccess('Product details saved. Active products return to review after an edit.');
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Product update failed.'); }
    finally { setBusy(''); }
  }

  async function saveVariant(variant: Variant) {
    const values = variantForms[variant.id];
    if (!values) return;
    setBusy(variant.id); setError(''); setSuccess('');
    try {
      await send(`/api/admin/catalogue/products/${productId}/variants/${variant.id}`, 'PATCH', {
        barcode: values.barcode.trim() || null, variantName: values.variantName.trim() || null,
        weightGrams: values.weightGrams ? Number(values.weightGrams) : null,
      });
      setSuccess(`Variant ${variant.sku} updated.`); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Variant update failed.'); }
    finally { setBusy(''); }
  }

  async function uploadMedia() {
    if (!mediaFile) return;
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(mediaFile.type) || mediaFile.size < 1 || mediaFile.size > 10 * 1024 * 1024) { setError('Choose a JPEG, PNG, WebP or AVIF image up to 10 MB.'); return; }
    setBusy('media-upload'); setError(''); setSuccess('');
    try {
      const intent = await send('/api/admin/catalogue/products/' + productId + '/media/upload-intents', 'POST', { contentType: mediaFile.type, byteSize: mediaFile.size, altText: (mediaFile.name.replace(/\\.[^.]+$/, '').replace(/[-_]+/g, ' ').slice(0, 300) || product?.name || 'Product image'), sortOrder: media.length }) as Envelope<{ mediaId: string; uploadUrl: string; method: 'PUT'; headers: Record<string, string> }>;
      if (!intent.data) throw new Error('The upload service did not return an upload URL.');
      const uploaded = await fetch(intent.data.uploadUrl, { method: intent.data.method, headers: intent.data.headers, body: mediaFile });
      if (!uploaded.ok) throw new Error('Image upload failed. Check object-storage CORS and try again.');
      await send('/api/admin/catalogue/media/' + intent.data.mediaId + '/complete', 'POST');
      setMediaFile(null); setSuccess('Image uploaded and verified. The product has returned to review.'); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Image upload failed.'); } finally { setBusy(''); }
  }

  async function saveMedia(item: ProductMedia) {
    setBusy(item.id); setError(''); setSuccess('');
    try { await send('/api/admin/catalogue/media/' + item.id, 'PATCH', { altText: mediaAltDrafts[item.id] ?? item.altText }); setSuccess('Image metadata saved.'); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Image update failed.'); } finally { setBusy(''); }
  }

  async function removeMedia(item: ProductMedia) {
    if (!window.confirm('Remove this image from the product?')) return;
    setBusy(item.id); setError(''); setSuccess('');
    try { await send('/api/admin/catalogue/media/' + item.id, 'DELETE'); setSuccess('Image removed.'); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Image removal failed.'); } finally { setBusy(''); }
  }
  async function submitPrice(variant: Variant) {
    const values = priceForms[variant.id];
    if (!values || !values.priceMinor) return;
    setBusy(`price-${variant.id}`); setError(''); setSuccess('');
    try {
      await send(`/api/admin/catalogue/products/${productId}/variants/${variant.id}/price`, 'POST', {
        priceMinor: Number(values.priceMinor), ...(values.compareAtMinor ? { compareAtMinor: Number(values.compareAtMinor) } : {}),
      });
      setSuccess(`A price change for ${variant.sku} was submitted for separate approval.`); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Price submission failed.'); }
    finally { setBusy(''); }
  }

  if (loading) return <div className="admin-content"><p>Loading product editor…</p></div>;
  if (!product) return <div className="admin-content"><p className="admin-error" role="alert">{error || 'Product not found.'}</p><Link href="/admin/catalogue">Back to catalogue</Link></div>;

  return <div className="admin-content">
    <div className="admin-title-row">
      <div><p className="eyebrow">PRODUCT OPERATIONS · {product.productCode}</p><h1>Edit {product.name}</h1><p>Changes to active products return them to review. Price changes require independent approval.</p></div>
      <Link className="admin-secondary-button" href="/admin/catalogue">Back to catalogue</Link>
    </div>
    {error && <p className="admin-error" role="alert">{error}</p>}
    {success && <p className="admin-success" role="status">{success}</p>}
    <section className="admin-panel">
      <p className="eyebrow">PRODUCT MASTER</p><h2>Product details</h2>
      <form className="admin-product-form" onSubmit={saveProduct}>
        <label>Product name<input required minLength={2} maxLength={240} value={form.name} onChange={(e) => setForm((s) => ({ ...s, name: e.target.value }))} /></label>
        <label>Description<textarea maxLength={12000} rows={5} value={form.description} onChange={(e) => setForm((s) => ({ ...s, description: e.target.value }))} /></label>
        <label>Primary category<select value={form.categoryId} onChange={(e) => setForm((s) => ({ ...s, categoryId: e.target.value }))}><option value="">Keep current category</option>{categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Source strategy<select value={form.sourceStrategy} onChange={(e) => setForm((s) => ({ ...s, sourceStrategy: e.target.value }))}><option value="SUPPLIER_PURCHASE">Supplier purchase</option><option value="OWN_PRODUCTION">Own production</option><option value="MIXED">Mixed</option></select></label>
        <label>SEO title<input maxLength={240} value={form.seoTitle} onChange={(e) => setForm((s) => ({ ...s, seoTitle: e.target.value }))} /></label>
        <label>SEO description<textarea maxLength={500} rows={3} value={form.seoDescription} onChange={(e) => setForm((s) => ({ ...s, seoDescription: e.target.value }))} /></label>
        <button className="admin-primary-button" type="submit" disabled={busy !== ''}>{busy === 'product' ? 'Saving…' : 'Save product details'}</button>
      </form>
      <p className="admin-hint">Product code and URL slug are immutable in this workspace to protect references and URLs.</p>
    </section>
    <section className="admin-panel admin-product-list" aria-labelledby="product-media-heading">
      <p className="eyebrow">PRODUCT ASSETS</p><h2 id="product-media-heading">Product images</h2>
      <div className="admin-product-form">
        <label>Upload image (JPEG, PNG, WebP or AVIF · max 10 MB)<input type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={(event) => setMediaFile(event.target.files?.[0] ?? null)} /></label>
        <button className="admin-primary-button" type="button" disabled={!mediaFile || busy !== ""} onClick={() => void uploadMedia()}>{busy === "media-upload" ? "Uploading…" : "Upload image"}</button>
      </div>
      {media.length === 0 ? <p>No product images have been uploaded yet.</p> : <div className="admin-media-grid">
        {media.map((item) => <article key={item.id} className="admin-panel">
          {item.previewUrl ? <img src={item.previewUrl} alt={mediaAltDrafts[item.id] ?? item.altText} loading="lazy" style={{ width: "100%", aspectRatio: "1 / 1", objectFit: "contain", background: "#f7f5f1", borderRadius: "0.5rem" }} /> : <p role="status">Preview unavailable · {item.uploadStatus}</p>}
          <p className="admin-hint">{item.contentType} · {Math.round(item.byteSize / 1024)} KB · {item.visibility}</p>
          <label>Accessible alt text<input maxLength={300} minLength={3} value={mediaAltDrafts[item.id] ?? item.altText} onChange={(event) => setMediaAltDrafts((state) => ({ ...state, [item.id]: event.target.value }))} /></label>
          <div className="admin-form-row">
            <button className="admin-secondary-button" type="button" disabled={busy !== "" || (mediaAltDrafts[item.id] ?? item.altText) === item.altText} onClick={() => void saveMedia(item)}>Save alt text</button>
            <button className="admin-secondary-button" type="button" disabled={busy !== ""} onClick={() => void removeMedia(item)}>Remove</button>
          </div>
        </article>)}
      </div>}
      <p className="admin-hint">Only verified public uploads receive preview URLs. Removing an image is audited and the storage cleanup worker retries failures.</p>
    </section>

    <section className="admin-panel admin-product-list">
      <p className="eyebrow">VARIANT MASTER</p><h2>Variants and pricing</h2>
      {variants.length === 0 ? <p>No variants are associated with this product.</p> : variants.map((variant) => (
        <div key={variant.id} className="admin-panel" style={{ marginTop: '1rem' }}>
          <h3>{variant.sku}</h3><p>Current approved price: {variant.currentPrice ? `₹${(Number(variant.currentPrice.priceMinor) / 100).toFixed(2)}` : 'Not yet approved'}</p>
          <div className="admin-product-form">
            <label>Barcode<input maxLength={64} value={variantForms[variant.id]?.barcode ?? ''} onChange={(e) => setVariantForms((s) => ({ ...s, [variant.id]: { ...(s[variant.id] ?? { barcode: '', variantName: '', weightGrams: '' }), barcode: e.target.value } }))} /></label>
            <label>Variant name<input maxLength={120} value={variantForms[variant.id]?.variantName ?? ''} onChange={(e) => setVariantForms((s) => ({ ...s, [variant.id]: { ...(s[variant.id] ?? { barcode: '', variantName: '', weightGrams: '' }), variantName: e.target.value } }))} /></label>
            <label>Shipping weight (grams)<input type="number" min="1" max="50000" step="1" value={variantForms[variant.id]?.weightGrams ?? ''} onChange={(e) => setVariantForms((s) => ({ ...s, [variant.id]: { ...(s[variant.id] ?? { barcode: '', variantName: '', weightGrams: '' }), weightGrams: e.target.value } }))} /></label>
            <button className="admin-secondary-button" type="button" disabled={busy !== ''} onClick={() => void saveVariant(variant)}>{busy === variant.id ? 'Saving…' : 'Save variant'}</button>
          </div>
          <div className="admin-product-form" style={{ marginTop: '1rem' }}>
            <p className="eyebrow">NEW EFFECTIVE-DATED PRICE</p>
            <label>New price (paise)<input type="number" min="1" step="1" value={priceForms[variant.id]?.priceMinor ?? ''} onChange={(e) => setPriceForms((s) => ({ ...s, [variant.id]: { ...(s[variant.id] ?? { priceMinor: '', compareAtMinor: '' }), priceMinor: e.target.value } }))} /></label>
            <label>Compare-at price (paise)<input type="number" min="1" step="1" value={priceForms[variant.id]?.compareAtMinor ?? ''} onChange={(e) => setPriceForms((s) => ({ ...s, [variant.id]: { ...(s[variant.id] ?? { priceMinor: '', compareAtMinor: '' }), compareAtMinor: e.target.value } }))} /></label>
            <button className="admin-secondary-button" type="button" disabled={busy !== '' || !priceForms[variant.id]?.priceMinor} onClick={() => void submitPrice(variant)}>{busy === `price-${variant.id}` ? 'Submitting…' : 'Submit price for approval'}</button>
          </div>
        </div>
      ))}
    </section>
  </div>;
}
