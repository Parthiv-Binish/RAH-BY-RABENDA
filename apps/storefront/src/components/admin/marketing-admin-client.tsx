'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';

type Template = { id: string; code: string; channel: 'EMAIL' | 'SMS' | 'WHATSAPP' | 'PUSH'; locale: string; version: number; subject: string | null };
type Segment = { id: string; code: string; name: string; description: string | null; version: number; memberCount: number };
type Campaign = { id: string; code: string; name: string; channel: string; status: string; timezone: string; scheduledAt: string; segmentName: string | null; templateCode: string; createdBy: string; approvedBy: string | null };
type AudiencePreview = { campaignId: string; channel: string; consentPurpose: string | null; segmentActive: boolean; audienceCount: number; consentedCount: number; suppressedCount: number; previewOnly: true; deliveryEnabled: false };
type Envelope<T> = { data?: T; error?: { code?: string; message?: string } };

function formatDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
}

export function MarketingAdminClient() {
  const router = useRouter();
  const [templates, setTemplates] = useState<Template[]>([]);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [audiencePreviews, setAudiencePreviews] = useState<Record<string, AudiencePreview>>({});
  const [segments, setSegments] = useState<Segment[]>([]);
  const [channel, setChannel] = useState<Template['channel']>('EMAIL');
  const [templateId, setTemplateId] = useState('');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [segmentId, setSegmentId] = useState('');
  const [scheduledAt, setScheduledAt] = useState('');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const channelTemplates = useMemo(() => templates.filter((item) => item.channel === channel), [templates, channel]);

  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const session = await fetch('/api/auth/session', { cache: 'no-store' });
      const auth = await session.json() as { authenticated?: boolean };
      if (!auth.authenticated) { router.replace('/admin/login'); return; }
      const [templateResponse, campaignResponse, segmentResponse] = await Promise.all([
        fetch('/api/admin/marketing/templates', { cache: 'no-store' }),
        fetch('/api/admin/marketing/campaigns', { cache: 'no-store' }),
        fetch('/api/admin/marketing/segments', { cache: 'no-store' }),
      ]);
      const t = await templateResponse.json() as Envelope<Template[]>;
      const c = await campaignResponse.json() as Envelope<Campaign[]>;
      const s = await segmentResponse.json() as Envelope<Segment[]>;
      if (templateResponse.status === 401 || campaignResponse.status === 401) { router.replace('/admin/login'); return; }
      if (!templateResponse.ok) throw new Error(t.error?.message ?? 'Approved templates are unavailable.');
      if (!campaignResponse.ok) throw new Error(c.error?.message ?? 'Campaign workspace is unavailable.');
      if (!segmentResponse.ok) throw new Error(s.error?.message ?? 'Customer segment directory is unavailable.');
      setTemplates(t.data ?? []); setCampaigns(c.data ?? []); setSegments(s.data ?? []);
      const firstTemplate = (t.data ?? []).find((item) => item.channel === channel);
      if (firstTemplate && !templateId) setTemplateId(firstTemplate.id);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Could not load campaign workspace.'); }
    finally { setLoading(false); }
  }, [router, channel, templateId]);

  useEffect(() => { void load(); }, [load]);

  async function createDraft(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy('create'); setError(''); setMessage('');
    const date = new Date(scheduledAt);
    if (!scheduledAt || Number.isNaN(date.getTime()) || date.getTime() <= Date.now()) {
      setError('Choose a future campaign schedule.'); setBusy(''); return;
    }
    try {
      const response = await fetch('/api/admin/marketing/campaigns', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: code.trim().toUpperCase(), name: name.trim(), channel, templateId, segmentId: segmentId.trim() || null, timezone, scheduledAt: date.toISOString() }),
      });
      const payload = await response.json() as Envelope<{ id: string }>;
      if (!response.ok) throw new Error(payload.error?.message ?? 'Campaign draft could not be created.');
      setCode(''); setName(''); setSegmentId(''); setMessage('Campaign draft created. It cannot send until independently approved and a provider worker is configured.');
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Campaign draft failed.'); }
    finally { setBusy(''); }
  }

  async function previewAudience(item: Campaign) {
    setBusy('preview:' + item.id); setError(''); setMessage('');
    try {
      const response = await fetch('/api/admin/marketing/campaigns/' + item.id + '/audience-preview', { cache: 'no-store' });
      const payload = await response.json() as Envelope<AudiencePreview>;
      if (!response.ok || !payload.data) throw new Error(payload.error?.message ?? 'Audience preview is unavailable.');
      setAudiencePreviews(state => ({ ...state, [item.id]: payload.data! }));
      setMessage('Audience preview calculated from current segment membership and latest channel consent. No messages were sent.');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Audience preview failed.'); }
    finally { setBusy(''); }
  }

  async function transition(item: Campaign, action: 'submit' | 'approve' | 'pause') {
    const note = window.prompt(action === 'approve' ? 'Approval reason (min 10 characters):' : action === 'pause' ? 'Pause reason (min 10 characters):' : 'Submission note (min 10 characters):');
    if (!note || note.trim().length < 10) return;
    setBusy(item.id); setError(''); setMessage('');
    try {
      const response = await fetch('/api/admin/marketing/campaigns/' + item.id + '/' + action, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ note: note.trim() }),
      });
      const payload = await response.json() as Envelope<unknown>;
      if (!response.ok) throw new Error(payload.error?.message ?? 'Campaign transition failed.');
      setMessage('Campaign workflow transition recorded. No messages were sent.'); await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Campaign transition failed.'); }
    finally { setBusy(''); }
  }

  return <div className="admin-content">
    <div className="admin-title-row">
      <div><p className="eyebrow">CUSTOMER ENGAGEMENT</p><h1>Marketing campaigns</h1><p>Draft, submit and independently approve consent-aware campaign schedules. Outbound delivery is not enabled here.</p></div>
      <button className="admin-secondary-button" type="button" onClick={() => void load()} disabled={loading}>Refresh</button>
    </div>
    {error && <p className="admin-error" role="alert">{error}</p>}
    {message && <p className="admin-hint" role="status">{message}</p>}
    <section className="admin-panel">
      <p className="eyebrow">CAMPAIGN AUTHORING</p><h2>Create draft schedule</h2>
      <form className="admin-product-form" onSubmit={createDraft}>
        <label>Campaign code<input required minLength={2} maxLength={40} value={code} onChange={(event) => setCode(event.target.value)} placeholder="WINTER_2026" /></label>
        <label>Campaign name<input required minLength={2} maxLength={160} value={name} onChange={(event) => setName(event.target.value)} /></label>
        <label>Channel<select value={channel} onChange={(event) => { setChannel(event.target.value as Template['channel']); setTemplateId(''); }}><option value="EMAIL">Email</option><option value="SMS">SMS</option><option value="WHATSAPP">WhatsApp</option><option value="PUSH">Push</option></select></label>
        <label>Approved template<select required value={templateId} onChange={(event) => setTemplateId(event.target.value)}><option value="">Choose an approved template</option>{channelTemplates.map((item) => <option key={item.id} value={item.id}>{item.code} · {item.locale} · v{item.version}</option>)}</select></label>
        <label>Customer segment (optional)<select value={segmentId} onChange={(event) => setSegmentId(event.target.value)}><option value="">All eligible customers</option>{segments.map((item) => <option key={item.id} value={item.id}>{item.name} · {item.memberCount} customers · v{item.version}</option>)}</select></label>
        <label>Schedule date and time<input required type="datetime-local" value={scheduledAt} onChange={(event) => setScheduledAt(event.target.value)} /></label>
        <label>Timezone<input required value={timezone} onChange={(event) => setTimezone(event.target.value)} maxLength={80} /></label>
        <button className="admin-primary-button" type="submit" disabled={busy !== '' || !templateId || channelTemplates.length === 0}>{busy === 'create' ? 'Creating…' : 'Create campaign draft'}</button>
      </form>
      <p className="admin-hint">Only active, approved templates and active segments are accepted. Drafts require a separate staff approver. No delivery worker or provider is invoked.</p>
    </section>
    <section className="admin-panel admin-product-list">
      <div className="admin-list-heading"><div><p className="eyebrow">CAMPAIGN REGISTER</p><h2>Recent campaigns</h2></div><span>{campaigns.length}</span></div>
      {loading ? <p>Loading campaigns…</p> : campaigns.length === 0 ? <p>No campaigns are available.</p> : <div className="admin-table-wrap"><table><thead><tr><th>Campaign</th><th>Channel / template</th><th>Schedule</th><th>Status</th><th>Workflow</th></tr></thead><tbody>
        {campaigns.map((item) => <tr key={item.id}>
          <td><strong>{item.name}</strong><small>{item.code}</small></td>
          <td>{item.channel}<small>{item.templateCode}</small></td>
          <td>{formatDate(item.scheduledAt)}<small>{item.timezone}</small></td>
          <td><span className="admin-status">{item.status}</span></td>
          <td>
            <button className="admin-secondary-button" type="button" disabled={busy !== ''} onClick={() => void previewAudience(item)}>{busy === 'preview:' + item.id ? 'Previewing…' : 'Preview audience'}</button>
            {audiencePreviews[item.id] && <small>{audiencePreviews[item.id]?.audienceCount ?? 0} in audience · {audiencePreviews[item.id]?.consentedCount ?? 0} consented · {audiencePreviews[item.id]?.suppressedCount ?? 0} suppressed</small>}
            <div>{item.status === 'DRAFT' ? <button className="admin-secondary-button" type="button" disabled={busy !== ''} onClick={() => void transition(item, 'submit')}>Submit</button> : item.status === 'PENDING_APPROVAL' ? <button className="admin-secondary-button" type="button" disabled={busy !== ''} onClick={() => void transition(item, 'approve')}>Approve</button> : ['SCHEDULED','ACTIVE'].includes(item.status) ? <button className="admin-secondary-button" type="button" disabled={busy !== ''} onClick={() => void transition(item, 'pause')}>Pause</button> : '—'}</div>
          </td>
        </tr>)}
      </tbody></table></div>}
    </section>
  </div>;
}
