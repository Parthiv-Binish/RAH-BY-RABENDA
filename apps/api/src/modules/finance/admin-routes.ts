import type { FastifyPluginAsync } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { requirePermission } from '../access/guards.js';

type Options = { database: Pool | null };
const globalScope = () => ({ type: 'GLOBAL' as const });
export const financeListQuerySchema = z.strictObject({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  status: z.string().trim().min(2).max(40).optional(),
});
export const financeAdminRoutes: FastifyPluginAsync<Options> = async (app, { database }) => {
  app.get('/overview', { preHandler: requirePermission(database, 'finance.invoice.read', globalScope) }, async (request, reply) => {
    if (!database) return reply.code(503).send({ error: { code: 'FINANCE_UNAVAILABLE', message: 'Finance overview is unavailable' } });
    try {
      const result = await database.query(
        `SELECT
          (SELECT count(*)::int FROM public.tax_invoices WHERE status='ISSUED') AS "issuedInvoiceCount",
          (SELECT COALESCE(sum(total_minor),0)::text FROM public.tax_invoices WHERE status='ISSUED') AS "issuedInvoiceTotalMinor",
          (SELECT count(*)::int FROM public.credit_notes) AS "creditNoteCount",
          (SELECT COALESCE(sum(total_minor),0)::text FROM public.credit_notes) AS "creditNoteTotalMinor",
          (SELECT count(*)::int FROM public.finance_journals WHERE status='DRAFT') AS "draftJournalCount",
          (SELECT count(*)::int FROM public.finance_journals WHERE status='POSTED') AS "postedJournalCount",
          (SELECT count(*)::int FROM (SELECT j.id FROM public.finance_journals j JOIN public.finance_journal_lines l ON l.journal_id=j.id WHERE j.status='POSTED' GROUP BY j.id HAVING sum(l.debit_minor) <> sum(l.credit_minor)) unbalanced) AS "unbalancedPostedJournalCount",
          (SELECT count(*)::int FROM public.reconciliation_runs WHERE status IN ('COMPLETED_WITH_VARIANCE','FAILED')) AS "reconciliationAttentionCount",
          (SELECT count(*)::int FROM public.reconciliation_items WHERE status IN ('UNMATCHED','VARIANCE')) AS "unresolvedReconciliationItemCount"`,
      );
      return reply.send({ data: result.rows[0] });
    } catch (error) {
      request.log.error({ err: error }, 'Finance overview query failed');
      return reply.code(503).send({ error: { code: 'FINANCE_UNAVAILABLE', message: 'Finance overview is unavailable' } });
    }
  });

  app.get('/journals', { preHandler: requirePermission(database, 'finance.journal.read', globalScope) }, async (request, reply) => {
    if (!database) return reply.code(503).send({ error: { code: 'FINANCE_UNAVAILABLE', message: 'Finance journals are unavailable' } });
    const parsed = financeListQuerySchema.safeParse(request.query);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid journal filters' } });
    try {
      const result = await database.query(
        `SELECT j.id, j.journal_number AS "journalNumber", j.journal_date AS "journalDate",
          j.source_type AS "sourceType", j.source_id AS "sourceId", j.description, j.status,
          j.created_at AS "createdAt", j.posted_at AS "postedAt",
          COALESCE(sum(l.debit_minor),0)::text AS "debitMinor",
          COALESCE(sum(l.credit_minor),0)::text AS "creditMinor",
          count(l.id)::int AS "lineCount"
         FROM public.finance_journals j
         LEFT JOIN public.finance_journal_lines l ON l.journal_id=j.id
         WHERE ($1::text IS NULL OR j.status=$1)
         GROUP BY j.id
         ORDER BY j.journal_date DESC, j.created_at DESC LIMIT $2`,
        [parsed.data.status ?? null, parsed.data.limit],
      );
      return reply.send({ data: result.rows });
    } catch (error) {
      request.log.error({ err: error }, 'Finance journal query failed');
      return reply.code(503).send({ error: { code: 'FINANCE_UNAVAILABLE', message: 'Finance journals are unavailable' } });
    }
  });

  app.get('/reconciliation-runs', { preHandler: requirePermission(database, 'finance.settlement.reconcile', globalScope) }, async (request, reply) => {
    if (!database) return reply.code(503).send({ error: { code: 'FINANCE_UNAVAILABLE', message: 'Reconciliation history is unavailable' } });
    const parsed = financeListQuerySchema.safeParse(request.query);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid reconciliation filters' } });
    try {
      const result = await database.query(
        `SELECT r.id, r.reconciliation_type AS "reconciliationType", r.source, r.status,
          r.records_checked AS "recordsChecked", r.matched_count AS "matchedCount",
          r.variance_count AS "varianceCount", r.started_at AS "startedAt",
          r.completed_at AS "completedAt", r.summary
         FROM public.reconciliation_runs r
         WHERE ($1::text IS NULL OR r.status=$1)
         ORDER BY r.started_at DESC LIMIT $2`,
        [parsed.data.status ?? null, parsed.data.limit],
      );
      return reply.send({ data: result.rows });
    } catch (error) {
      request.log.error({ err: error }, 'Finance reconciliation history query failed');
      return reply.code(503).send({ error: { code: 'FINANCE_UNAVAILABLE', message: 'Reconciliation history is unavailable' } });
    }
  });
};
