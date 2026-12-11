'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';

type PrivacyRequest = { requestNumber: string; requestType: string; status: string; verificationStatus: string; receivedAt: string; resolvedAt: string | null };
type ConsentPurpose = 'MARKETING_EMAIL' | 'MARKETING_SMS' | 'MARKETING_WHATSAPP' | 'PERSONALIZATION' | 'ANALYTICS';
type ConsentChannel = 'EMAIL' | 'SMS' | 'WHATSAPP' | 'WEB';
type ConsentRecord = { purpose: ConsentPurpose; channel: ConsentChannel; decision: 'GRANTED' | 'DENIED' | 'WITHDRAWN'; policyVersion: string; updatedAt: string };
type ConsentOption = { purpose: ConsentPurpose; channel: ConsentChannel; title: string; description: string };
type Envelope<T> = { data?: T; error?: { message?: string } };

const CONSENT_OPTIONS: ConsentOption[] = [
  { purpose: 'MARKETING_EMAIL', channel: 'EMAIL', title: 'Email offers', description: 'Product news, launches and promotional offers by email.' },
  { purpose: 'MARKETING_SMS', channel: 'SMS', title: 'SMS offers', description: 'Promotional messages by text. Transactional order messages are separate.' },
  { purpose: 'MARKETING_WHATSAPP', channel: 'WHATSAPP', title: 'WhatsApp offers', description: 'Promotional messages on WhatsApp. Order updates are separate.' },
  { purpose: 'PERSONALIZATION', channel: 'WEB', title: 'Personalised experience', description: 'Use optional preference signals to tailor product discovery on the website.' },
  { purpose: 'ANALYTICS', channel: 'WEB', title: 'Website analytics', description: 'Optional usage measurement to understand and improve the store.' },
];

const CONSENT_POLICY_VERSION = process.env.NEXT_PUBLIC_CUSTOMER_CONSENT_POLICY_VERSION?.trim() ?? '';

export function PrivacyPreferencesClient() {
  const router = useRouter();
  const [items, setItems] = useState<PrivacyRequest[]>([]);
  const [consents, setConsents] = useState<ConsentRecord[]>([]);
  const [requestType, setRequestType] = useState('ACCESS');
  const [details, setDetails] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [savingPurpose, setSavingPurpose] = useState<ConsentPurpose | null>(null);
  const [message, setMessage] = useState('');
  const [consentMessage, setConsentMessage] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const session = await fetch('/api/auth/session', { cache: 'no-store' });
      const auth = await session.json() as { authenticated: boolean };
      if (!auth.authenticated) { router.replace('/account'); return; }
      const [requestResponse, consentResponse] = await Promise.all([
        fetch('/api/privacy/requests', { cache: 'no-store' }),
        fetch('/api/customer/consent', { cache: 'no-store' }),
      ]);
      const requestPayload = await requestResponse.json() as Envelope<PrivacyRequest[]>;
      if (!requestResponse.ok) throw new Error(requestPayload.error?.message ?? 'Privacy request history is unavailable.');
      setItems(requestPayload.data ?? []);
      const consentPayload = await consentResponse.json() as Envelope<ConsentRecord[]>;
      if (!consentResponse.ok) throw new Error(consentPayload.error?.message ?? 'Consent preferences are unavailable.');
      setConsents(consentPayload.data ?? []);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not load privacy preferences.');
    } finally { setLoading(false); }
  }, [router]);

  useEffect(() => { void load(); }, [load]);

  function currentDecision(option: ConsentOption) {
    return consents.find((item) => item.purpose === option.purpose && item.channel === option.channel)?.decision;
  }

  async function saveConsent(option: ConsentOption, enabled: boolean) {
    if (!CONSENT_POLICY_VERSION) {
      setConsentMessage('Consent settings are temporarily read-only because the approved notice version has not been configured.');
      return;
    }
    setSavingPurpose(option.purpose);
    setConsentMessage('');
    try {
      const previous = currentDecision(option);
      const decision = enabled ? 'GRANTED' : previous === 'GRANTED' ? 'WITHDRAWN' : 'DENIED';
      const response = await fetch('/api/customer/consent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          purpose: option.purpose,
          channel: option.channel,
          decision,
          policyVersion: CONSENT_POLICY_VERSION,
          evidence: { interfaceVersion: 'privacy-preferences-v1' },
        }),
        cache: 'no-store',
      });
      const payload = await response.json() as Envelope<ConsentRecord>;
      if (!response.ok || !payload.data) throw new Error(payload.error?.message ?? 'This preference could not be saved.');
      setConsents((existing) => [
        ...existing.filter((item) => !(item.purpose === option.purpose && item.channel === option.channel)),
        payload.data!,
      ]);
      setConsentMessage(enabled ? `${option.title} enabled. Your choice has been recorded.` : `${option.title} disabled. Your withdrawal has been recorded.`);
    } catch (error) {
      setConsentMessage(error instanceof Error ? error.message : 'This preference could not be saved.');
    } finally { setSavingPurpose(null); }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setMessage('');
    try {
      const response = await fetch('/api/privacy/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestType, details: details.trim() || undefined }),
      });
      const payload = await response.json() as Envelope<PrivacyRequest>;
      if (!response.ok) throw new Error(payload.error?.message ?? 'Your request could not be submitted.');
      setMessage(`Request ${payload.data?.requestNumber ?? ''} was received. Keep this reference for follow-up.`);
      setDetails('');
      await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Your request could not be submitted.');
    } finally { setSubmitting(false); }
  }

  return <section className="policy-page">
    <h2>Marketing and personalisation choices</h2>
    <p>These optional choices are separate from essential account, checkout and order-service messages. Turning a choice off records a withdrawal; it does not cancel messages already sent.</p>
    {!CONSENT_POLICY_VERSION && <p className="admin-hint" role="status">Your saved choices are visible, but changes are paused until the business configures an approved consent notice version.</p>}
    {consentMessage && <p role="status">{consentMessage}</p>}
    {loading ? <p>Loading your saved choices…</p> : (
      <div className="account-form">
        {CONSENT_OPTIONS.map((option) => {
          const decision = currentDecision(option);
          const enabled = decision === 'GRANTED';
          return <div key={option.purpose}>
            <label htmlFor={`consent-${option.purpose}`}><strong>{option.title}</strong></label>
            <p>{option.description}</p>
            <select
              id={`consent-${option.purpose}`}
              value={enabled ? 'on' : 'off'}
              disabled={!CONSENT_POLICY_VERSION || savingPurpose !== null}
              onChange={(event) => void saveConsent(option, event.target.value === 'on')}
            >
              <option value="off">Off</option>
              <option value="on">On</option>
            </select>
            <small>Current record: {decision ?? 'No choice recorded'}{consents.find((item) => item.purpose === option.purpose && item.channel === option.channel)?.updatedAt ? ` · Updated ${new Date(consents.find((item) => item.purpose === option.purpose && item.channel === option.channel)!.updatedAt).toLocaleDateString('en-IN')}` : ''}</small>
          </div>;
        })}
      </div>
    )}
    <h2>Submit a privacy request</h2>
    <p>Sign in to submit and track a request associated with your account. Do not include passwords, OTPs, payment credentials or unnecessary identity documents.</p>
    <form onSubmit={submit} className="account-form">
      <label htmlFor="privacy-request-type">Request type</label>
      <select id="privacy-request-type" value={requestType} onChange={(event) => setRequestType(event.target.value)}>
        <option value="ACCESS">Access / summary of personal data</option>
        <option value="CORRECTION">Correction or update</option>
        <option value="ERASURE">Erasure where applicable</option>
        <option value="CONSENT_WITHDRAWAL">Consent withdrawal</option>
        <option value="GRIEVANCE">Privacy grievance</option>
        <option value="NOMINATION">Nomination</option>
      </select>
      <label htmlFor="privacy-request-details">Details (optional)</label>
      <textarea id="privacy-request-details" maxLength={2000} rows={4} value={details} onChange={(event) => setDetails(event.target.value)} placeholder="Describe the request without adding sensitive credentials." />
      <button type="submit" disabled={submitting}>{submitting ? 'Submitting…' : 'Submit request'}</button>
    </form>
    {message && <p role="status">{message}</p>}
    <h2>Your requests</h2>
    {loading ? <p>Loading request history…</p> : items.length === 0 ? <p>No privacy requests have been submitted.</p> : <ul>{items.map((item) => <li key={item.requestNumber}><strong>{item.requestNumber}</strong> · {item.requestType} · {item.status} ({item.verificationStatus})</li>)}</ul>}
  </section>;
}
