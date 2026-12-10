import Fastify from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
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

const marketingApps: ReturnType<typeof Fastify>[] = [];
afterEach(async () => { await Promise.all(marketingApps.splice(0).map((app) => app.close())); });

describe('marketing audience preview access', () => {
  it('requires authenticated staff before audience membership or consent data is queried', async () => {
    const app = Fastify();
    marketingApps.push(app);
    app.decorateRequest('identity', null);
    const { marketingAdminRoutes } = await import('./admin-routes.js');
    app.register(marketingAdminRoutes, { database: null, prefix: '/admin/marketing' });
    const response = await app.inject({
      method: 'GET',
      url: '/admin/marketing/campaigns/11111111-1111-4111-8111-111111111111/audience-preview',
    });
    expect(response.statusCode).toBe(401);
    expect(response.json()).toMatchObject({ error: { code: 'UNAUTHENTICATED' } });
  });
});
