'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';

type Category = { id: string; name: string; slug: string; departmentCode?: string | null };
type Product = { id: string; productCode: string; slug: string; name: string; status: string; variantCount: number; createdAt: string };
type ApiEnvelope<T> = { data?: T; error?: { code?: string; message?: string } };
type PriceApproval = { priceId: string; productId: string; productCode: string; productName: string; variantId: string; sku: string; variantName?: string | null; priceMinor: string; compareAtMinor?: string | null; submittedAt: string; makerEmployeeCode?: string | null };

export function CatalogueAdminClient() {
  const router = useRouter();
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [approvals, setApprovals] = useState<PriceApproval[]>([]);
  const [approvalBusy, setApprovalBusy] = useState<string | null>(null);
  const [productActionBusy, setProductActionBusy] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [productCode, setProductCode] = useState('');
  const [slug, setSlug] = useState('');
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [sku, setSku] = useState('');
  const [priceMinor, setPriceMinor] = useState('129900');
  const [weightGrams, setWeightGrams] = useState('250');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const sessionResponse = await fetch('/api/auth/session', { cache: 'no-store' });
      const session = await sessionResponse.json() as { authenticated: boolean };
      if (!session.authenticated) {
        router.replace('/admin/login');
        return;
      }
      const [productResponse, categoryResponse, approvalResponse] = await Promise.all([
        fetch('/api/admin/catalogue/products', { cache: 'no-store' }),
        fetch('/api/admin/catalogue/categories', { cache: 'no-store' }),
        fetch('/api/admin/catalogue/price-approvals', { cache: 'no-store' }),
      ]);
      const productPayload = await productResponse.json() as ApiEnvelope<Product[]>;
      const categoryPayload = await categoryResponse.json() as ApiEnvelope<Category[]>;
      const approvalPayload = await approvalResponse.json() as ApiEnvelope<PriceApproval[]>;
      if (productResponse.status === 401) {
        router.replace('/admin/login');
        return;
      }
      if (!productResponse.ok) {
        setError(productPayload.error?.code === 'MFA_REQUIRED'
          ? 'Your identity session does not satisfy staff MFA. Sign in using the organisation MFA policy.'
          : productPayload.error?.message ?? 'Catalogue access is not available for this staff account.');
      } else {
        setProducts(productPayload.data ?? []);
      }
      if (categoryResponse.ok) {
        const nextCategories = categoryPayload.data ?? [];
        setCategories(nextCategories);
        if (!categoryId && nextCategories[0]) setCategoryId(nextCategories[0].id);
      }
      setApprovals(approvalResponse.ok ? approvalPayload.data ?? [] : []);
    } catch {
      setError('Could not connect to the catalogue API.');
    } finally {
      setLoading(false);
    }
  }, [categoryId, router]);

  useEffect(() => { void load(); }, [load]);

  async function changeProductState(product: Product, action: 'publish' | 'archive') {
    if (action === 'archive' && !window.confirm(`Archive ${product.name}? This removes it from the active catalogue.`)) return;
    setProductActionBusy(product.id);
    setError('');
    setSuccess('');
    try {
      const response = await fetch(`/api/admin/catalogue/products/${product.id}/${action}`, { method: 'POST' });
      const result = await response.json() as ApiEnvelope<unknown>;
      if (!response.ok) {
        setError(result.error?.message ?? `Product could not be ${action === 'publish' ? 'published' : 'archived'}.`);
      } else {
        setSuccess(`${product.productCode} was ${action === 'publish' ? 'submitted for publication' : 'archived'} successfully.`);
        await load();
      }
    } catch {
      setError('Could not connect to the catalogue API.');
    } finally {
      setProductActionBusy(null);
    }
  }

  async function approvePrice(item: PriceApproval) {
    setApprovalBusy(item.priceId);
    setError('');
    setSuccess('');
    try {
      const response = await fetch(`/api/admin/catalogue/products/${item.productId}/variants/${item.variantId}/price/${item.priceId}/approve`, { method: 'POST' });
      const result = await response.json() as ApiEnvelope<unknown>;
      if (!response.ok) {
        setError(result.error?.message ?? 'Price approval could not be completed. A different authorised staff member may be required.');
      } else {
        setSuccess(`Price approval recorded for ${item.productCode} / ${item.sku}.`);
        await load();
      }
    } catch {
      setError('Could not connect to the catalogue API.');
    } finally {
      setApprovalBusy(null);
    }
  }

  async function createProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setSuccess('');
    const payload = {
      productCode: productCode.trim().toUpperCase(),
      slug: slug.trim().toLowerCase(),
      name: name.trim(),
      categoryId,
      variants: [{
        sku: sku.trim().toUpperCase(),
        priceMinor: Number(priceMinor),
        weightGrams: Number(weightGrams),
      }],
    };
    try {
      const response = await fetch('/api/admin/catalogue/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const result = await response.json() as ApiEnvelope<Product>;
      if (!response.ok) {
        setError(result.error?.message ?? 'Product could not be created.');
      } else {
        setSuccess('Product saved as DRAFT. A separate staff member must approve its price and publish it.');
        setProductCode('');
        setSlug('');
        setName('');
        setSku('');
        await load();
      }
    } catch {
      setError('Could not connect to the catalogue API.');
    } finally {
      setSaving(false);
    }
  }

  return <div className="admin-content">
    <div className="admin-title-row">
      <div><p className="eyebrow">PRODUCT OPERATIONS</p><h1>Catalogue workspace</h1><p>Create and review product records. Publishing and price approval remain separate controls.</p></div>
      <div className="admin-form-row"><Link className="admin-secondary-button" href="/admin/audit">Audit history</Link><Link className="admin-secondary-button" href="/admin/marketing">Marketing campaigns</Link><Link className="admin-secondary-button" href="/admin/finance">Finance workspace</Link><button className="admin-secondary-button" type="button" onClick={() => void load()} disabled={loading}>Refresh</button></div>
    </div>
    {error && <p className="admin-error" role="alert">{error}</p>}
    {success && <p className="admin-success" role="status">{success}</p>}
    <div className="admin-grid">
      <section className="admin-panel">
        <p className="eyebrow">NEW PRODUCT</p>
        <h2>Create a draft</h2>
        <form className="admin-product-form" onSubmit={createProduct}>
          <label>Product code<input required minLength={2} maxLength={40} value={productCode} onChange={(event) => setProductCode(event.target.value)} placeholder="RAH-TEE-001" /></label>
          <label>URL slug<input required minLength={2} maxLength={180} value={slug} onChange={(event) => setSlug(event.target.value)} placeholder="everyday-tee" /></label>
          <label>Product name<input required minLength={2} maxLength={240} value={name} onChange={(event) => setName(event.target.value)} placeholder="Everyday Tee" /></label>
          <label>Primary category<select required value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>{categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}</select></label>
          <label>Variant SKU<input required minLength={2} maxLength={64} value={sku} onChange={(event) => setSku(event.target.value)} placeholder="RAH-TEE-001-BLK-M" /></label>
          <div className="admin-form-row">
            <label>Price (paise)<input required type="number" min="1" step="1" value={priceMinor} onChange={(event) => setPriceMinor(event.target.value)} /></label>
            <label>Weight (grams)<input required type="number" min="1" max="50000" step="1" value={weightGrams} onChange={(event) => setWeightGrams(event.target.value)} /></label>
          </div>
          <button className="admin-primary-button" type="submit" disabled={saving || categories.length === 0}>{saving ? 'Saving…' : 'Create draft product'}</button>
        </form>
        <p className="admin-hint">Amounts are integer INR paise. Initial prices stay pending until a different authorised staff member approves them.</p>
      </section>
      <section className="admin-panel admin-product-list">
        <div className="admin-list-heading"><div><p className="eyebrow">PRODUCT RECORDS</p><h2>Recent catalogue</h2></div><span>{products.length} records</span></div>
        {loading ? <p>Loading catalogue…</p> : products.length === 0 ? <p>No products are available to this staff account yet.</p> : <div className="admin-table-wrap"><table><thead><tr><th>Product</th><th>Code / SKU count</th><th>Status</th><th>Workflow</th></tr></thead><tbody>
          {products.map((product) => <tr key={product.id}><td><Link href={`/admin/catalogue/${product.id}`}><strong>{product.name}</strong></Link><small>/{product.slug}</small></td><td>{product.productCode}<small>{product.variantCount} variants</small></td><td><span className={`admin-status admin-status-${product.status.toLowerCase()}`}>{product.status.replace('_',' ')}</span></td><td>{product.status === 'DRAFT' || product.status === 'IN_REVIEW' ? <button className="admin-secondary-button" type="button" disabled={productActionBusy !== null} onClick={() => void changeProductState(product, 'publish')}>{productActionBusy === product.id ? 'Working…' : 'Publish'}</button> : product.status === 'ACTIVE' ? <button className="admin-secondary-button" type="button" disabled={productActionBusy !== null} onClick={() => void changeProductState(product, 'archive')}>{productActionBusy === product.id ? 'Working…' : 'Archive'}</button> : <span>—</span>}</td></tr>)}
        </tbody></table></div>}
      </section>
    </div>
    <section className="admin-panel admin-product-list" aria-labelledby="price-approvals-heading">
      <div className="admin-list-heading">
        <div><p className="eyebrow">MAKER-CHECKER CONTROL</p><h2 id="price-approvals-heading">Pending price approvals</h2></div>
        <span>{approvals.length} pending</span>
      </div>
      {approvals.length === 0 ? <p>No pending price approvals are available to this account, or this role does not have approval permission.</p> : (
        <div className="admin-table-wrap"><table><thead><tr><th>Product / SKU</th><th>Proposed price</th><th>Submitted by</th><th>Action</th></tr></thead><tbody>
          {approvals.map((item) => <tr key={item.priceId}>
            <td><strong>{item.productName}</strong><small>{item.productCode} · {item.sku}</small></td>
            <td>₹{(Number(item.priceMinor) / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</td>
            <td>{item.makerEmployeeCode ?? 'Staff account'}</td>
            <td><button className="admin-secondary-button" type="button" disabled={approvalBusy !== null} onClick={() => void approvePrice(item)}>{approvalBusy === item.priceId ? 'Approving…' : 'Approve price'}</button></td>
          </tr>)}
        </tbody></table></div>
      )}
      <p className="admin-hint">The API enforces that the approver differs from the maker. Approval actions are audited server-side.</p>
    </section>
  </div>;
}
