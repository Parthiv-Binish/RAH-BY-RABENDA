import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Pool, type PoolClient } from 'pg';

const databaseUrl = process.env.DATABASE_URL;
const suite = describe.skipIf(!databaseUrl);

suite('30-day prior price interval calculation', () => {
  let pool: Pool | undefined;
  let client: PoolClient | undefined;

  beforeAll(async () => {
    pool = new Pool({ connectionString: databaseUrl, max: 1 });
    client = await pool.connect();
    await client.query(`CREATE TEMP TABLE test_price_history (
      variant_id integer NOT NULL,
      amount_minor bigint NOT NULL,
      effective_from timestamptz NOT NULL,
      effective_to timestamptz,
      approved_at timestamptz
    )`);
    await client.query(
      `INSERT INTO test_price_history (variant_id, amount_minor, effective_from, effective_to, approved_at)
       VALUES
        (1, 500, '2025-12-01T00:00:00Z', '2026-01-01T00:00:00Z', now()),
        (1, 800, '2025-12-20T00:00:00Z', '2026-01-05T00:00:00Z', now()),
        (1, 1000, '2026-01-05T00:00:00Z', '2026-01-15T00:00:00Z', now()),
        (1, 950, '2026-01-15T00:00:00Z', '2026-01-31T00:00:00Z', now()),
        (1, 900, '2026-01-31T00:00:00Z', NULL, now()),
        (1, 100, '2026-01-10T00:00:00Z', '2026-01-20T00:00:00Z', NULL)`,
    );
  });

  afterAll(async () => {
    client?.release();
    await pool?.end();
  });

  it('includes any approved price overlapping the prior 30 days, excludes earlier and unapproved prices', async () => {
    if (!client) throw new Error('Database test client was not initialized');
    const result = await client.query<{ lowest_prior_30_days_minor: string | null }>(
      `SELECT MIN(history.amount_minor)::text AS lowest_prior_30_days_minor
       FROM test_price_history history
       WHERE history.variant_id = 1
         AND history.approved_at IS NOT NULL
         AND history.effective_from < $1::timestamptz
         AND (history.effective_to IS NULL OR history.effective_to > $1::timestamptz - interval '30 days')`,
      ['2026-01-31T00:00:00Z'],
    );
    expect(result.rows[0]?.lowest_prior_30_days_minor).toBe('800');
  });
});
