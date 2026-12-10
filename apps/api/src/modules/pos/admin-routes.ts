import type { FastifyPluginAsync } from 'fastify';
import type { Pool, PoolClient } from 'pg';
import { z } from 'zod';
import { requirePermission } from '../access/guards.js';
import { requireIdentity } from '../identity/oidc.js';

type Options = { database: Pool | null };
const storeIdSchema = z.string().uuid();
const querySchema = z.object({ storeId: z.string().uuid() });
export const posTerminalSchema = z.strictObject({
  storeId: z.string().uuid(),
  terminalCode: z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9_-]{1,30}$/),
  name: z.string().trim().min(2).max(120),
});
export const openPosSessionSchema = z.strictObject({
  storeId: z.string().uuid(),
  terminalId: z.string().uuid(),
  openingCashMinor: z.number().int().min(0).max(1_000_000_000_000),
});
export const reconcilePosVarianceSchema = z.strictObject({
  storeId: z.string().uuid(),
  resolutionNote: z.string().trim().min(10).max(500),
});
export const closePosSessionSchema = z.strictObject({
  storeId: z.string().uuid(),
  countedCashMinor: z.number().int().min(0).max(1_000_000_000_000),
  varianceReason: z.string().trim().min(10).max(500).optional(),
});
const storeScope = (request: { body?: unknown; query?: unknown }) => {
  const body = request.body as { storeId?: string } | undefined;
  const query = request.query as { storeId?: string } | undefined;
  const id = body?.storeId ?? query?.storeId;
  return id && storeIdSchema.safeParse(id).success ? { type: 'STORE' as const, id } : { type: 'GLOBAL' as const };


};

async function staffActor(client: PoolClient, identity: { issuer: string; subject: string }): Promise<string | null> {
  const result = await client.query<{ id: string }>(
    "SELECT id FROM public.app_users WHERE auth_issuer=$1 AND auth_subject=$2 AND user_type='STAFF' AND status='ACTIVE' FOR SHARE",
    [identity.issuer, identity.subject],
  );
  return result.rows[0]?.id ?? null;
}

export const posAdminRoutes: FastifyPluginAsync<Options> = async (app, { database }) => {
  app.get('/stores', { preHandler: requireIdentity }, async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'POS_UNAVAILABLE', message: 'POS stores are unavailable' } });
    if (!request.identity.amr.includes('mfa')) return reply.code(403).send({ error: { code: 'MFA_REQUIRED', message: 'Multi-factor authentication is required for POS access' } });
    const result = await database.query(
      `SELECT s.id,s.code,s.name,s.timezone
       FROM public.stores s
       WHERE s.active=true AND EXISTS (
         SELECT 1 FROM public.user_roles ur
         JOIN public.app_users u ON u.id=ur.user_id
         JOIN public.roles r ON r.id=ur.role_id AND r.scope_type=ur.scope_type
         JOIN public.role_permissions rp ON rp.role_id=r.id
         JOIN public.permissions p ON p.id=rp.permission_id
         WHERE u.auth_issuer=$1 AND u.auth_subject=$2 AND u.user_type='STAFF' AND u.status='ACTIVE'
           AND p.code='pos.session.open' AND (ur.expires_at IS NULL OR ur.expires_at>now())
           AND ((ur.scope_type='GLOBAL' AND ur.scope_id IS NULL) OR (ur.scope_type='STORE' AND ur.scope_id=s.id))
       ) ORDER BY s.code`,
      [request.identity.issuer,request.identity.subject],
    );
    return reply.send({ data: result.rows });
  });
  app.post('/terminals', { preHandler: requirePermission(database, 'pos.terminal.manage', storeScope) }, async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'POS_UNAVAILABLE', message: 'POS terminal management is unavailable' } });
    const parsed = posTerminalSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid POS terminal' } });
    const client = await database.connect();
    try {
      await client.query('BEGIN');
      const actorId = await staffActor(client, request.identity);
      if (!actorId) { await client.query('ROLLBACK'); return reply.code(403).send({ error: { code: 'STAFF_NOT_PROVISIONED', message: 'Staff account is not provisioned' } }); }
      const store = await client.query('SELECT id FROM public.stores WHERE id=$1 AND active=true FOR SHARE',[parsed.data.storeId]);
      if (!store.rows[0]) { await client.query('ROLLBACK'); return reply.code(404).send({ error: { code: 'STORE_NOT_FOUND', message: 'Active store was not found' } }); }
      const inserted = await client.query<{ id: string }>(
        'INSERT INTO public.pos_terminals (store_id,terminal_code,name) VALUES ($1,$2,$3) RETURNING id',
        [parsed.data.storeId,parsed.data.terminalCode,parsed.data.name]);
      const terminalId = inserted.rows[0]?.id;
      if (!terminalId) throw new Error('POS terminal insert returned no id');
      await client.query("INSERT INTO public.audit_logs (actor_id,action,entity_type,entity_id,after_json,reason,correlation_id) VALUES ($1,'POS_TERMINAL_CREATED','POS_TERMINAL',$2,$3::jsonb,'Store terminal configured',$4)",
        [actorId,terminalId,JSON.stringify(parsed.data),request.id]);
      await client.query('COMMIT');
      return reply.code(201).send({ data: { id: terminalId } });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      if ((error as { code?: string }).code === '23505') return reply.code(409).send({ error: { code: 'POS_TERMINAL_CODE_CONFLICT', message: 'Terminal code already exists in this store' } });
      request.log.error({ err: error }, 'POS terminal creation failed');
      return reply.code(500).send({ error: { code: 'POS_TERMINAL_CREATE_FAILED', message: 'Could not create POS terminal' } });
    } finally { client.release(); }
  });

  app.get('/terminals', { preHandler: requirePermission(database, 'pos.session.open', storeScope) }, async (request, reply) => {
    if (!database) return reply.code(503).send({ error: { code: 'POS_UNAVAILABLE', message: 'POS terminals are unavailable' } });
    const parsed = querySchema.safeParse(request.query);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'A valid store ID is required' } });
    const result = await database.query(
      'SELECT id, store_id AS "storeId", terminal_code AS "terminalCode", name FROM public.pos_terminals WHERE store_id=$1 AND active=true ORDER BY terminal_code',
      [parsed.data.storeId],
    );
    return reply.send({ data: result.rows });
  });

  app.get('/sessions/current', { preHandler: requirePermission(database, 'pos.session.open', storeScope) }, async (request, reply) => {
    if (!database) return reply.code(503).send({ error: { code: 'POS_UNAVAILABLE', message: 'POS sessions are unavailable' } });
    const parsed = querySchema.safeParse(request.query);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'A valid store ID is required' } });
    const result = await database.query(
      `SELECT ps.id, ps.terminal_id AS "terminalId", pt.terminal_code AS "terminalCode",
        ps.status, ps.opening_cash_minor::text AS "openingCashMinor",
        ps.expected_cash_minor::text AS "expectedCashMinor", ps.variance_minor::text AS "varianceMinor", ps.cashier_id AS "cashierId", ps.closed_by AS "closedBy", ps.opened_at AS "openedAt"
       FROM public.pos_sessions ps JOIN public.pos_terminals pt ON pt.id=ps.terminal_id
       WHERE pt.store_id=$1 AND ps.status IN ('OPEN','RECONCILIATION_REQUIRED')
       ORDER BY ps.opened_at DESC LIMIT 50`,
      [parsed.data.storeId],
    );
    return reply.send({ data: result.rows });
  });

  app.post('/sessions/open', { preHandler: requirePermission(database, 'pos.session.open', storeScope) }, async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'POS_UNAVAILABLE', message: 'POS session opening is unavailable' } });
    const parsed = openPosSessionSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid POS opening float' } });
    const client = await database.connect();
    try {
      await client.query('BEGIN');
      const actorId = await staffActor(client, request.identity);
      if (!actorId) { await client.query('ROLLBACK'); return reply.code(403).send({ error: { code: 'STAFF_NOT_PROVISIONED', message: 'Staff account is not provisioned' } }); }
      const terminal = await client.query(
        'SELECT id FROM public.pos_terminals WHERE id=$1 AND store_id=$2 AND active=true FOR SHARE',
        [parsed.data.terminalId, parsed.data.storeId],
      );
      if (!terminal.rows[0]) { await client.query('ROLLBACK'); return reply.code(404).send({ error: { code: 'POS_TERMINAL_NOT_FOUND', message: 'Active terminal was not found in this store' } }); }
      const inserted = await client.query<{ id: string }>(
        "INSERT INTO public.pos_sessions (terminal_id,cashier_id,status,opening_cash_minor) VALUES ($1,$2,'OPEN',$3) RETURNING id",
        [parsed.data.terminalId,actorId,parsed.data.openingCashMinor],
      );
      const sessionId = inserted.rows[0]?.id;
      if (!sessionId) throw new Error('POS session insert returned no id');
      await client.query(
        "INSERT INTO public.pos_cash_movements (session_id,movement_type,amount_minor,reason,created_by) VALUES ($1,'OPENING',$2,'Opening cash float',$3)",
        [sessionId,parsed.data.openingCashMinor,actorId],
      );
      await client.query(
        "INSERT INTO public.audit_logs (actor_id,action,entity_type,entity_id,after_json,reason,correlation_id) VALUES ($1,'POS_SESSION_OPENED','POS_SESSION',$2,$3::jsonb,'Cashier session opened',$4)",
        [actorId,sessionId,JSON.stringify({terminalId:parsed.data.terminalId,storeId:parsed.data.storeId,openingCashMinor:parsed.data.openingCashMinor}),request.id],
      );
      await client.query('COMMIT');
      return reply.code(201).send({ data: { sessionId, status: 'OPEN' } });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      if ((error as { code?: string }).code === '23505') return reply.code(409).send({ error: { code: 'POS_SESSION_ALREADY_OPEN', message: 'This terminal already has an open session' } });
      request.log.error({ err: error }, 'POS session opening failed');
      return reply.code(500).send({ error: { code: 'POS_SESSION_OPEN_FAILED', message: 'Could not open POS session' } });
    } finally { client.release(); }
  });

  app.post<{ Params: { sessionId: string } }>('/sessions/:sessionId/close', {
    preHandler: requirePermission(database, 'pos.session.close', storeScope),
  }, async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'POS_UNAVAILABLE', message: 'POS session closing is unavailable' } });
    const sessionId = z.string().uuid().safeParse(request.params.sessionId);
    const parsed = closePosSessionSchema.safeParse(request.body);
    if (!sessionId.success || !parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid POS close count' } });
    const client = await database.connect();
    try {
      await client.query('BEGIN');
      const actorId = await staffActor(client, request.identity);
      if (!actorId) { await client.query('ROLLBACK'); return reply.code(403).send({ error: { code: 'STAFF_NOT_PROVISIONED', message: 'Staff account is not provisioned' } }); }
      const session = await client.query<{ id: string; status: string; cashier_id: string; opening_cash_minor: string; store_id: string; closed_by: string | null }>(
        `SELECT ps.id,ps.status,ps.cashier_id,ps.opening_cash_minor::text,ps.closed_by,pt.store_id
         FROM public.pos_sessions ps JOIN public.pos_terminals pt ON pt.id=ps.terminal_id
         WHERE ps.id=$1 FOR UPDATE OF ps,pt`,
        [sessionId.data],
      );
      const item = session.rows[0];
      if (!item || item.store_id !== parsed.data.storeId) { await client.query('ROLLBACK'); return reply.code(404).send({ error: { code: 'POS_SESSION_NOT_FOUND', message: 'Session was not found in this store' } }); }
      if (item.status !== 'OPEN') { await client.query('ROLLBACK'); return reply.code(409).send({ error: { code: 'POS_SESSION_NOT_OPEN', message: 'Only open sessions can be closed' } }); }
      if (item.cashier_id === actorId) { await client.query('ROLLBACK'); return reply.code(403).send({ error: { code: 'POS_MAKER_CHECKER_REQUIRED', message: 'A different store manager must close the cashier session' } }); }
      const movements = await client.query<{ expected: string }>(
        `SELECT COALESCE(SUM(CASE
          WHEN movement_type IN ('OPENING','SALE','PAID_IN') THEN amount_minor
          WHEN movement_type IN ('REFUND','PAID_OUT') THEN -amount_minor
          ELSE 0 END),0)::text AS expected
         FROM public.pos_cash_movements WHERE session_id=$1`,
        [sessionId.data],
      );
      const expected = BigInt(movements.rows[0]?.expected ?? item.opening_cash_minor);
      const counted = BigInt(parsed.data.countedCashMinor);
      const variance = counted - expected;
      if (variance !== 0n && !parsed.data.varianceReason) {
        await client.query('ROLLBACK');
        return reply.code(422).send({ error: { code: 'VARIANCE_REASON_REQUIRED', message: 'A reason is required when counted cash differs from expected cash' } });
      }
      const status = variance === 0n ? 'CLOSED' : 'RECONCILIATION_REQUIRED';
      await client.query(
        'UPDATE public.pos_sessions SET expected_cash_minor=$1,counted_cash_minor=$2,variance_minor=$3,status=$4,closed_by=$5,closed_at=now() WHERE id=$6',
        [expected.toString(),counted.toString(),variance.toString(),status,actorId,sessionId.data],
      );
      await client.query(
        "INSERT INTO public.pos_cash_movements (session_id,movement_type,amount_minor,reason,created_by) VALUES ($1,'CLOSING',$2,$3,$4)",
        [sessionId.data,counted.toString(),parsed.data.varianceReason ?? 'Cash count matched expected amount',actorId],
      );
      await client.query(
        "INSERT INTO public.audit_logs (actor_id,action,entity_type,entity_id,before_json,after_json,reason,correlation_id) VALUES ($1,'POS_SESSION_CLOSED','POS_SESSION',$2,$3::jsonb,$4::jsonb,$5,$6)",
        [actorId,sessionId.data,JSON.stringify({status:'OPEN'}),JSON.stringify({status,expectedCashMinor:expected.toString(),countedCashMinor:counted.toString(),varianceMinor:variance.toString()}),parsed.data.varianceReason ?? 'Cash count matched expected amount',request.id],
      );
      await client.query('COMMIT');
      return reply.send({ data: { sessionId: sessionId.data, status, expectedCashMinor: expected.toString(), countedCashMinor: counted.toString(), varianceMinor: variance.toString() } });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      request.log.error({ err: error }, 'POS session close failed');
      return reply.code(500).send({ error: { code: 'POS_SESSION_CLOSE_FAILED', message: 'Could not close POS session' } });
    } finally { client.release(); }
  });

  app.post<{ Params: { sessionId: string } }>('/sessions/:sessionId/reconcile', {
    preHandler: requirePermission(database, 'pos.session.close', storeScope),
  }, async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'POS_UNAVAILABLE', message: 'POS variance review is unavailable' } });
    const sessionId = z.string().uuid().safeParse(request.params.sessionId);
    const parsed = reconcilePosVarianceSchema.safeParse(request.body);
    if (!sessionId.success || !parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid POS variance review' } });
    const client = await database.connect();
    try {
      await client.query('BEGIN');
      const actorId = await staffActor(client, request.identity);
      if (!actorId) { await client.query('ROLLBACK'); return reply.code(403).send({ error: { code: 'STAFF_NOT_PROVISIONED', message: 'Staff account is not provisioned' } }); }
      const found = await client.query<{ status: string; store_id: string; closed_by: string | null; variance_minor: string | null }>(
        'SELECT ps.status,pt.store_id,ps.closed_by,ps.variance_minor::text FROM public.pos_sessions ps JOIN public.pos_terminals pt ON pt.id=ps.terminal_id WHERE ps.id=$1 FOR UPDATE OF ps,pt', [sessionId.data]);
      const item = found.rows[0];
      if (!item || item.store_id !== parsed.data.storeId) { await client.query('ROLLBACK'); return reply.code(404).send({ error: { code: 'POS_SESSION_NOT_FOUND', message: 'Session was not found in this store' } }); }
      if (item.status !== 'RECONCILIATION_REQUIRED') { await client.query('ROLLBACK'); return reply.code(409).send({ error: { code: 'POS_VARIANCE_NOT_PENDING', message: 'Session has no pending cash variance review' } }); }
      if (item.closed_by === actorId) { await client.query('ROLLBACK'); return reply.code(403).send({ error: { code: 'POS_MAKER_CHECKER_REQUIRED', message: 'A different store manager must review the cash variance' } }); }
      await client.query("UPDATE public.pos_sessions SET status='CLOSED',variance_reviewed_by=$1,variance_resolution_note=$2 WHERE id=$3", [actorId,parsed.data.resolutionNote,sessionId.data]);
      await client.query("INSERT INTO public.audit_logs (actor_id,action,entity_type,entity_id,before_json,after_json,reason,correlation_id) VALUES ($1,'POS_CASH_VARIANCE_REVIEWED','POS_SESSION',$2,$3::jsonb,$4::jsonb,$5,$6)",
        [actorId,sessionId.data,JSON.stringify({status:'RECONCILIATION_REQUIRED',varianceMinor:item.variance_minor}),JSON.stringify({status:'CLOSED',varianceReviewedBy:actorId}),parsed.data.resolutionNote,request.id]);
      await client.query('COMMIT');
      return reply.send({ data: { sessionId: sessionId.data, status: 'CLOSED', varianceMinor: item.variance_minor } });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined); request.log.error({ err: error }, 'POS cash variance review failed');
      return reply.code(500).send({ error: { code: 'POS_VARIANCE_REVIEW_FAILED', message: 'Could not review POS cash variance' } });
    } finally { client.release(); }
  });
};
