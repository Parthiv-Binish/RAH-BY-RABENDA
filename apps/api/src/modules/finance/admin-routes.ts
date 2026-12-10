import type { FastifyPluginAsync } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import { z } from 'zod';
import { requirePermission } from '../access/guards.js';

type Options = { database: Pool | null };
const globalScope = () => ({ type: 'GLOBAL' as const });
export const financeListQuerySchema = z.strictObject({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  status: z.string().trim().min(2).max(40).optional(),
});
export const creditNoteDraftSchema = z.strictObject({
  creditNoteNumber: z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9/-]{3,39}$/),
  invoiceId: z.string().uuid(),
  refundRequestId: z.string().uuid(),
  returnRequestId: z.string().uuid().nullable().optional(),
  issueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => { const date = new Date(value + 'T00:00:00.000Z'); return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value; }),
  reason: z.string().trim().min(10).max(500),
  taxableValueMinor: z.number().int().min(0).max(1000000000000),
  cgstMinor: z.number().int().min(0).max(1000000000000).default(0),
  sgstMinor: z.number().int().min(0).max(1000000000000).default(0),
  igstMinor: z.number().int().min(0).max(1000000000000).default(0),
  cessMinor: z.number().int().min(0).max(1000000000000).default(0),
}).refine((value) => value.taxableValueMinor + value.cgstMinor + value.sgstMinor + value.igstMinor + value.cessMinor > 0, {
  message: 'Credit note total must be greater than zero',
});
const creditNoteActionSchema = z.strictObject({ note: z.string().trim().min(10).max(500) });
const creditNoteIdSchema = z.string().uuid();

async function financeStaffActor(client: PoolClient, identity: { issuer: string; subject: string }): Promise<string | null> {
  const result = await client.query<{ id: string }>(
    "SELECT id FROM public.app_users WHERE auth_issuer=$1 AND auth_subject=$2 AND user_type='STAFF' AND status='ACTIVE' FOR SHARE",
    [identity.issuer, identity.subject],
  );
  return result.rows[0]?.id ?? null;
}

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


  app.get('/credit-note-eligible-refunds', {
    preHandler: requirePermission(database, 'finance.credit_note.create', globalScope),
  }, async (_request, reply) => {
    if (!database) return reply.code(503).send({ error: { code: 'FINANCE_UNAVAILABLE', message: 'Eligible refunds are unavailable' } });
    const result = await database.query(
      `SELECT rr.id AS "refundRequestId", rr.return_request_id AS "returnRequestId", rr.amount_minor::text AS "amountMinor",
        o.order_number AS "orderNumber", ti.id AS "invoiceId", ti.invoice_number AS "invoiceNumber",
        ti.invoice_date AS "invoiceDate"
       FROM public.refund_requests rr
       JOIN public.orders o ON o.id=rr.order_id
       JOIN public.tax_invoices ti ON ti.order_id=o.id AND ti.status='ISSUED'
       WHERE rr.status='SUCCEEDED' AND rr.approved_by IS NOT NULL
         AND NOT EXISTS (SELECT 1 FROM public.credit_notes cn WHERE cn.refund_request_id=rr.id)
         AND NOT EXISTS (SELECT 1 FROM public.credit_note_drafts d WHERE d.refund_request_id=rr.id AND d.status <> 'REJECTED')
       ORDER BY rr.updated_at DESC LIMIT 100`,
    );
    return reply.send({ data: result.rows });
  });

  app.get('/credit-note-drafts', {
    preHandler: requirePermission(database, 'finance.invoice.read', globalScope),
  }, async (request, reply) => {
    if (!database) return reply.code(503).send({ error: { code: 'FINANCE_UNAVAILABLE', message: 'Credit note drafts are unavailable' } });
    const parsed = financeListQuerySchema.safeParse(request.query);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid credit note filters' } });
    const result = await database.query(
      `SELECT d.id,d.credit_note_number AS "creditNoteNumber",d.invoice_id AS "invoiceId",
        ti.invoice_number AS "invoiceNumber",d.refund_request_id AS "refundRequestId",
        d.issue_date AS "issueDate",d.reason,d.taxable_value_minor::text AS "taxableValueMinor",
        d.tax_minor::text AS "taxMinor",d.total_minor::text AS "totalMinor",d.status,
        d.created_by AS "createdBy",d.approved_by AS "approvedBy",d.created_at AS "createdAt"
       FROM public.credit_note_drafts d JOIN public.tax_invoices ti ON ti.id=d.invoice_id
       WHERE ($1::text IS NULL OR d.status=$1)
       ORDER BY d.created_at DESC LIMIT $2`,
      [parsed.data.status ?? null,parsed.data.limit],
    );
    return reply.send({ data: result.rows });
  });

  app.get('/credit-notes', {
    preHandler: requirePermission(database, 'finance.invoice.read', globalScope),
  }, async (_request, reply) => {
    if (!database) return reply.code(503).send({ error: { code: 'FINANCE_UNAVAILABLE', message: 'Credit notes are unavailable' } });
    const result = await database.query(
      `SELECT cn.id,cn.credit_note_number AS "creditNoteNumber",ti.invoice_number AS "invoiceNumber",
        cn.issue_date AS "issueDate",cn.reason,cn.taxable_value_minor::text AS "taxableValueMinor",
        cn.tax_minor::text AS "taxMinor",cn.total_minor::text AS "totalMinor",
        cn.cgst_minor::text AS "cgstMinor",cn.sgst_minor::text AS "sgstMinor",
        cn.igst_minor::text AS "igstMinor",cn.cess_minor::text AS "cessMinor",cn.created_at AS "createdAt"
       FROM public.credit_notes cn JOIN public.tax_invoices ti ON ti.id=cn.invoice_id
       ORDER BY cn.issue_date DESC,cn.created_at DESC LIMIT 100`,
    );
    return reply.send({ data: result.rows });
  });

  app.post('/credit-note-drafts', {
    preHandler: requirePermission(database, 'finance.credit_note.create', globalScope),
  }, async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'FINANCE_UNAVAILABLE', message: 'Credit note drafting is unavailable' } });
    const parsed = creditNoteDraftSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid credit note draft' } });
    const input = parsed.data;
    const taxMinor = input.cgstMinor + input.sgstMinor + input.igstMinor + input.cessMinor;
    const totalMinor = input.taxableValueMinor + taxMinor;
    const client = await database.connect();
    try {
      await client.query('BEGIN');
      const actorId = await financeStaffActor(client, request.identity);
      if (!actorId) { await client.query('ROLLBACK'); return reply.code(403).send({ error: { code: 'STAFF_NOT_PROVISIONED', message: 'Staff account is not provisioned' } }); }
      const source = await client.query<{ refund_amount: string; order_id: string; return_request_id: string | null; invoice_date: string; invoice_status: string }>(
        `SELECT rr.amount_minor::text AS refund_amount,rr.order_id,rr.return_request_id,ti.invoice_date::text,ti.status AS invoice_status
         FROM public.refund_requests rr JOIN public.tax_invoices ti ON ti.order_id=rr.order_id
         WHERE rr.id=$1 AND ti.id=$2 AND rr.status='SUCCEEDED' AND rr.approved_by IS NOT NULL
         FOR SHARE OF rr,ti`,
        [input.refundRequestId,input.invoiceId],
      );
      const item = source.rows[0];
      if (!item || item.invoice_status !== 'ISSUED') { await client.query('ROLLBACK'); return reply.code(422).send({ error: { code: 'SETTLED_REFUND_AND_ISSUED_INVOICE_REQUIRED', message: 'A succeeded, approved refund and issued invoice are required' } }); }
      if ((input.returnRequestId ?? null) !== item.return_request_id) { await client.query('ROLLBACK'); return reply.code(422).send({ error: { code: 'RETURN_REFUND_LINK_MISMATCH', message: 'The selected return request must match the refund request link' } }); }
      if (BigInt(item.refund_amount) !== BigInt(totalMinor)) { await client.query('ROLLBACK'); return reply.code(422).send({ error: { code: 'CREDIT_NOTE_AMOUNT_MISMATCH', message: 'Credit note total must equal the succeeded refund amount' } }); }
      const businessToday = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
      if (input.issueDate < item.invoice_date || input.issueDate > businessToday) { await client.query('ROLLBACK'); return reply.code(422).send({ error: { code: 'INVALID_CREDIT_NOTE_DATE', message: 'Credit note date must be on or after the invoice date and not in the future' } }); }
      if (input.returnRequestId) {
        const ret = await client.query('SELECT id FROM public.return_requests WHERE id=$1 AND order_id=$2 AND status=\'COMPLETED\' FOR SHARE',[input.returnRequestId,item.order_id]);
        if (!ret.rows[0]) { await client.query('ROLLBACK'); return reply.code(422).send({ error: { code: 'COMPLETED_RETURN_REQUIRED', message: 'Return request must belong to the same order and be completed' } }); }
      }
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO public.credit_note_drafts
         (credit_note_number,invoice_id,return_request_id,refund_request_id,issue_date,reason,
          taxable_value_minor,cgst_minor,sgst_minor,igst_minor,cess_minor,tax_minor,total_minor,created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING id`,
        [input.creditNoteNumber,input.invoiceId,input.returnRequestId ?? null,input.refundRequestId,input.issueDate,input.reason,
          input.taxableValueMinor,input.cgstMinor,input.sgstMinor,input.igstMinor,input.cessMinor,taxMinor,totalMinor,actorId],
      );
      const draftId = inserted.rows[0]?.id;
      if (!draftId) throw new Error('Credit note draft insert returned no id');
      await client.query(
        `INSERT INTO public.audit_logs (actor_id,action,entity_type,entity_id,after_json,reason,correlation_id)
         VALUES ($1,'CREDIT_NOTE_DRAFT_CREATED','CREDIT_NOTE_DRAFT',$2,$3::jsonb,$4,$5)`,
        [actorId,draftId,JSON.stringify({creditNoteNumber:input.creditNoteNumber,invoiceId:input.invoiceId,refundRequestId:input.refundRequestId,totalMinor}),input.reason,request.id],
      );
      await client.query('COMMIT');
      return reply.code(201).send({ data: { id: draftId, status: 'DRAFT', totalMinor } });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      if ((error as { code?: string }).code === '23505') return reply.code(409).send({ error: { code: 'CREDIT_NOTE_DUPLICATE', message: 'Credit note number or refund request already has a draft or issued credit note' } });
      request.log.error({ err: error }, 'Credit note draft creation failed');
      return reply.code(500).send({ error: { code: 'CREDIT_NOTE_DRAFT_FAILED', message: 'Could not create credit note draft' } });
    } finally { client.release(); }
  });

  app.post<{ Params: { draftId: string } }>('/credit-note-drafts/:draftId/submit', {
    preHandler: requirePermission(database, 'finance.credit_note.create', globalScope),
  }, async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'FINANCE_UNAVAILABLE', message: 'Credit note submission is unavailable' } });
    const id = creditNoteIdSchema.safeParse(request.params.draftId);
    const parsed = creditNoteActionSchema.safeParse(request.body);
    if (!id.success || !parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid credit note submission' } });
    const client = await database.connect();
    try {
      await client.query('BEGIN');
      const actorId = await financeStaffActor(client, request.identity);
      if (!actorId) { await client.query('ROLLBACK'); return reply.code(403).send({ error: { code: 'STAFF_NOT_PROVISIONED', message: 'Staff account is not provisioned' } }); }
      const draft = await client.query<{ created_by: string; status: string; refund_request_id: string }>(
        'SELECT created_by,status,refund_request_id FROM public.credit_note_drafts WHERE id=$1 FOR UPDATE',[id.data]);
      const item = draft.rows[0];
      if (!item) { await client.query('ROLLBACK'); return reply.code(404).send({ error: { code: 'CREDIT_NOTE_DRAFT_NOT_FOUND', message: 'Credit note draft not found' } }); }
      if (item.created_by !== actorId) { await client.query('ROLLBACK'); return reply.code(403).send({ error: { code: 'CREDIT_NOTE_MAKER_ONLY', message: 'Only the draft maker can submit it' } }); }
      if (item.status !== 'DRAFT') { await client.query('ROLLBACK'); return reply.code(409).send({ error: { code: 'CREDIT_NOTE_INVALID_STATE', message: 'Only draft credit notes can be submitted' } }); }
      const refund = await client.query(
        `SELECT id FROM public.refund_requests WHERE id=$1 AND status='SUCCEEDED' AND approved_by IS NOT NULL FOR SHARE`,
        [item.refund_request_id],
      );
      if (!refund.rows[0]) { await client.query('ROLLBACK'); return reply.code(409).send({ error: { code: 'REFUND_NOT_SUCCEEDED', message: 'Refund must remain succeeded before submission' } }); }
      await client.query(
        `UPDATE public.credit_note_drafts SET status='PENDING_APPROVAL',submitted_at=now() WHERE id=$1`,
        [id.data],
      );
      await client.query(
        `INSERT INTO public.audit_logs (actor_id,action,entity_type,entity_id,after_json,reason,correlation_id)
         VALUES ($1,'CREDIT_NOTE_DRAFT_SUBMITTED','CREDIT_NOTE_DRAFT',$2,$3::jsonb,$4,$5)`,
        [actorId,id.data,JSON.stringify({status:'PENDING_APPROVAL'}),parsed.data.note,request.id],
      );
      await client.query('COMMIT');
      return reply.send({ data: { id:id.data,status:'PENDING_APPROVAL' } });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined); request.log.error({ err:error },'Credit note submission failed');
      return reply.code(500).send({ error: { code: 'CREDIT_NOTE_SUBMIT_FAILED', message: 'Could not submit credit note' } });
    } finally { client.release(); }
  });

  app.post<{ Params: { draftId: string } }>('/credit-note-drafts/:draftId/approve', {
    preHandler: requirePermission(database, 'finance.credit_note.approve', globalScope),
  }, async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'FINANCE_UNAVAILABLE', message: 'Credit note approval is unavailable' } });
    const id = creditNoteIdSchema.safeParse(request.params.draftId);
    const parsed = creditNoteActionSchema.safeParse(request.body);
    if (!id.success || !parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid credit note approval' } });
    const client = await database.connect();
    try {
      await client.query('BEGIN');
      const reviewerId = await financeStaffActor(client, request.identity);
      if (!reviewerId) { await client.query('ROLLBACK'); return reply.code(403).send({ error: { code: 'STAFF_NOT_PROVISIONED', message: 'Staff account is not provisioned' } }); }
      const draft = await client.query<{
        credit_note_number: string; invoice_id: string; return_request_id: string | null; refund_request_id: string;
        issue_date: string; reason: string; taxable_value_minor: string; cgst_minor: string; sgst_minor: string;
        igst_minor: string; cess_minor: string; tax_minor: string; total_minor: string; created_by: string; status: string;
      }>(
        `SELECT credit_note_number,invoice_id,return_request_id,refund_request_id,issue_date::text,reason,
          taxable_value_minor::text,cgst_minor::text,sgst_minor::text,igst_minor::text,cess_minor::text,
          tax_minor::text,total_minor::text,created_by,status
         FROM public.credit_note_drafts WHERE id=$1 FOR UPDATE`,
        [id.data],
      );
      const item = draft.rows[0];
      if (!item) { await client.query('ROLLBACK'); return reply.code(404).send({ error: { code: 'CREDIT_NOTE_DRAFT_NOT_FOUND', message: 'Credit note draft not found' } }); }
      if (item.status !== 'PENDING_APPROVAL') { await client.query('ROLLBACK'); return reply.code(409).send({ error: { code: 'CREDIT_NOTE_INVALID_STATE', message: 'Only submitted credit notes can be approved' } }); }
      if (item.created_by === reviewerId) { await client.query('ROLLBACK'); return reply.code(403).send({ error: { code: 'MAKER_CHECKER_REQUIRED', message: 'The credit note maker cannot approve their own credit note' } }); }
      const invoice = await client.query<{ seller_snapshot: unknown; buyer_snapshot: unknown; place_of_supply: string | null; invoice_date: string; order_id: string }>(
        "SELECT seller_snapshot,buyer_snapshot,place_of_supply,invoice_date::text,order_id FROM public.tax_invoices WHERE id=$1 AND status='ISSUED' FOR SHARE",
        [item.invoice_id],
      );
      const refund = await client.query<{ amount_minor: string; return_request_id: string | null; order_id: string }>(
        "SELECT amount_minor::text,return_request_id,order_id FROM public.refund_requests WHERE id=$1 AND status='SUCCEEDED' AND approved_by IS NOT NULL FOR SHARE",
        [item.refund_request_id],
      );
      if (!invoice.rows[0] || !refund.rows[0] || BigInt(refund.rows[0].amount_minor) !== BigInt(item.total_minor) || refund.rows[0].return_request_id !== item.return_request_id || refund.rows[0].order_id !== invoice.rows[0].order_id) {
        await client.query('ROLLBACK'); return reply.code(409).send({ error: { code: 'CREDIT_NOTE_SOURCE_CHANGED', message: 'Issued invoice and succeeded refund must still match the credit note total' } });
      }
      if (item.return_request_id) {
        const ret = await client.query("SELECT id FROM public.return_requests WHERE id=$1 AND order_id=(SELECT order_id FROM public.tax_invoices WHERE id=$2) AND status='COMPLETED' FOR SHARE",[item.return_request_id,item.invoice_id]);
        if (!ret.rows[0]) { await client.query('ROLLBACK'); return reply.code(409).send({ error: { code: 'RETURN_NOT_COMPLETED', message: 'Return must remain completed before issuing the credit note' } }); }
      }
      const issued = await client.query<{ id: string }>(
        `INSERT INTO public.credit_notes
         (credit_note_number,invoice_id,return_request_id,refund_request_id,issue_date,reason,
          taxable_value_minor,tax_minor,total_minor,created_by,cgst_minor,sgst_minor,igst_minor,cess_minor,
          seller_snapshot,buyer_snapshot,place_of_supply)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15::jsonb,$16::jsonb,$17)
         RETURNING id`,
        [item.credit_note_number,item.invoice_id,item.return_request_id,item.refund_request_id,item.issue_date,item.reason,
          item.taxable_value_minor,item.tax_minor,item.total_minor,item.created_by,item.cgst_minor,item.sgst_minor,item.igst_minor,item.cess_minor,
          JSON.stringify(invoice.rows[0].seller_snapshot),JSON.stringify(invoice.rows[0].buyer_snapshot),invoice.rows[0].place_of_supply],
      );
      const creditNoteId = issued.rows[0]?.id;
      if (!creditNoteId) throw new Error('Credit note insert returned no id');
      await client.query("UPDATE public.credit_note_drafts SET status='ISSUED',approved_by=$1,approved_at=now(),issued_credit_note_id=$2 WHERE id=$3",[reviewerId,creditNoteId,id.data]);
      await client.query("INSERT INTO public.audit_logs (actor_id,action,entity_type,entity_id,after_json,reason,correlation_id) VALUES ($1,'CREDIT_NOTE_ISSUED','CREDIT_NOTE',$2,$3::jsonb,$4,$5)",
        [reviewerId,creditNoteId,JSON.stringify({creditNoteNumber:item.credit_note_number,invoiceId:item.invoice_id,refundRequestId:item.refund_request_id,totalMinor:item.total_minor}),parsed.data.note,request.id]);
      await client.query('COMMIT');
      return reply.send({ data: { id:creditNoteId,creditNoteNumber:item.credit_note_number,status:'ISSUED',totalMinor:item.total_minor } });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      if ((error as { code?: string }).code === '23505') return reply.code(409).send({ error: { code: 'CREDIT_NOTE_DUPLICATE', message: 'This refund or credit note number already has an issued credit note' } });
      request.log.error({ err:error },'Credit note approval failed');
      return reply.code(500).send({ error: { code: 'CREDIT_NOTE_APPROVAL_FAILED', message: 'Could not issue credit note' } });
    } finally { client.release(); }
  });



  app.post<{ Params: { draftId: string } }>('/credit-note-drafts/:draftId/reject', {
    preHandler: requirePermission(database, 'finance.credit_note.approve', globalScope),
  }, async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'FINANCE_UNAVAILABLE', message: 'Credit note rejection is unavailable' } });
    const id = creditNoteIdSchema.safeParse(request.params.draftId);
    const parsed = creditNoteActionSchema.safeParse(request.body);
    if (!id.success || !parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid credit note rejection' } });
    const client = await database.connect();
    try {
      await client.query('BEGIN');
      const reviewerId = await financeStaffActor(client, request.identity);
      if (!reviewerId) { await client.query('ROLLBACK'); return reply.code(403).send({ error: { code: 'STAFF_NOT_PROVISIONED', message: 'Staff account is not provisioned' } }); }
      const draft = await client.query<{ created_by: string; status: string }>(
        'SELECT created_by,status FROM public.credit_note_drafts WHERE id=$1 FOR UPDATE', [id.data],
      );
      const item = draft.rows[0];
      if (!item) { await client.query('ROLLBACK'); return reply.code(404).send({ error: { code: 'CREDIT_NOTE_DRAFT_NOT_FOUND', message: 'Credit note draft not found' } }); }
      if (item.status !== 'PENDING_APPROVAL') { await client.query('ROLLBACK'); return reply.code(409).send({ error: { code: 'CREDIT_NOTE_INVALID_STATE', message: 'Only submitted credit notes can be rejected' } }); }
      if (item.created_by === reviewerId) { await client.query('ROLLBACK'); return reply.code(403).send({ error: { code: 'MAKER_CHECKER_REQUIRED', message: 'The credit note maker cannot reject their own credit note' } }); }
      await client.query(
        "UPDATE public.credit_note_drafts SET status='REJECTED',rejected_by=$1,rejected_at=now(),rejection_reason=$2 WHERE id=$3",
        [reviewerId, parsed.data.note, id.data],
      );
      await client.query(
        "INSERT INTO public.audit_logs (actor_id,action,entity_type,entity_id,after_json,reason,correlation_id) VALUES ($1,'CREDIT_NOTE_DRAFT_REJECTED','CREDIT_NOTE_DRAFT',$2,$3::jsonb,$4,$5)",
        [reviewerId, id.data, JSON.stringify({ status: 'REJECTED' }), parsed.data.note, request.id],
      );
      await client.query('COMMIT');
      return reply.send({ data: { id: id.data, status: 'REJECTED' } });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      request.log.error({ err: error }, 'Credit note rejection failed');
      return reply.code(500).send({ error: { code: 'CREDIT_NOTE_REJECT_FAILED', message: 'Could not reject credit note' } });
    } finally { client.release(); }
  });


};
