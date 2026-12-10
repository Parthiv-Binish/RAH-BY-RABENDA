'use client';

import { useEffect, useState, type FormEvent } from 'react';

type Category = { id: string; code: string; name: string; slug: string; parentId?: string | null; departmentId?: string | null; active: boolean; sortOrder: number };
type Department = { id: string; code: string; name: string };
type Envelope<T> = { data?: T; error?: { message?: string } };

async function request<T>(path: string, init?: RequestInit) {
  const response = await fetch('/api/admin/catalogue/' + path, { cache: 'no-store', ...init });
  return { response, payload: await response.json() as Envelope<T> };
}

export function CategoryManagementClient() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [parentId, setParentId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function load() {
    const [categoryResult, referenceResult] = await Promise.all([
      request<Category[]>('categories'),
      request<{ departments: Department[] }>('reference-data'),
    ]);
    if (!categoryResult.response.ok) throw new Error(categoryResult.payload.error?.message ?? 'Could not load categories');
    setCategories(categoryResult.payload.data ?? []);
    if (referenceResult.response.ok) setDepartments(referenceResult.payload.data?.departments ?? []);
  }

  useEffect(() => { void load().catch((cause) => setError(cause instanceof Error ? cause.message : 'Could not load categories')); }, []);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError(''); setNotice('');
    try {
      const { response, payload } = await request<Category>('categories', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: code.trim().toUpperCase(), name: name.trim(), slug: slug.trim().toLowerCase(), departmentId: departmentId || null, parentId: parentId || null }),
      });
      if (!response.ok) throw new Error(payload.error?.message ?? 'Category creation failed');
      setCode(''); setName(''); setSlug(''); setDepartmentId(''); setParentId('');
      setNotice('Category created and audit logged.'); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Category creation failed'); }
    finally { setBusy(false); }
  }

  async function archive(category: Category) {
    if (!window.confirm('Archive ' + category.name + '? Products and child categories must be reassigned first.')) return;
    setBusy(true); setError(''); setNotice('');
    try {
      const { response, payload } = await request<Category>('categories/' + category.id, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ active: false }),
      });
      if (!response.ok) throw new Error(payload.error?.message ?? 'Category archive failed');
      setNotice('Category archived and audit logged.'); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Category archive failed'); }
    finally { setBusy(false); }
  }

  return <section className="admin-panel admin-product-list">
    <h2>Category management</h2>
    <p>Create categories and organise them under a department or parent category. Archiving is blocked while products or active child categories reference the category.</p>
    {error && <p className="admin-error" role="alert">{error}</p>}
    {notice && <p className="admin-success" role="status">{notice}</p>}
    <form className="admin-product-form" onSubmit={create}>
      <div className="admin-form-row">
        <label>Category code<input required minLength={2} maxLength={64} value={code} onChange={(event) => setCode(event.target.value)} placeholder="WOMENS_TOPS" /></label>
        <label>Name<input required minLength={2} maxLength={120} value={name} onChange={(event) => setName(event.target.value)} /></label>
        <label>Slug<input required minLength={2} maxLength={160} value={slug} onChange={(event) => setSlug(event.target.value)} placeholder="womens-tops" /></label>
      </div>
      <div className="admin-form-row">
        <label>Department<select value={departmentId} onChange={(event) => setDepartmentId(event.target.value)}><option value="">No department</option>{departments.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Parent category<select value={parentId} onChange={(event) => setParentId(event.target.value)}><option value="">Top-level category</option>{categories.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      </div>
      <button className="admin-primary-button" disabled={busy}>Create category</button>
    </form>
    {categories.length ? <div className="admin-table-wrap"><table><thead><tr><th>Category</th><th>Code / slug</th><th>Hierarchy</th><th>Action</th></tr></thead><tbody>
      {categories.map((item) => <tr key={item.id}><td><form className="admin-product-form" onSubmit={(event) => { event.preventDefault(); const data = new FormData(event.currentTarget); setBusy(true); setError(''); void (async () => { try { const { response, payload } = await request<Category>('categories/' + item.id, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: String(data.get('name')).trim(), slug: String(data.get('slug')).trim().toLowerCase(), sortOrder: Number(data.get('sortOrder')) }) }); if (!response.ok) throw new Error(payload.error?.message ?? 'Category update failed'); setNotice('Category updated and audit logged.'); await load(); } catch (cause) { setError(cause instanceof Error ? cause.message : 'Category update failed'); } finally { setBusy(false); } })(); }}>
        <label>Name<input name="name" defaultValue={item.name} minLength={2} maxLength={120} required /></label><label>Slug<input name="slug" defaultValue={item.slug} minLength={2} maxLength={160} required /></label><label>Sort order<input name="sortOrder" type="number" min="0" max="100000" defaultValue={item.sortOrder} /></label><button className="admin-secondary-button" disabled={busy}>Save</button>
      </form></td><td>{item.code}<small>/{item.slug}</small></td><td>{item.parentId ? categories.find((parent) => parent.id === item.parentId)?.name ?? 'Parent' : 'Top level'}</td><td><button type="button" className="admin-secondary-button" disabled={busy} onClick={() => void archive(item)}>Archive</button></td></tr>)}
    </tbody></table></div> : <p>No active categories.</p>}
  </section>;
}
