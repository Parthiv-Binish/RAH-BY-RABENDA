'use client';

import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';

type Envelope<T> = { data?: T; error?: { code?: string; message?: string } };
type Product = { id: string; productCode: string; name: string; slug: string; status: string; sourceStrategy?: string; description?: string | null; seoTitle?: string | null; seoDescription?: string | null; brandId?: string | null; taxCategoryId?: string | null; categoryId?: string | null; attributes?: Array<{ attributeId: string; value: string | number | boolean }> };
type Variant = { id: string; sku: string; barcode?: string | null; variantName?: string | null; weightGrams?: number | null; currentPrice?: { priceMinor: string; compareAtMinor?: string | null } | null; attributes?: Array<{ attributeId: string; value: string | number | boolean }> };
type Category = { id: string; code: string; name: string; slug: string; parentId?: string | null; departmentId?: string | null; active: boolean; sortOrder: number };
type ReferenceData = { brands: Array<{id:string;name:string;slug:string}>; taxCategories: Array<{id:string;code:string;label:string;hsnSac?:string|null;gstRate?:string|null}>; departments: Array<{id:string;code:string;name:string}> };
type Attribute = { id: string; code: string; label: string; dataType: string; appliesTo: string; required: boolean; filterable: boolean; variantDefining: boolean; values?: Array<{ id: string; code: string; label: string }> };
type ImportPreview = { jobId: string; status: string; totalProducts: number; validProducts: number; invalidProducts: number; products: Array<{ productCode: string; firstCsvRow: number; errors: string[] }> };
type Media = { id: string; altText: string; contentType: string; byteSize: number; uploadStatus: string; sortOrder: number; focalPoint?: { x?: number; y?: number } | null };
type ImportJob = { id: string; fileName: string; status: string; totalProducts: number; validProducts: number; invalidProducts: number; createdAt: string };

async function api<T>(path: string, init?: RequestInit): Promise<{ response: Response; payload: Envelope<T> }> {
  const response = await fetch('/api/admin/catalogue/' + path, { cache: 'no-store', ...init });
  const payload = await response.json() as Envelope<T>;
  return { response, payload };
}

export function CatalogueToolsClient() {
  const [products, setProducts] = useState<Product[]>([]);
  const [selectedId, setSelectedId] = useState('');
  const [selected, setSelected] = useState<Product | null>(null);
  const [variants, setVariants] = useState<Variant[]>([]);
  const [attributes, setAttributes] = useState<Attribute[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [referenceData, setReferenceData] = useState<ReferenceData>({ brands: [], taxCategories: [], departments: [] });
  const [media, setMedia] = useState<Media[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [productName, setProductName] = useState('');
  const [productBrandId, setProductBrandId] = useState('');
  const [productTaxCategoryId, setProductTaxCategoryId] = useState('');
  const [productCategoryId, setProductCategoryId] = useState('');
  const [description, setDescription] = useState('');
  const [seoTitle, setSeoTitle] = useState('');
  const [seoDescription, setSeoDescription] = useState('');
  const [sourceStrategy, setSourceStrategy] = useState('SUPPLIER_PURCHASE');
  const [attributeCode, setAttributeCode] = useState('');
  const [attributeLabel, setAttributeLabel] = useState('');
  const [attributeType, setAttributeType] = useState('TEXT');
  const [attributeTarget, setAttributeTarget] = useState('PRODUCT');
  const [attributeRequired, setAttributeRequired] = useState(false);
  const [enumOptions, setEnumOptions] = useState('');
  const [productAttributesJson, setProductAttributesJson] = useState('[]');
  const [attributeFilterable, setAttributeFilterable] = useState(false);
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [importJobs, setImportJobs] = useState<ImportJob[]>([]);

  async function loadProducts() {
    const { response, payload } = await api<Product[]>('products?page=1&pageSize=100');
    if (!response.ok) throw new Error(payload.error?.message ?? 'Could not load products');
    const rows = payload.data ?? [];
    setProducts(rows);
    if (!selectedId && rows[0]) setSelectedId(rows[0].id);
  }

  async function loadSelected(id: string) {
    if (!id) return;
    const detail = await api<Product>(`products/${id}`);
    const product = detail.response.ok ? detail.payload.data ?? products.find((item) => item.id === id) ?? null : products.find((item) => item.id === id) ?? null;
    setSelected(product);
    if (product) { setProductName(product.name); setProductBrandId(product.brandId ?? ''); setProductTaxCategoryId(product.taxCategoryId ?? ''); setProductCategoryId(product.categoryId ?? ''); setProductAttributesJson(JSON.stringify(product.attributes ?? [], null, 2)); setDescription(product.description ?? ''); setSeoTitle(product.seoTitle ?? ''); setSeoDescription(product.seoDescription ?? ''); setSourceStrategy(product.sourceStrategy ?? 'SUPPLIER_PURCHASE'); }
    const [variantResult, mediaResult] = await Promise.all([
      api<Variant[]>(`products/${id}/variants`),
      api<Media[]>(`products/${id}/media`),
    ]);
    if (variantResult.response.ok) setVariants(variantResult.payload.data ?? []);
    else setVariants([]);
    if (mediaResult.response.ok) setMedia(mediaResult.payload.data ?? []);
    else setMedia([]);
  }

  async function loadReferenceData() {
    const [attributeResult, jobsResult] = await Promise.all([
      api<Attribute[]>('attributes'),
      api<ImportJob[]>('imports'),
    ]);
    if (attributeResult.response.ok) setAttributes(attributeResult.payload.data ?? []);
    if (jobsResult.response.ok) setImportJobs(jobsResult.payload.data ?? []);
    const [categoryResult, referenceResult] = await Promise.all([api<Category[]>('categories'), api<ReferenceData>('reference-data')]);
    if (categoryResult.response.ok) setCategories(categoryResult.payload.data ?? []);
    if (referenceResult.response.ok && referenceResult.payload.data) setReferenceData(referenceResult.payload.data);
  }

  useEffect(() => {
    void (async () => {
      try { await loadProducts(); await loadReferenceData(); }
      catch (cause) { setError(cause instanceof Error ? cause.message : 'Admin catalogue could not be loaded'); }
    })();
  }, []);
  useEffect(() => { if (selectedId) void loadSelected(selectedId); }, [selectedId, products]);

  async function saveProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const { response, payload } = await api<Product>(`products/${selected.id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: productName.trim(), description, seoTitle, seoDescription, sourceStrategy, brandId: productBrandId || null, taxCategoryId: productTaxCategoryId || null, ...(productCategoryId ? { categoryId: productCategoryId } : {}) }),
      });
      if (!response.ok) throw new Error(payload.error?.message ?? 'Product update failed');
      setNotice('Product metadata saved. Changes to a live product return it to review.');
      await loadProducts();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Product update failed'); }
    finally { setBusy(false); }
  }

  async function saveVariant(variant: Variant, form: HTMLFormElement) {
    const data = new FormData(form);
    setBusy(true); setError(''); setNotice('');
    try {
      const { response, payload } = await api<Variant>(`products/${selectedId}/variants/${variant.id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          barcode: String(data.get('barcode') || '') || null,
          variantName: String(data.get('variantName') || '') || null,
          weightGrams: Number(data.get('weightGrams')) || null,
        }),
      });
      if (!response.ok) throw new Error(payload.error?.message ?? 'Variant update failed');
      const price = await api('products/' + selectedId + '/variants/' + variant.id + '/price', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ priceMinor: Number(data.get('priceMinor')), compareAtMinor: data.get('compareAtMinor') ? Number(data.get('compareAtMinor')) : null }),
      });
      if (!price.response.ok) throw new Error(price.payload.error?.message ?? 'Variant saved, but price submission failed');
      setNotice('Variant details saved. The price change is pending independent approval.');
      await loadSelected(selectedId);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Variant update failed'); }
    finally { setBusy(false); }
  }

  async function saveAttributeAssignments(path: string, value: string) {
    setBusy(true); setError(''); setNotice('');
    try {
      const parsed = JSON.parse(value) as unknown;
      if (!Array.isArray(parsed)) throw new Error('Attribute assignments must be a JSON array.');
      const { response, payload } = await api(path, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(parsed) });
      if (!response.ok) throw new Error(payload.error?.message ?? 'Attribute assignments could not be saved');
      setNotice('Attribute assignments saved and audited.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Attribute assignments could not be saved'); }
    finally { setBusy(false); }
  }

  function renderAttributeControl(attribute: Attribute, currentValue: string | number | boolean | undefined) {
    const name = `attribute:${attribute.id}`;
    const value = currentValue === undefined || currentValue === null ? '' : String(currentValue);
    if (attribute.dataType === 'BOOLEAN') return <label key={attribute.id}>{attribute.label}<select name={name} defaultValue={value} required={attribute.required}><option value="">Not set</option><option value="true">Yes</option><option value="false">No</option></select></label>;
    if (attribute.dataType === 'ENUM') return <label key={attribute.id}>{attribute.label}<select name={name} defaultValue={value} required={attribute.required}><option value="">Not set</option>{(attribute.values ?? []).map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}</select></label>;
    return <label key={attribute.id}>{attribute.label}<input name={name} type={attribute.dataType === 'NUMBER' ? 'number' : attribute.dataType === 'DATE' ? 'date' : 'text'} step={attribute.dataType === 'NUMBER' ? 'any' : undefined} defaultValue={value} required={attribute.required} maxLength={attribute.dataType === 'TEXT' ? 2000 : undefined} /></label>;
  }

  function assignmentsFromForm(form: HTMLFormElement, appliesTo: 'PRODUCT' | 'VARIANT') {
    const data = new FormData(form);
    return attributes.filter((attribute) => attribute.appliesTo === appliesTo).flatMap((attribute) => {
      const raw = data.get(`attribute:${attribute.id}`);
      if (raw === null || raw === '') return [];
      let value: string | number | boolean = String(raw);
      if (attribute.dataType === 'NUMBER') value = Number(raw);
      if (attribute.dataType === 'BOOLEAN') value = String(raw) === 'true';
      return [{ attributeId: attribute.id, value }];
    });
  }

  async function createAttribute(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError(''); setNotice('');
    try {
      const { response, payload } = await api<Attribute>('attributes', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: attributeCode.trim().toUpperCase(), label: attributeLabel.trim(), dataType: attributeType, appliesTo: attributeTarget, required: attributeRequired, filterable: attributeFilterable, variantDefining: false, values: attributeType === 'ENUM' ? enumOptions.split(',').map((label) => ({ code: label.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '_'), label: label.trim() })).filter((item) => item.label) : [] }),
      });
      if (!response.ok) throw new Error(payload.error?.message ?? 'Attribute creation failed');
      setAttributeCode(''); setAttributeLabel(''); setEnumOptions(''); setNotice('Attribute definition created and audited.');
      await loadReferenceData();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Attribute creation failed'); }
    finally { setBusy(false); }
  }

  async function previewCsv() {
    if (!csvFile) return;
    setBusy(true); setError(''); setNotice(''); setPreview(null);
    try {
      const csv = await csvFile.text();
      const { response, payload } = await api<ImportPreview>('imports/preview', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fileName: csvFile.name, csv }),
      });
      if (!response.ok || !payload.data) throw new Error(payload.error?.message ?? 'CSV preview failed');
      setPreview(payload.data); setNotice('Import validation saved. Review every row before committing.');
      await loadReferenceData();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'CSV preview failed'); }
    finally { setBusy(false); }
  }

  async function commitImport() {
    if (!preview?.jobId || preview.invalidProducts > 0) return;
    if (!window.confirm(`Commit ${preview.validProducts} validated products? This creates drafts and does not publish them.`)) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const { response, payload } = await api(`imports/${preview.jobId}/commit`, { method: 'POST' });
      if (!response.ok) throw new Error(payload.error?.message ?? 'Import commit failed');
      setNotice('Import committed as drafts. Price approval and publishing remain separate maker-checker steps.');
      setPreview(null); setCsvFile(null);
      await loadProducts(); await loadReferenceData();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Import commit failed'); }
    finally { setBusy(false); }
  }

  async function uploadMedia(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file || !selectedId) return;
    setBusy(true); setError(''); setNotice('');
    try {
      if (!['image/jpeg','image/png','image/webp','image/avif'].includes(file.type) || file.size > 10 * 1024 * 1024) {
        throw new Error('Choose a JPEG, PNG, WebP or AVIF image up to 10 MiB.');
      }
      const intent = await api<{ mediaId: string; uploadUrl: string; method: 'PUT'; headers: Record<string,string> }>(`products/${selectedId}/media/upload-intents`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contentType: file.type, byteSize: file.size, altText: file.name.replace(/\.[^.]+$/, '').slice(0, 300) || 'Product image', sortOrder: media.length }),
      });
      if (!intent.response.ok || !intent.payload.data) throw new Error(intent.payload.error?.message ?? 'Could not start image upload');
      const uploaded = await fetch(intent.payload.data.uploadUrl, { method: 'PUT', headers: intent.payload.data.headers, body: file });
      if (!uploaded.ok) throw new Error('Image transfer failed. The pending upload can be retried after refreshing.');
      const complete = await api(`media/${intent.payload.data.mediaId}/complete`, { method: 'POST' });
      if (!complete.response.ok) throw new Error(complete.payload.error?.message ?? 'Uploaded image did not pass server verification');
      setNotice('Image uploaded, inspected and published to product media.');
      await loadSelected(selectedId);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Image upload failed'); }
    finally { setBusy(false); event.target.value = ''; }
  }

  return <section className="admin-panel admin-product-list" aria-labelledby="catalogue-tools-heading">
    <div className="admin-list-heading"><div><p className="eyebrow">CATALOGUE AUTHORING</p><h2 id="catalogue-tools-heading">Product editor & catalogue tools</h2></div></div>
    {error && <p className="admin-error" role="alert">{error}</p>}
    {notice && <p className="admin-success" role="status">{notice}</p>}
    <div className="admin-product-form">
      <label>Product to edit
        <select value={selectedId} onChange={(event) => setSelectedId(event.target.value)}>
          <option value="">Select a product</option>
          {products.map((product) => <option key={product.id} value={product.id}>{product.productCode} · {product.name} ({product.status})</option>)}
        </select>
      </label>
    </div>
    {selected && <>
      <form className="admin-product-form" onSubmit={saveProduct}>
        <h3>Product details · {selected.productCode}</h3>
        <label>Product name<input required minLength={2} maxLength={240} value={productName} onChange={(event) => setProductName(event.target.value)} /></label>
        <div className="admin-form-row"><label>Brand<select value={productBrandId} onChange={(event) => setProductBrandId(event.target.value)}><option value="">No brand</option>{referenceData.brands.map((brand) => <option key={brand.id} value={brand.id}>{brand.name}</option>)}</select></label><label>Tax category<select value={productTaxCategoryId} onChange={(event) => setProductTaxCategoryId(event.target.value)}><option value="">No tax category</option>{referenceData.taxCategories.map((tax) => <option key={tax.id} value={tax.id}>{tax.code} · {tax.label}</option>)}</select></label><label>Primary category<select value={productCategoryId} onChange={(event) => setProductCategoryId(event.target.value)}><option value="">Keep current</option>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label></div>
        <label>Description<textarea rows={3} maxLength={12000} value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Product description" /></label>
        <div className="admin-form-row">
          <label>SEO title<input maxLength={240} value={seoTitle} onChange={(event) => setSeoTitle(event.target.value)} /></label>
          <label>Supply strategy<select value={sourceStrategy} onChange={(event) => setSourceStrategy(event.target.value)}><option value="SUPPLIER_PURCHASE">Supplier purchase</option><option value="OWN_PRODUCTION">Own production</option><option value="MIXED">Mixed</option></select></label>
        </div>
        <label>SEO description<textarea rows={2} maxLength={500} value={seoDescription} onChange={(event) => setSeoDescription(event.target.value)} /></label>
        <button className="admin-primary-button" disabled={busy}>Save product metadata</button>
      </form>
      <h3>Product attribute assignments</h3>
      <form className="admin-product-form" onSubmit={(event) => { event.preventDefault(); void saveAttributeAssignments(`products/${selected.id}/attributes`, JSON.stringify(assignmentsFromForm(event.currentTarget, 'PRODUCT'))); }}>
        <div className="admin-form-row">{attributes.filter((attribute) => attribute.appliesTo === 'PRODUCT').map((attribute) => renderAttributeControl(attribute, selected.attributes?.find((item) => item.attributeId === attribute.id)?.value))}</div>
        <button className="admin-secondary-button" disabled={busy}>Save product attributes</button>
      </form>
      <h3>Variants & pricing</h3>
      {variants.length === 0 ? <p>No variants found for this product.</p> : variants.map((variant) => <form className="admin-product-form" key={variant.id} onSubmit={(event) => { event.preventDefault(); void saveVariant(variant, event.currentTarget); }}>
        <strong>{variant.sku} <small>SKU is immutable</small></strong>
        <div className="admin-form-row">
          <label>Variant name<input name="variantName" defaultValue={variant.variantName ?? ''} maxLength={120} /></label>
          <label>Barcode<input name="barcode" defaultValue={variant.barcode ?? ''} minLength={4} maxLength={64} /></label>
          <label>Weight (g)<input name="weightGrams" type="number" min="1" max="50000" defaultValue={variant.weightGrams ?? ''} /></label>
        </div>
        <div className="admin-form-row">
          <label>New price (paise)<input name="priceMinor" type="number" min="1" step="1" defaultValue={variant.currentPrice?.priceMinor ?? ''} required /></label>
          <label>Compare-at (paise)<input name="compareAtMinor" type="number" min="1" step="1" defaultValue={variant.currentPrice?.compareAtMinor ?? ''} /></label>
        </div>
        <fieldset className="admin-form-row"><legend>Variant attributes</legend>{attributes.filter((attribute) => attribute.appliesTo === 'VARIANT').map((attribute) => renderAttributeControl(attribute, variant.attributes?.find((item) => item.attributeId === attribute.id)?.value))}</fieldset>
        <button className="admin-secondary-button" type="button" disabled={busy} onClick={(event) => { const form = event.currentTarget.form; if (form) void saveAttributeAssignments(`products/${selectedId}/variants/${variant.id}/attributes`, JSON.stringify(assignmentsFromForm(form, 'VARIANT'))); }}>Save variant attributes</button>
        <button className="admin-secondary-button" disabled={busy}>Save variant & submit price for approval</button>
      </form>)}
      <h3>Product media</h3>
      <label>Upload product image (JPEG, PNG, WebP or AVIF; max 10 MiB)
        <input type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={(event) => void uploadMedia(event)} disabled={busy} />
      </label>
      {media.length ? <div className="admin-grid">{media.map((item) => <form className="admin-product-form" key={item.id} onSubmit={(event) => { event.preventDefault(); const data = new FormData(event.currentTarget); void (async () => { setBusy(true); setError(''); try { const result = await api(`media/${item.id}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ altText: String(data.get('altText')), sortOrder: Number(data.get('sortOrder')), focalPoint: { x: Number(data.get('focalX')), y: Number(data.get('focalY')) } }) }); if (!result.response.ok) throw new Error(result.payload.error?.message ?? 'Media update failed'); setNotice('Media metadata and ordering saved and audited.'); await loadSelected(selectedId); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Media update failed'); } finally { setBusy(false); } })(); }}>
        <strong>{item.uploadStatus} · {Math.round(item.byteSize / 1024)} KiB</strong>
        <label>Alt text<input name="altText" defaultValue={item.altText} minLength={3} maxLength={300} required /></label>
        <div className="admin-form-row"><label>Sort order<input name="sortOrder" type="number" min="0" max="1000" defaultValue={item.sortOrder} required /></label><label>Focal X (0–1)<input name="focalX" type="number" min="0" max="1" step="0.01" defaultValue={item.focalPoint?.x ?? 0.5} required /></label><label>Focal Y (0–1)<input name="focalY" type="number" min="0" max="1" step="0.01" defaultValue={item.focalPoint?.y ?? 0.5} required /></label></div>
        <div className="admin-form-row"><button className="admin-secondary-button" disabled={busy || item.uploadStatus !== 'UPLOADED'}>Save media settings</button><button className="admin-secondary-button" type="button" disabled={busy} onClick={() => void (async () => { setBusy(true); setError(''); try { const result = await api(`media/${item.id}`, { method: 'DELETE' }); if (!result.response.ok) throw new Error(result.payload.error?.message ?? 'Media deletion failed'); setNotice('Media archived and deletion audited.'); await loadSelected(selectedId); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Media deletion failed'); } finally { setBusy(false); } })()}>Remove</button></div>
      </form>)}</div> : <p>No product images uploaded yet.</p>}
      <p className="admin-hint">Uploads use short-lived signed URLs. The API verifies object type and byte size before making media public; every step is audited.</p>
    </>}
    <div className="admin-grid">
      <section>
        <h3>Product attributes</h3>
        {attributes.length ? <ul>{attributes.map((item) => <li key={item.id}>{item.label} · {item.code} · {item.dataType} · {item.appliesTo}{item.required ? ' · required' : ''}</li>)}</ul> : <p>No active attribute definitions.</p>}
        <form className="admin-product-form" onSubmit={createAttribute}>
          <label>Attribute code<input required minLength={2} maxLength={64} value={attributeCode} onChange={(event) => setAttributeCode(event.target.value)} placeholder="FABRIC_TYPE" /></label>
          <label>Label<input required minLength={2} maxLength={120} value={attributeLabel} onChange={(event) => setAttributeLabel(event.target.value)} placeholder="Fabric type" /></label>
          <div className="admin-form-row">
            <label>Value type<select value={attributeType} onChange={(event) => setAttributeType(event.target.value)}><option>TEXT</option><option>NUMBER</option><option>BOOLEAN</option><option>DATE</option><option>ENUM</option></select></label>
            <label>Applies to<select value={attributeTarget} onChange={(event) => setAttributeTarget(event.target.value)}><option>PRODUCT</option><option>VARIANT</option></select></label>
          </div>
          {attributeType === 'ENUM' && <label>Options (comma separated)<input value={enumOptions} onChange={(event) => setEnumOptions(event.target.value)} placeholder="Cotton, Linen, Wool" required /></label>}
          <label><input type="checkbox" checked={attributeRequired} onChange={(event) => setAttributeRequired(event.target.checked)} /> Required</label>
          <label><input type="checkbox" checked={attributeFilterable} onChange={(event) => setAttributeFilterable(event.target.checked)} /> Filterable</label>
          <button className="admin-secondary-button" disabled={busy}>Create attribute definition</button>
        </form>
        <p className="admin-hint">ENUM definitions require option values; add those through the API until the enum option editor is available.</p>
      </section>
      <section>
        <h3>CSV bulk import</h3>
        <p>Upload a CSV using the catalogue import template. Preview validates the complete file and stores row-level errors before any products are created.</p>
        <label>CSV file<input type="file" accept=".csv,text/csv" onChange={(event) => { setCsvFile(event.target.files?.[0] ?? null); setPreview(null); }} /></label>
        <button className="admin-primary-button" type="button" disabled={!csvFile || busy} onClick={() => void previewCsv()}>Validate & preview CSV</button>
        {preview && <div>
          <p><strong>{preview.totalProducts} products</strong> · {preview.validProducts} valid · {preview.invalidProducts} invalid · {preview.status}</p>
          <div className="admin-table-wrap"><table><thead><tr><th>CSV row</th><th>Product code</th><th>Validation</th></tr></thead><tbody>
            {preview.products.map((item) => <tr key={item.firstCsvRow}><td>{item.firstCsvRow}</td><td>{item.productCode}</td><td>{item.errors.length ? item.errors.join('; ') : 'Valid'}</td></tr>)}
          </tbody></table></div>
          <button className="admin-primary-button" type="button" disabled={busy || preview.invalidProducts > 0 || preview.validProducts === 0} onClick={() => void commitImport()}>Commit validated products as drafts</button>
        </div>}
        <h4>Recent import jobs</h4>
        {importJobs.length ? <ul>{importJobs.map((job) => <li key={job.id}>{job.fileName} · {job.status} · {job.validProducts}/{job.totalProducts} valid</li>)}</ul> : <p>No import jobs yet.</p>}
      </section>
    </div>
  </section>;
}
