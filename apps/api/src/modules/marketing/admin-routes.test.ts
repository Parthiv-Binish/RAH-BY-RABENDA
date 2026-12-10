import { describe, expect, it } from 'vitest';
import { campaignNoteSchema, campaignSchema } from './admin-routes.js';

const draft = {
  code: 'WINTER_2026',
  name: 'Winter collection announcement',
  channel: 'EMAIL',
  templateId: '11111111-1111-4111-8111-111111111111',
  segmentId: '22222222-2222-4222-8222-222222222222',
  timezone: 'Asia/Kolkata',
  scheduledAt: '2026-12-20T10:00:00+05:30',
};

describe('marketing campaign authoring schema', () => {
  it('accepts a bounded campaign draft with an explicit future schedule', () => {
    expect(campaignSchema.safeParse(draft).success).toBe(true);
  });

  it('normalizes campaign codes and rejects invalid channel/template identifiers', () => {
    const result = campaignSchema.safeParse({ ...draft, code: 'winter-2026', channel: 'TELEGRAM' });
    expect(result.success).toBe(false);
    expect(campaignSchema.safeParse({ ...draft, templateId: 'invalid' }).success).toBe(false);
  });

  it('rejects unknown fields and invalid timezones', () => {
    expect(campaignSchema.safeParse({ ...draft, providerApiKey: 'must-not-be-accepted' }).success).toBe(false);
    expect(campaignSchema.safeParse({ ...draft, timezone: '' }).success).toBe(false);
  });

  it('requires an auditable transition note', () => {
    expect(campaignNoteSchema.safeParse({ note: 'Approved after audience and template review.' }).success).toBe(true);
    expect(campaignNoteSchema.safeParse({ note: 'ok' }).success).toBe(false);
  });
});
