'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';

type QueuePayload<T> = { data?: T; error?: { message?: string } };
type Metric = { label: string; count: number | null; detail: string };

const workspaces = [
  { href: '/admin/crm', title: 'Customer CRM', description: 'Customer 360, order and support history, consent register and audited internal notes.', group: 'CUSTOMER CARE' },
  { href: '/admin/staff', title: 'Staff & Roles', description: 'Manage provisioned staff accounts and scoped role assignments with audit history.', group: 'IDENTITY & ACCESS' },
  { href: '/admin/catalogue', title: 'Catalogue', description: 'Products, variants, pricing approvals, attributes, media and imports.', group: 'MERCHANDISING' },
  { href: '/admin/operations', title: 'Operations & inventory', description: 'Orders, stock, transfers, cycle counts, procurement, returns and fulfilment.', group: 'FULFILMENT' },
  { href: '/admin/pos', title: 'Point of sale', description: 'Store-scoped terminals, sessions and cash variance review.', group: 'RETAIL' },
  { href: '/admin/finance', title: 'Finance', description: 'Invoices, credit notes, journals and reconciliation records.', group: 'FINANCE' },
  { href: '/admin/marketing', title: 'Marketing', description: 'Campaign drafts, audience segments, approvals and consent-aware planning.', group: 'GROWTH' },
  { href: '/admin/privacy', title: 'Privacy cases', description: 'Customer privacy requests, verification, assignment and case handling.', group: 'GOVERNANCE' },
  { href: '/admin/audit', title: 'Audit history', description: 'Review redacted, permission-scoped administrative activity.', group: 'GOVERNANCE' },
  { href: '/admin/master-data', title: 'Master data', description: 'Manage controlled department reference data and review protected master records.', group: 'GOVERNANCE' },
  { href: '/admin/warehouses', title: 'Warehouse settings', description: 'Manage warehouse-scoped pickup addresses and verified post-office locations.', group: 'FULFILMENT' },
];

async function queueCount<T>(url: string): Promise<number | null> {
  try {
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) return null;
    const payload = await response.json() as QueuePayload<T[]>;
    return Array.isArray(payload.data) ? payload.data.length : null;
  } catch {
    return null;
  }
}

export function AdminHomeClient() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [metrics, setMetrics] = useState<Metric[]>([]);
  const [unavailable, setUnavailable] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setUnavailable(false);
    try {
      const sessionResponse = await fetch('/api/auth/session', { cache: 'no-store' });
      const session = await sessionResponse.json() as { authenticated?: boolean };
      if (!sessionResponse.ok || !session.authenticated) {
        router.replace('/admin/login');
        return;
      }

      const sources = [
        { label: 'Orders', url: '/api/admin/operations/orders', detail: 'Orders visible to your staff permissions' },
        { label: 'Support tickets', url: '/api/admin/operations/support/tickets', detail: 'Customer-care queue items' },
        { label: 'Shipments', url: '/api/admin/operations/shipments', detail: 'Shipment records in your scope' },
        { label: 'Returns', url: '/api/admin/operations/returns', detail: 'Return requests in your scope' },
        { label: 'Cancellations', url: '/api/admin/operations/orders/cancellations', detail: 'Cancellation requests in your scope' },
      ];
      const values = await Promise.all(sources.map(async (source) => ({
        ...source,
        count: await queueCount<unknown>(source.url),
      })));
      setMetrics(values.map(({ label, count, detail }) => ({ label, count, detail })));
      setUnavailable(values.some((item) => item.count === null));
    } catch {
      setUnavailable(true);
      setMetrics([]);
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => { void load(); }, [load]);

  return (
    <div className="admin-content">
      <div className="admin-title-row">
        <div>
          <p className="eyebrow">RAH BY RABENDA / STAFF</p>
          <h1>Workspace overview</h1>
          <p>Your starting point for the operational, merchandising and governance workspaces available to your account.</p>
        </div>
        <button className="admin-secondary-button" type="button" onClick={() => void load()} disabled={loading}>
          {loading ? 'Refreshing…' : 'Refresh overview'}
        </button>
      </div>

      <section className="admin-panel" aria-labelledby="queue-overview-title">
        <div className="admin-list-heading">
          <div><p className="eyebrow">LIVE QUEUES</p><h2 id="queue-overview-title">Operational snapshot</h2></div>
          <span>{loading ? 'Loading' : 'Current view'}</span>
        </div>
        {loading ? <p role="status">Loading permission-scoped queues…</p> : (
          <div className="admin-grid">
            {metrics.map((metric) => (
              <article className="admin-panel" key={metric.label}>
                <p className="eyebrow">{metric.label.toUpperCase()}</p>
                <p className="admin-metric-value">{metric.count === null ? '—' : metric.count}</p>
                <p>{metric.detail}</p>
              </article>
            ))}
          </div>
        )}
        {unavailable && <p className="admin-hint" role="status">One or more queues could not be read by this account or are temporarily unavailable. A dash means no count is available; it does not mean the queue is empty.</p>}
        <p className="admin-hint">Counts reflect only records returned by the APIs for your current staff permissions and scope.</p>
      </section>

      <section aria-labelledby="workspaces-title">
        <div className="admin-list-heading">
          <div><p className="eyebrow">YOUR TOOLS</p><h2 id="workspaces-title">Workspaces</h2></div>
        </div>
        <div className="admin-grid">
          {workspaces.map((workspace) => (
            <article className="admin-panel" key={workspace.href}>
              <p className="eyebrow">{workspace.group}</p>
              <h2>{workspace.title}</h2>
              <p>{workspace.description}</p>
              <Link className="admin-secondary-button" href={workspace.href}>Open workspace</Link>
            </article>
          ))}
        </div>
      </section>

      <section className="admin-panel">
        <p className="eyebrow">ACCESS & SECURITY</p>
        <h2>Staff access is enforced server-side</h2>
        <p>Workspace links do not grant permissions. Every data request and state-changing action is checked by the API against your staff identity, MFA status, role and assigned scope.</p>
        <p className="admin-hint">If a workspace is unavailable, ask an organisation administrator to review your staff access. Do not share identity-provider credentials or MFA codes.</p>
      </section>
      <p><Link className="admin-back-link" href="/">Return to storefront</Link></p>
    </div>
  );
}
