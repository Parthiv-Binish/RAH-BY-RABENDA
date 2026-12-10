import { resolve } from 'node:path';
import dotenv from 'dotenv';
import { Pool } from 'pg';
import { databaseEnvironment } from '../infrastructure/database/environment.js';
import { resolveMigrationConnectionString } from '../infrastructure/database/connection.js';

dotenv.config({ path: resolve(process.cwd(), '../../.env') });

const RESOURCE_ID = process.env.OGD_PINCODE_RESOURCE_ID;
const API_KEY = process.env.DATAGOVINDIA_API_KEY;
const PAGE_SIZE = 1000;
const API_BASE = 'https://api.data.gov.in/resource';

if (!RESOURCE_ID) {\n  throw new Error('OGD_PINCODE_RESOURCE_ID is required. Confirm the current resource UUID on the official OGD resource page.');\n}\nif (!API_KEY) {
  throw new Error('DATAGOVINDIA_API_KEY is required. Obtain an API key from data.gov.in; never commit it.');
}

type OgdRecord = Record<string, unknown>;
type PostalRow = {
  pincode: string;
  officeName: string;
  stateName: string;
  districtName: string;
  officeType: string;
  delivery: string;
};

function textValue(value: unknown): string {
  return typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
}

function normalize(value: string): string {
  return value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function codeFor(value: string): string {
  return normalize(value).replace(/\s+/g, '-').slice(0, 100) || 'unknown';
}

function mapOfficeType(value: string): 'HEAD' | 'SUB' | 'BRANCH' {
  const v = normalize(value);
  if (v === 'ho' || v.includes('head')) return 'HEAD';
  if (v === 'so' || v.includes('sub')) return 'SUB';
  return 'BRANCH';
}

function mapDelivery(value: string): 'DELIVERY' | 'NON_DELIVERY' | 'UNKNOWN' {
  const v = normalize(value);
  if (v === 'delivery' || v === 'yes' || v === 'true') return 'DELIVERY';
  if (v === 'non delivery' || v === 'non-delivery' || v === 'no' || v === 'false') return 'NON_DELIVERY';
  return 'UNKNOWN';
}

function mapRecord(record: OgdRecord): PostalRow | null {
  const pincode = textValue(record.pincode ?? record.pin_code ?? record.pincode_no);
  const officeName = textValue(record.officename ?? record.office_name);
  const stateName = textValue(record.statename ?? record.state_name);
  const districtName = textValue(record.district ?? record.districtname ?? record.district_name);
  if (!/^[1-9][0-9]{5}$/.test(pincode) || !officeName || !stateName || !districtName) return null;
  return {
    pincode,
    officeName,
    stateName,
    districtName,
    officeType: mapOfficeType(textValue(record.officetype ?? record.office_type)),
    delivery: mapDelivery(textValue(record.delivery ?? record.delivery_status)),
  };
}

async function fetchPage(offset: number): Promise<{ records: OgdRecord[]; total: number }> {
  const url = new URL(`${API_BASE}/${RESOURCE_ID}`);
  url.searchParams.set('api-key', API_KEY);
  url.searchParams.set('format', 'json');
  url.searchParams.set('limit', String(PAGE_SIZE));
  url.searchParams.set('offset', String(offset));
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000), headers: { accept: 'application/json' } });
  if (!response.ok) throw new Error(`OGD returned HTTP ${response.status} at offset ${offset}`);
  const payload: unknown = await response.json();
  if (!payload || typeof payload !== 'object') throw new Error('OGD returned an invalid JSON payload');
  const body = payload as { records?: unknown; total?: unknown };
  if (!Array.isArray(body.records)) throw new Error('OGD response has no records array; verify the resource ID and API access');
  const total = Number(body.total);
  return { records: body.records as OgdRecord[], total: Number.isFinite(total) ? total : offset + body.records.length };
}

const pool = new Pool({
  connectionString: resolveMigrationConnectionString({
    DATABASE_URL_UNPOOLED: databaseEnvironment.DATABASE_URL_UNPOOLED,
    DATABASE_URL: databaseEnvironment.DATABASE_URL,
  }),
  max: 2,
  connectionTimeoutMillis: 15_000,
  application_name: 'rah-postal-master-import',
  ...(databaseEnvironment.DATABASE_SSL ? { ssl: { rejectUnauthorized: true } } : {}),
});

const upsertBatchSql = `
WITH input AS (
  SELECT * FROM jsonb_to_recordset($1::jsonb) AS x(
    pincode text, office_name text, state_name text, state_key text,
    district_name text, district_code text, office_type text, delivery_status text
  )
),
state_match AS (
  SELECT i.*, s.id AS state_id
  FROM input i
  JOIN public.states s ON lower(regexp_replace(trim(s.name), '[^a-zA-Z0-9]+', '', 'g')) = i.state_key
  JOIN public.countries c ON c.id = s.country_id AND c.iso2 = 'IN' AND c.active = true
  WHERE s.active = true
),
district_upsert AS (
  INSERT INTO public.districts (state_id, code, name, active)
  SELECT DISTINCT state_id, district_code, district_name, true FROM state_match
  ON CONFLICT (state_id, code) DO UPDATE SET name = EXCLUDED.name, active = true
  RETURNING id, state_id, code
),
postal_upsert AS (
  INSERT INTO public.postal_codes (country_id, code, active, source_name, source_verified_at)
  SELECT DISTINCT c.id, sm.pincode, true, 'data.gov.in: All India Pincode Directory till last month', now()
  FROM state_match sm
  JOIN public.states s ON s.id = sm.state_id
  JOIN public.countries c ON c.id = s.country_id
  ON CONFLICT (country_id, code) DO UPDATE
    SET active = true, source_name = EXCLUDED.source_name, source_verified_at = EXCLUDED.source_verified_at
  RETURNING id, code
),
office_upsert AS (
  INSERT INTO public.post_offices (postal_code_id, district_id, city_id, name, office_type, delivery_status, active)
  SELECT DISTINCT p.id, d.id, NULL, sm.office_name, sm.office_type, sm.delivery_status, true
  FROM state_match sm
  JOIN district_upsert d ON d.state_id = sm.state_id AND d.code = sm.district_code
  JOIN postal_upsert p ON p.code = sm.pincode
  ON CONFLICT (postal_code_id, district_id, name) DO UPDATE
    SET office_type = EXCLUDED.office_type, delivery_status = EXCLUDED.delivery_status, active = true
  RETURNING id
)
SELECT
  (SELECT count(*)::int FROM input) AS received,
  (SELECT count(*)::int FROM state_match) AS state_matched,
  (SELECT count(*)::int FROM district_upsert) AS districts_written,
  (SELECT count(*)::int FROM postal_upsert) AS postal_codes_written,
  (SELECT count(*)::int FROM office_upsert) AS offices_written
`;

async function main(): Promise<void> {
  let offset = 0;
  let total = Number.POSITIVE_INFINITY;
  let sourceRows = 0;
  let validRows = 0;
  let importedRows = 0;
  let unmappedRows = 0;
  const client = await pool.connect();
  try {
    while (offset < total) {
      const page = await fetchPage(offset);
      total = page.total;
      if (page.records.length === 0) break;
      sourceRows += page.records.length;
      const mapped = page.records.map(mapRecord).filter((row): row is PostalRow => row !== null);
      validRows += mapped.length;
      const rows = mapped.map((row) => ({
        pincode: row.pincode,
        office_name: row.officeName,
        state_name: row.stateName,
        state_key: normalize(row.stateName).replace(/[^a-z0-9]/g, ''),
        district_name: row.districtName,
        district_code: codeFor(row.districtName),
        office_type: row.officeType,
        delivery_status: row.delivery,
      }));
      if (rows.length) {
        await client.query('BEGIN');
        try {
          const result = await client.query<{ received: number; state_matched: number; offices_written: number }>(
            upsertBatchSql, [JSON.stringify(rows)],
          );
          const counts = result.rows[0];
          if (!counts) throw new Error('Postal import batch returned no counts');
          importedRows += Number(counts.offices_written);
          unmappedRows += Number(counts.received) - Number(counts.state_matched);
          await client.query('COMMIT');
        } catch (error) {
          await client.query('ROLLBACK').catch(() => undefined);
          throw error;
        }
      }
      offset += page.records.length;
      process.stdout.write(`Fetched ${Math.min(offset, total)}/${total}; valid ${validRows}; offices upserted ${importedRows}; unmatched state rows ${unmappedRows}\n`);
    }
    if (sourceRows === 0 || validRows === 0) throw new Error('No usable postal records were received; database was not populated.');
    if (unmappedRows > 0) {
      throw new Error(`${unmappedRows} source rows could not match the existing India state master. Review source state spellings before considering the import complete; rerunning is safe.`);
    }
    process.stdout.write(`Postal master import finished: ${sourceRows} source rows, ${validRows} valid rows, ${importedRows} office upserts.\n`);
  } finally {
    client.release();
    await pool.end();
  }
}

await main();
