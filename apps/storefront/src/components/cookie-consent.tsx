'use client';

import { useEffect, useState } from 'react';

type Preferences = { necessary: true; analytics: boolean; personalization: boolean; marketing: boolean };
const STORAGE_KEY = 'rah-cookie-preferences-v1';
const POLICY_VERSION = '2026-12-10';
const emptyPreferences: Preferences = { necessary: true, analytics: false, personalization: false, marketing: false };

export function CookieConsent() {
  const [preferences, setPreferences] = useState<Preferences | null>(null);
  const [draft, setDraft] = useState<Preferences>(emptyPreferences);
  const [ready, setReady] = useState(false);
  const [editing, setEditing] = useState(false);
  const [receipt, setReceipt] = useState('');

  useEffect(() => {
    let active = true;
    async function restore() {
      let restored: Preferences | null = null;
      try {
        const stored = localStorage.getItem(STORAGE_KEY);
        if (stored) {
          const parsed = JSON.parse(stored) as Partial<Preferences> & { policyVersion?: string };
          if (parsed.policyVersion === POLICY_VERSION) {
            restored = { necessary: true, analytics: parsed.analytics === true, personalization: parsed.personalization === true, marketing: parsed.marketing === true };
          }
        }
      } catch { /* Keep optional choices disabled if browser storage is unavailable. */ }
      try {
        const response = await fetch(`${process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000'}/api/v1/privacy/cookie-consent`, {
          method: 'GET', credentials: 'include', cache: 'no-store',
        });
        if (response.ok) {
          const payload = await response.json() as { data?: Partial<Preferences> & { policyVersion?: string } | null };
          if (payload.data?.policyVersion === POLICY_VERSION) {
            restored = { necessary: true, analytics: payload.data.analytics === true, personalization: payload.data.personalization === true, marketing: payload.data.marketing === true };
            try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...restored, policyVersion: POLICY_VERSION })); } catch { /* Server remains source of the saved receipt. */ }
          }
        }
      } catch { /* The local preference remains usable; optional trackers are not enabled by this component. */ }
      if (!active) return;
      if (restored) {
        setPreferences(restored);
        setDraft(restored);
      }
      setReady(true);
    }
    void restore();
    return () => { active = false; };
  }, []);

  async function save(next: Preferences) {
    setPreferences(next);
    setDraft(next);
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...next, policyVersion: POLICY_VERSION, savedAt: new Date().toISOString() })); }
    catch { setReceipt('Your browser could not store this preference. Optional trackers remain disabled.'); }
    setEditing(false);
    try {
      const response = await fetch(`${process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000'}/api/v1/privacy/cookie-consent`, {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...next, policyVersion: POLICY_VERSION }),
      });
      if (!response.ok) throw new Error('Consent receipt unavailable');
      setReceipt('Your preference has been recorded.');
    } catch { setReceipt('Saved in this browser. The server receipt is pending; optional trackers remain disabled.'); }
  }

  if (!ready) return null;
  if (preferences && !editing) return <button className="cookie-settings-trigger" type="button" onClick={() => { setDraft(preferences); setEditing(true); }}>Cookie settings</button>;

  return <section className="cookie-consent" role="dialog" aria-modal="false" aria-labelledby="cookie-title">
    <div className="cookie-copy"><p className="eyebrow">YOUR PRIVACY</p><h2 id="cookie-title">Your choices matter.</h2><p>We use necessary cookies to make this site work. Optional analytics, personalization and marketing cookies stay off unless you choose to enable them.</p><a href="/cookies">Read our cookie notice</a>{receipt && <p className="cookie-receipt" role="status">{receipt}</p>}</div>
    {editing ? <div className="cookie-options">
      <label><input type="checkbox" checked={true} disabled /> Strictly necessary <small>Always active</small></label>
      <label><input type="checkbox" checked={draft.analytics} onChange={(event) => setDraft((value) => ({ ...value, analytics: event.target.checked }))} /> Analytics <small>Help us understand site usage</small></label>
      <label><input type="checkbox" checked={draft.personalization} onChange={(event) => setDraft((value) => ({ ...value, personalization: event.target.checked }))} /> Personalization <small>Remember optional preferences</small></label>
      <label><input type="checkbox" checked={draft.marketing} onChange={(event) => setDraft((value) => ({ ...value, marketing: event.target.checked }))} /> Marketing <small>Measure and tailor promotional content</small></label>
      <div className="cookie-actions"><button type="button" onClick={() => void save(draft)}>Save choices</button><button type="button" className="cookie-secondary" onClick={() => { setEditing(false); setDraft(preferences ?? emptyPreferences); }}>Cancel</button></div>
    </div> : <div className="cookie-actions"><button type="button" className="cookie-secondary" onClick={() => void save(emptyPreferences)}>Reject optional</button><button type="button" className="cookie-secondary" onClick={() => setEditing(true)}>Customize</button><button type="button" onClick={() => void save({ necessary: true, analytics: true, personalization: true, marketing: true })}>Accept all</button></div>}
  </section>;
}
