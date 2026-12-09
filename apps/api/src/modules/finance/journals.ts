import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';

export type JournalLineInput = { accountCode: string; debitMinor: number; creditMinor: number; dimensions?: Record<string, string> };
export type JournalInput = { journalNumber: string; journalDate: string; sourceType: string; sourceId: string; description: string; idempotencyKey: string; actorId: string; lines: readonly JournalLineInput[] };
export class JournalValidationError extends Error { constructor(message: string) { super(message); this.name = 'JournalValidationError'; } }

export function validateJournalLines(lines: readonly JournalLineInput[]): void {
  if (lines.length < 2) throw new JournalValidationError('A journal needs at least two lines');
  let debit = 0n;
  let credit = 0n;
  for (const line of lines) {
    if (!line.accountCode.trim()) throw new JournalValidationError('Account code is required');
    if (!Number.isSafeInteger(line.debitMinor) || !Number.isSafeInteger(line.creditMinor) || line.debitMinor < 0 || line.creditMinor < 0) {
      throw new JournalValidationError('Journal amounts must be non-negative safe integer minor units');
    }
    if ((line.debitMinor > 0) === (line.creditMinor > 0)) throw new JournalValidationError('Each journal line must be either a debit or a credit');
    debit += BigInt(line.debitMinor);
    credit += BigInt(line.creditMinor);
  }
  if (debit !== credit) throw new JournalValidationError('Journal debits and credits must balance');
}

/** Caller must wrap this operation in a database transaction. */
export async function postJournal(client: PoolClient, input: JournalInput): Promise<string> {
  validateJournalLines(input.lines);
  const payloadHash = createHash('sha256').update(JSON.stringify(input)).digest('hex');
  const existing = await client.query<{ id: string; payload_hash: string }>(
    'SELECT id, payload_hash FROM public.finance_journals WHERE idempotency_key = $1 FOR UPDATE', [input.idempotencyKey],
  );
  if (existing.rows[0]) {
    if (existing.rows[0].payload_hash !== payloadHash) throw new JournalValidationError('Idempotency key was already used with a different journal payload');
    return existing.rows[0].id;
  }
  const created = await client.query<{ id: string }>(
    `INSERT INTO public.finance_journals (journal_number, journal_date, source_type, source_id, description, idempotency_key, payload_hash)
     VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
    [input.journalNumber, input.journalDate, input.sourceType, input.sourceId, input.description, input.idempotencyKey, payloadHash],
  );
  const journalId = created.rows[0]?.id;
  if (!journalId) throw new Error('Journal insert returned no id');
  for (const [index, line] of input.lines.entries()) {
    await client.query(
      `INSERT INTO public.finance_journal_lines (journal_id, line_number, account_code, debit_minor, credit_minor, dimensions)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
      [journalId, index + 1, line.accountCode, line.debitMinor, line.creditMinor, JSON.stringify(line.dimensions ?? {})],
    );
  }
  await client.query("UPDATE public.finance_journals SET status = 'POSTED', posted_by = $1, posted_at = now() WHERE id = $2", [input.actorId, journalId]);
  return journalId;
}
