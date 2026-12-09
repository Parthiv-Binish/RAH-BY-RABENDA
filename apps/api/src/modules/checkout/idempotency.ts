import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';

export type IdempotencyReplay = { replay: true; status: number; body: unknown };
export type IdempotencyClaim = { replay: false; recordId: string };
export class IdempotencyConflictError extends Error {
  constructor(message: string) { super(message); this.name = 'IdempotencyConflictError'; }
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, nested]) => [key, canonicalize(nested)]));
  }
  return value;
}

export function hashIdempotencyRequest(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(canonicalize(value))).digest('hex');
}

/** Call inside the same transaction as the business write; advisory lock serializes duplicate keys. */
export async function claimIdempotency(
  client: PoolClient,
  scope: string,
  key: string,
  request: unknown,
): Promise<IdempotencyClaim | IdempotencyReplay> {
  if (!scope || scope.length > 120 || !/^[A-Za-z0-9._:-]{8,128}$/.test(key)) throw new TypeError('Idempotency scope or key is invalid');
  const requestHash = hashIdempotencyRequest(request);
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`${scope}:${key}`]);
  const existing = await client.query<{
    id: string; request_hash: string; response_status: number | null;
    response_body: unknown; expired: boolean;
  }>(
    `SELECT id, request_hash, response_status, response_body, expires_at <= now() AS expired
     FROM public.idempotency_records WHERE scope = $1 AND idempotency_key = $2 FOR UPDATE`,
    [scope, key],
  );
  const row = existing.rows[0];
  if (row && !row.expired) {
    if (row.request_hash !== requestHash) throw new IdempotencyConflictError('Idempotency key was already used with a different request');
    if (row.response_status !== null && row.response_body !== null) {
      return { replay: true, status: row.response_status, body: row.response_body };
    }
    throw new IdempotencyConflictError('A request with this idempotency key is already in progress');
  }
  if (row?.expired) await client.query('DELETE FROM public.idempotency_records WHERE id = $1', [row.id]);
  const inserted = await client.query<{ id: string }>(
    `INSERT INTO public.idempotency_records (scope, idempotency_key, request_hash, expires_at)
     VALUES ($1,$2,$3,now() + interval '24 hours') RETURNING id`,
    [scope, key, requestHash],
  );
  if (!inserted.rows[0]) throw new Error('Could not create idempotency record');
  return { replay: false, recordId: inserted.rows[0].id };
}

export async function completeIdempotency(
  client: PoolClient,
  recordId: string,
  status: number,
  body: unknown,
): Promise<void> {
  if (!Number.isInteger(status) || status < 200 || status > 599) throw new TypeError('Idempotency response status is invalid');
  const updated = await client.query(
    `UPDATE public.idempotency_records SET response_status = $1, response_body = $2::jsonb
     WHERE id = $3 AND response_status IS NULL RETURNING id`,
    [status, JSON.stringify(body), recordId],
  );
  if (!updated.rows[0]) throw new IdempotencyConflictError('Idempotency record could not be completed');
}
