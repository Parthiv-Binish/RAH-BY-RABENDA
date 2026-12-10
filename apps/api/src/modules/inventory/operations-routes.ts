import type { FastifyPluginAsync } from 'fastify';
import type { Pool } from 'pg';
import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { requirePermission } from '../access/guards.js';

type Options = { database: Pool | null };
const globalScope = () => ({ type: 'GLOBAL' as const });
const warehouseScope = (request: { body?: unknown; params?: unknown; query?: unknown }) => {
  const body = request.body as { warehouseId?: string; sourceWarehouseId?: string; destinationWarehouseId?: string } | undefined;
  const query = request.query as { warehouseId?: string } | undefined;
  const params = request.params as { warehouseId?: string } | undefined;
  const id = body?.warehouseId ?? body?.sourceWarehouseId ?? body?.destinationWarehouseId ?? query?.warehouseId ?? params?.warehouseId;
  return id ? { type: 'WAREHOUSE' as const, id } : globalScope();

};
export const adjustmentSchema = z.strictObject({
  warehouseId: z.string().uuid(),
  variantId: z.string().uuid(),
  quantityDelta: z.number().int().min(-100000).max(100000).refine((n) => n !== 0),
  reasonCode: z.string().trim().min(3).max(80),
  idempotencyKey: z.string().trim().min(16).max(160),
});
export const transferSchema = z.strictObject({
  idempotencyKey: z.string().trim().min(16).max(160),
  sourceWarehouseId: z.string().uuid(),
  destinationWarehouseId: z.string().uuid(),
  reason: z.string().trim().min(3).max(500),
  items: z.array(z.strictObject({ variantId: z.string().uuid(), quantity: z.number().int().min(1).max(100000) })).min(1).max(200),
}).refine((v) => v.sourceWarehouseId !== v.destinationWarehouseId, { message: 'Transfer warehouses must differ' });
export const receiveTransferSchema = z.strictObject({
  destinationWarehouseId: z.string().uuid(),
  items: z.array(z.strictObject({ variantId: z.string().uuid(), receivedQuantity: z.number().int().min(0).max(100000) })).min(1).max(200),
  reason: z.string().trim().min(3).max(500),
});
export const countCreateSchema = z.strictObject({
  idempotencyKey: z.string().trim().min(16).max(160),
  warehouseId: z.string().uuid(),
  variantIds: z.array(z.string().uuid()).min(1).max(500),
});
export const countSubmitSchema = z.strictObject({
  warehouseId: z.string().uuid(),
  items: z.array(z.strictObject({ variantId: z.string().uuid(), countedQuantity: z.number().int().min(0).max(1000000), reasonCode: z.string().trim().min(3).max(80).optional() })).min(1).max(500),
});
const uuid = z.string().uuid();

async function staffId(database: Pool, identity: { issuer: string; subject: string }): Promise<string | null> {
  const result = await database.query<{ id: string }>(
    "SELECT id FROM public.app_users WHERE auth_issuer=$1 AND auth_subject=$2 AND user_type='STAFF' AND status='ACTIVE' LIMIT 1",
    [identity.issuer, identity.subject],
  );
  return result.rows[0]?.id ?? null;
}

async function hasWarehouseGrant(database: Pool, identity: { issuer: string; subject: string }, permission: string, warehouseId: string): Promise<boolean> {
  const result = await database.query(
    `SELECT 1 FROM public.user_roles ur JOIN public.app_users u ON u.id=ur.user_id
     JOIN public.roles r ON r.id=ur.role_id AND r.scope_type=ur.scope_type
     JOIN public.role_permissions rp ON rp.role_id=r.id JOIN public.permissions p ON p.id=rp.permission_id
     WHERE u.auth_issuer=$1 AND u.auth_subject=$2 AND u.user_type='STAFF' AND u.status='ACTIVE'
       AND p.code=$3 AND (ur.expires_at IS NULL OR ur.expires_at>now())
       AND ((ur.scope_type='GLOBAL' AND ur.scope_id IS NULL) OR (ur.scope_type='WAREHOUSE' AND ur.scope_id=$4)) LIMIT 1`,
    [identity.issuer,identity.subject,permission,warehouseId]);
  return result.rows.length>0;
}

async function audit(client: import('pg').PoolClient, actorId: string, action: string, entityType: string, entityId: string, before: unknown, after: unknown, reason: string, correlationId: string) {
  await client.query(
    `INSERT INTO public.audit_logs (actor_id, action, entity_type, entity_id, before_json, after_json, reason, correlation_id)
     VALUES ($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7,$8)`,
    [actorId, action, entityType, entityId, before === null ? null : JSON.stringify(before), JSON.stringify(after), reason, correlationId],
  );
}

export const operationsAdminRoutes: FastifyPluginAsync<Options> = async (app, { database }) => {
  app.post('/stock-adjustments', { preHandler: requirePermission(database, 'inventory.adjust', warehouseScope) }, async (request, reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error: { code: 'INVENTORY_UNAVAILABLE', message: 'Inventory operations are unavailable' } });
    const parsed = adjustmentSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: { code: 'VALIDATION_ERROR', message: 'Invalid stock adjustment' } });
    const actorId = await staffId(database, request.identity);
    if (!actorId) return reply.code(403).send({ error: { code: 'STAFF_NOT_PROVISIONED', message: 'Staff account is not provisioned' } });
    const input = parsed.data;
    const client = await database.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [input.idempotencyKey]);
      const duplicate = await client.query<{ id: string; variant_id: string; warehouse_id: string; quantity_delta: number; reason_code: string | null }>(
        'SELECT id,variant_id,warehouse_id,quantity_delta,reason_code FROM public.stock_ledger WHERE idempotency_key=$1 FOR UPDATE', [input.idempotencyKey]);
      if (duplicate.rows[0]) {
        const sameRequest = duplicate.rows[0].variant_id === input.variantId && duplicate.rows[0].warehouse_id === input.warehouseId && Number(duplicate.rows[0].quantity_delta) === input.quantityDelta && duplicate.rows[0].reason_code === input.reasonCode;
        await client.query('COMMIT');
        if (!sameRequest) return reply.code(409).send({ error: { code: 'IDEMPOTENCY_CONFLICT', message: 'Idempotency key was already used for a different adjustment' } });
        return reply.send({ data: { ledgerId: duplicate.rows[0].id, replayed: true } });
      }
      const balance = await client.query<{ on_hand_qty: number; reserved_qty: number; blocked_qty: number }>(
        'SELECT on_hand_qty,reserved_qty,blocked_qty FROM public.stock_balances WHERE variant_id=$1 AND warehouse_id=$2 FOR UPDATE',
        [input.variantId, input.warehouseId],
      );
      const current = balance.rows[0];
      if (!current) {
        if (input.quantityDelta < 0) {
          await client.query('ROLLBACK');
          return reply.code(409).send({ error: { code: 'INSUFFICIENT_STOCK', message: 'Cannot reduce stock without an existing balance' } });
        }
        await client.query('INSERT INTO public.stock_balances (variant_id,warehouse_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [input.variantId,input.warehouseId]);
      }
      const onHand = Number(current?.on_hand_qty ?? 0);
      const reserved = Number(current?.reserved_qty ?? 0);
      const blocked = Number(current?.blocked_qty ?? 0);
      if (onHand + input.quantityDelta < reserved + blocked) {
        await client.query('ROLLBACK');
        return reply.code(409).send({ error: { code: 'STOCK_BELOW_COMMITTED', message: 'Adjustment would reduce stock below reserved and blocked quantities' } });
      }
      await client.query(
        'UPDATE public.stock_balances SET on_hand_qty=on_hand_qty+$1,version=version+1,updated_at=now() WHERE variant_id=$2 AND warehouse_id=$3',
        [input.quantityDelta,input.variantId,input.warehouseId],
      );
      const inserted = await client.query<{ id: string }>(
        `INSERT INTO public.stock_ledger (variant_id,warehouse_id,movement_type,quantity_delta,reference_type,reference_id,idempotency_key,reason_code,actor_id)
         VALUES ($1,$2,'ADJUSTMENT',$3,'MANUAL_ADJUSTMENT',$4,$5,$6,$7) RETURNING id`,
        [input.variantId,input.warehouseId,input.quantityDelta,input.idempotencyKey,input.idempotencyKey,input.reasonCode,actorId],
      );
      await audit(client,actorId,'STOCK_ADJUSTED','STOCK_BALANCE',`${input.variantId}:${input.warehouseId}`,
        { onHandQty:onHand,reservedQty:reserved,blockedQty:blocked },
        { onHandQty:onHand+input.quantityDelta,quantityDelta:input.quantityDelta,ledgerId:inserted.rows[0]?.id },
        input.reasonCode,request.id);
      await client.query('COMMIT');
      return reply.code(201).send({ data: { ledgerId: inserted.rows[0]?.id, replayed: false } });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      request.log.error({ err:error },'Stock adjustment failed');
      return reply.code(500).send({ error: { code:'STOCK_ADJUSTMENT_FAILED',message:'Could not apply stock adjustment' } });
    } finally { client.release(); }
  });

  app.post('/transfers', { preHandler: requirePermission(database,'inventory.transfer',warehouseScope) }, async (request,reply) => {
    if (!database || !request.identity) return reply.code(503).send({ error:{code:'INVENTORY_UNAVAILABLE',message:'Transfers are unavailable'} });
    const parsed=transferSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({error:{code:'VALIDATION_ERROR',message:'Invalid transfer request'}});
    const actorId=await staffId(database,request.identity);
    if (!actorId) return reply.code(403).send({error:{code:'STAFF_NOT_PROVISIONED',message:'Staff account is not provisioned'}});
    const grouped=new Map<string,number>();
    for (const item of parsed.data.items) grouped.set(item.variantId,(grouped.get(item.variantId)??0)+item.quantity);
    if(!await hasWarehouseGrant(database,request.identity,'inventory.transfer',parsed.data.destinationWarehouseId))return reply.code(403).send({error:{code:'DESTINATION_WAREHOUSE_FORBIDDEN',message:'You do not have transfer access to the destination warehouse'}});
    const client=await database.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',[parsed.data.idempotencyKey]);
      const transferHash=createHash('sha256').update(JSON.stringify({sourceWarehouseId:parsed.data.sourceWarehouseId,destinationWarehouseId:parsed.data.destinationWarehouseId,reason:parsed.data.reason,items:[...grouped].sort(([a],[b])=>a.localeCompare(b))})).digest('hex');
      const previous=await client.query<{id:string;transfer_number:string;request_hash:string;status:string}>('SELECT id,transfer_number,request_hash,status FROM public.stock_transfers WHERE idempotency_key=$1',[parsed.data.idempotencyKey]);
      if(previous.rows[0]){await client.query('COMMIT');if(previous.rows[0].request_hash!==transferHash)return reply.code(409).send({error:{code:'IDEMPOTENCY_CONFLICT',message:'Idempotency key was already used for a different transfer'}});return reply.send({data:{transferId:previous.rows[0].id,transferNumber:previous.rows[0].transfer_number,status:previous.rows[0].status,replayed:true}});}
      const transferNumber=`TR-${new Date().toISOString().slice(0,10).replaceAll('-','')}-${randomUUID().slice(0,8).toUpperCase()}`;
      const transfer=await client.query<{id:string}>(
        `INSERT INTO public.stock_transfers (transfer_number,source_warehouse_id,destination_warehouse_id,status,requested_by,idempotency_key,request_hash)
         VALUES ($1,$2,$3,'DRAFT',$4,$5,$6) RETURNING id`,
        [transferNumber,parsed.data.sourceWarehouseId,parsed.data.destinationWarehouseId,actorId,parsed.data.idempotencyKey,transferHash]);
      for (const [variantId,quantity] of grouped) await client.query(
        'INSERT INTO public.stock_transfer_items (transfer_id,variant_id,quantity) VALUES ($1,$2,$3)',
        [transfer.rows[0]?.id,variantId,quantity]);
      await audit(client,actorId,'STOCK_TRANSFER_CREATED','STOCK_TRANSFER',transfer.rows[0]!.id,null,
        {transferNumber,sourceWarehouseId:parsed.data.sourceWarehouseId,destinationWarehouseId:parsed.data.destinationWarehouseId,items:[...grouped].map(([variantId,quantity])=>({variantId,quantity}))},
        parsed.data.reason,request.id);
      await client.query('COMMIT');
      return reply.code(201).send({data:{transferId:transfer.rows[0]?.id,transferNumber,status:'DRAFT'}});
    } catch(error) {
      await client.query('ROLLBACK').catch(()=>undefined);
      request.log.error({err:error},'Stock transfer creation failed');
      return reply.code(500).send({error:{code:'TRANSFER_CREATE_FAILED',message:'Could not create stock transfer'}});
    } finally {client.release();}
  });

  app.post<{Params:{transferId:string};Body:{sourceWarehouseId:string}}>('/transfers/:transferId/dispatch',
    {preHandler:requirePermission(database,'inventory.transfer',warehouseScope)},async(request,reply)=>{
      if(!database||!request.identity)return reply.code(503).send({error:{code:'INVENTORY_UNAVAILABLE',message:'Transfers are unavailable'}});
      const id=uuid.safeParse(request.params.transferId);const sourceId=uuid.safeParse(request.body?.sourceWarehouseId);
      if(!id.success||!sourceId.success)return reply.code(400).send({error:{code:'VALIDATION_ERROR',message:'Invalid transfer id'}});
      const actorId=await staffId(database,request.identity);
      if(!actorId)return reply.code(403).send({error:{code:'STAFF_NOT_PROVISIONED',message:'Staff account is not provisioned'}});
      const client=await database.connect();
      try{
        await client.query('BEGIN');
        const result=await client.query<{id:string;status:string;source_warehouse_id:string;destination_warehouse_id:string;transfer_number:string;requested_by:string|null}>(
          'SELECT id,status,source_warehouse_id,destination_warehouse_id,transfer_number,requested_by FROM public.stock_transfers WHERE id=$1 FOR UPDATE',[id.data]);
        const transfer=result.rows[0];
        if(!transfer){await client.query('ROLLBACK');return reply.code(404).send({error:{code:'TRANSFER_NOT_FOUND',message:'Transfer not found'}});}
        if(transfer.source_warehouse_id!==sourceId.data){await client.query('ROLLBACK');return reply.code(400).send({error:{code:'WAREHOUSE_SCOPE_MISMATCH',message:'Source warehouse does not match transfer'}});}
        if(transfer.status!=='DRAFT'){await client.query('ROLLBACK');return reply.code(409).send({error:{code:'INVALID_TRANSFER_STATE',message:'Only draft transfers can be dispatched'}});}
        if(transfer.requested_by===actorId){await client.query('ROLLBACK');return reply.code(403).send({error:{code:'MAKER_CHECKER_REQUIRED',message:'A different warehouse operator must dispatch this transfer'}});}
        const items=await client.query<{variant_id:string;quantity:number}>('SELECT variant_id,quantity FROM public.stock_transfer_items WHERE transfer_id=$1 ORDER BY variant_id',[id.data]);
        for(const item of items.rows){
          const stock=await client.query(
            'UPDATE public.stock_balances SET on_hand_qty=on_hand_qty-$1,version=version+1,updated_at=now() WHERE variant_id=$2 AND warehouse_id=$3 AND available_qty >= $1 RETURNING id',
            [item.quantity,item.variant_id,transfer.source_warehouse_id]);
          if(!stock.rows[0]){await client.query('ROLLBACK');return reply.code(409).send({error:{code:'INSUFFICIENT_STOCK',message:'Transfer cannot be dispatched because source stock is insufficient'}});}
          await client.query(
            `INSERT INTO public.stock_ledger (variant_id,warehouse_id,movement_type,quantity_delta,reference_type,reference_id,idempotency_key,actor_id,reason_code)
             VALUES ($1,$2,'TRANSFER_OUT',$3,'STOCK_TRANSFER',$4,$5,$6,'TRANSFER_DISPATCH')`,
            [item.variant_id,transfer.source_warehouse_id,-Number(item.quantity),id.data,`transfer:${id.data}:out:${item.variant_id}`,actorId]);
        }
        await client.query("UPDATE public.stock_transfers SET status='IN_TRANSIT',approved_by=$2,updated_at=now() WHERE id=$1",[id.data,actorId]);
        await audit(client,actorId,'STOCK_TRANSFER_DISPATCHED','STOCK_TRANSFER',id.data,{status:'DRAFT'},{status:'IN_TRANSIT'},'Transfer dispatched',request.id);
        await client.query('COMMIT');
        return reply.send({data:{transferId:id.data,status:'IN_TRANSIT'}});
      }catch(error){await client.query('ROLLBACK').catch(()=>undefined);request.log.error({err:error},'Transfer dispatch failed');return reply.code(500).send({error:{code:'TRANSFER_DISPATCH_FAILED',message:'Could not dispatch transfer'}});}
      finally{client.release();}
    });

  app.post<{Params:{transferId:string}}>('/transfers/:transferId/receive',
    {preHandler:requirePermission(database,'inventory.transfer',warehouseScope)},async(request,reply)=>{
      if(!database||!request.identity)return reply.code(503).send({error:{code:'INVENTORY_UNAVAILABLE',message:'Transfers are unavailable'}});
      const id=uuid.safeParse(request.params.transferId);const parsed=receiveTransferSchema.safeParse(request.body);
      if(!id.success||!parsed.success)return reply.code(400).send({error:{code:'VALIDATION_ERROR',message:'Invalid transfer receipt'}});
      const actorId=await staffId(database,request.identity);
      if(!actorId)return reply.code(403).send({error:{code:'STAFF_NOT_PROVISIONED',message:'Staff account is not provisioned'}});
      const quantities=new Map(parsed.data.items.map(x=>[x.variantId,x.receivedQuantity]));
      const client=await database.connect();
      try{
        await client.query('BEGIN');
        const result=await client.query<{id:string;status:string;destination_warehouse_id:string;approved_by:string|null}>('SELECT id,status,destination_warehouse_id,approved_by FROM public.stock_transfers WHERE id=$1 FOR UPDATE',[id.data]);
        const transfer=result.rows[0];
        if(!transfer){await client.query('ROLLBACK');return reply.code(404).send({error:{code:'TRANSFER_NOT_FOUND',message:'Transfer not found'}});}
        if(transfer.destination_warehouse_id!==parsed.data.destinationWarehouseId){await client.query('ROLLBACK');return reply.code(400).send({error:{code:'WAREHOUSE_SCOPE_MISMATCH',message:'Destination warehouse does not match transfer'}});}
        if(transfer.status!=='IN_TRANSIT'){await client.query('ROLLBACK');return reply.code(409).send({error:{code:'INVALID_TRANSFER_STATE',message:'Only in-transit transfers can be received'}});}
        if(transfer.approved_by===actorId){await client.query('ROLLBACK');return reply.code(403).send({error:{code:'MAKER_CHECKER_REQUIRED',message:'A different warehouse operator must confirm transfer receipt'}});}
        const items=await client.query<{variant_id:string;quantity:number}>('SELECT variant_id,quantity FROM public.stock_transfer_items WHERE transfer_id=$1 ORDER BY variant_id',[id.data]);
        if(items.rows.length!==quantities.size||items.rows.some(x=>!quantities.has(x.variant_id)||(quantities.get(x.variant_id)??-1)!==Number(x.quantity))){
          await client.query('ROLLBACK');return reply.code(400).send({error:{code:'INVALID_RECEIPT_QUANTITIES',message:'Receipt quantities must match the complete dispatched quantities'}});
        }
        for(const item of items.rows){
          const received=quantities.get(item.variant_id)??0;
          await client.query('INSERT INTO public.stock_balances (variant_id,warehouse_id) VALUES ($1,$2) ON CONFLICT DO NOTHING',[item.variant_id,transfer.destination_warehouse_id]);
          if(received>0){
            await client.query('UPDATE public.stock_balances SET on_hand_qty=on_hand_qty+$1,version=version+1,updated_at=now() WHERE variant_id=$2 AND warehouse_id=$3',[received,item.variant_id,transfer.destination_warehouse_id]);
            await client.query(
              `INSERT INTO public.stock_ledger (variant_id,warehouse_id,movement_type,quantity_delta,reference_type,reference_id,idempotency_key,actor_id,reason_code)
               VALUES ($1,$2,'TRANSFER_IN',$3,'STOCK_TRANSFER',$4,$5,$6,'TRANSFER_RECEIPT')`,
              [item.variant_id,transfer.destination_warehouse_id,received,id.data,`transfer:${id.data}:in:${item.variant_id}`,actorId]);
          }
          await client.query('UPDATE public.stock_transfer_items SET received_quantity=$1 WHERE transfer_id=$2 AND variant_id=$3',[received,id.data,item.variant_id]);
        }
        await client.query("UPDATE public.stock_transfers SET status='RECEIVED',updated_at=now() WHERE id=$1",[id.data]);
        await audit(client,actorId,'STOCK_TRANSFER_RECEIVED','STOCK_TRANSFER',id.data,{status:'IN_TRANSIT'},{status:'RECEIVED',items:parsed.data.items},parsed.data.reason,request.id);
        await client.query('COMMIT');return reply.send({data:{transferId:id.data,status:'RECEIVED'}});
      }catch(error){await client.query('ROLLBACK').catch(()=>undefined);request.log.error({err:error},'Transfer receipt failed');return reply.code(500).send({error:{code:'TRANSFER_RECEIPT_FAILED',message:'Could not receive transfer'}});}
      finally{client.release();}
    });

  app.post('/cycle-counts', {preHandler:requirePermission(database,'inventory.count.create',warehouseScope)}, async(request,reply)=>{
    if(!database||!request.identity)return reply.code(503).send({error:{code:'INVENTORY_UNAVAILABLE',message:'Cycle counts are unavailable'}});
    const parsed=countCreateSchema.safeParse(request.body);if(!parsed.success)return reply.code(400).send({error:{code:'VALIDATION_ERROR',message:'Invalid cycle count'}});
    const actorId=await staffId(database,request.identity);if(!actorId)return reply.code(403).send({error:{code:'STAFF_NOT_PROVISIONED',message:'Staff account is not provisioned'}});
    const client=await database.connect();
    try{
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',[parsed.data.idempotencyKey]);
      const countHash=createHash('sha256').update(JSON.stringify({warehouseId:parsed.data.warehouseId,variantIds:[...new Set(parsed.data.variantIds)].sort()})).digest('hex');
      const previous=await client.query<{id:string;count_number:string;request_hash:string;status:string}>('SELECT id,count_number,request_hash,status FROM public.stock_counts WHERE idempotency_key=$1',[parsed.data.idempotencyKey]);
      if(previous.rows[0]){await client.query('COMMIT');if(previous.rows[0].request_hash!==countHash)return reply.code(409).send({error:{code:'IDEMPOTENCY_CONFLICT',message:'Idempotency key was already used for a different cycle count'}});return reply.send({data:{countId:previous.rows[0].id,countNumber:previous.rows[0].count_number,status:previous.rows[0].status,replayed:true}});}
      const countNumber=`CC-${new Date().toISOString().slice(0,10).replaceAll('-','')}-${randomUUID().slice(0,8).toUpperCase()}`;
      const count=await client.query<{id:string}>("INSERT INTO public.stock_counts (warehouse_id,count_number,status,idempotency_key,request_hash) VALUES ($1,$2,'IN_PROGRESS',$3,$4) RETURNING id",[parsed.data.warehouseId,countNumber,parsed.data.idempotencyKey,countHash]);
      const ids=[...new Set(parsed.data.variantIds)];
      for(const variantId of ids){
        await client.query('INSERT INTO public.stock_balances (variant_id,warehouse_id) VALUES ($1,$2) ON CONFLICT DO NOTHING',[variantId,parsed.data.warehouseId]);
        const snap=await client.query<{on_hand_qty:number;version:number}>('SELECT on_hand_qty,version FROM public.stock_balances WHERE warehouse_id=$1 AND variant_id=$2 FOR UPDATE',[parsed.data.warehouseId,variantId]);
        await client.query('INSERT INTO public.stock_count_items (stock_count_id,variant_id,system_qty,snapshot_version) VALUES ($1,$2,$3,$4)',[count.rows[0]?.id,variantId,Number(snap.rows[0]?.on_hand_qty??0),Number(snap.rows[0]?.version??0)]);
      }
      await audit(client,actorId,'CYCLE_COUNT_CREATED','STOCK_COUNT',count.rows[0]!.id,null,{countNumber,warehouseId:parsed.data.warehouseId,itemCount:ids.length},'Cycle count started',request.id);
      await client.query('COMMIT');return reply.code(201).send({data:{countId:count.rows[0]?.id,countNumber,status:'IN_PROGRESS'}});
    }catch(error){await client.query('ROLLBACK').catch(()=>undefined);request.log.error({err:error},'Cycle count creation failed');return reply.code(500).send({error:{code:'CYCLE_COUNT_CREATE_FAILED',message:'Could not create cycle count'}});}
    finally{client.release();}
  });

  app.post<{Params:{countId:string}}>('/cycle-counts/:countId/submit',
    {preHandler:requirePermission(database,'inventory.count.submit',warehouseScope)},async(request,reply)=>{
      if(!database||!request.identity)return reply.code(503).send({error:{code:'INVENTORY_UNAVAILABLE',message:'Cycle counts are unavailable'}});
      const id=uuid.safeParse(request.params.countId);const parsed=countSubmitSchema.safeParse(request.body);
      if(!id.success||!parsed.success)return reply.code(400).send({error:{code:'VALIDATION_ERROR',message:'Invalid cycle count submission'}});
      const actorId=await staffId(database,request.identity);if(!actorId)return reply.code(403).send({error:{code:'STAFF_NOT_PROVISIONED',message:'Staff account is not provisioned'}});
      const client=await database.connect();
      try{
        await client.query('BEGIN');
        const count=await client.query<{id:string;status:string;warehouse_id:string}>('SELECT id,status,warehouse_id FROM public.stock_counts WHERE id=$1 FOR UPDATE',[id.data]);
        if(!count.rows[0]){await client.query('ROLLBACK');return reply.code(404).send({error:{code:'COUNT_NOT_FOUND',message:'Cycle count not found'}});}
        if(count.rows[0].warehouse_id!==parsed.data.warehouseId){await client.query('ROLLBACK');return reply.code(400).send({error:{code:'WAREHOUSE_SCOPE_MISMATCH',message:'Warehouse does not match cycle count'}});}
        if(count.rows[0].status!=='IN_PROGRESS'){await client.query('ROLLBACK');return reply.code(409).send({error:{code:'INVALID_COUNT_STATE',message:'Only in-progress counts can be submitted'}});}
        const items=await client.query<{variant_id:string}>('SELECT variant_id FROM public.stock_count_items WHERE stock_count_id=$1',[id.data]);
        const supplied=new Map(parsed.data.items.map(x=>[x.variantId,x]));
        if(items.rows.length!==supplied.size||items.rows.some(x=>!supplied.has(x.variant_id))){await client.query('ROLLBACK');return reply.code(400).send({error:{code:'COUNT_ITEMS_MISMATCH',message:'Submit a count for every item exactly once'}});}
        for(const item of parsed.data.items)await client.query('UPDATE public.stock_count_items SET counted_qty=$1,reason_code=$2 WHERE stock_count_id=$3 AND variant_id=$4',[item.countedQuantity,item.reasonCode??null,id.data,item.variantId]);
        await client.query("UPDATE public.stock_counts SET status='SUBMITTED',submitted_by=$2,counted_at=now(),updated_at=now() WHERE id=$1",[id.data,actorId]);
        await audit(client,actorId,'CYCLE_COUNT_SUBMITTED','STOCK_COUNT',id.data,{status:'IN_PROGRESS'},{status:'SUBMITTED',items:parsed.data.items},'Physical count submitted',request.id);
        await client.query('COMMIT');return reply.send({data:{countId:id.data,status:'SUBMITTED'}});
      }catch(error){await client.query('ROLLBACK').catch(()=>undefined);request.log.error({err:error},'Cycle count submission failed');return reply.code(500).send({error:{code:'CYCLE_COUNT_SUBMIT_FAILED',message:'Could not submit cycle count'}});}
      finally{client.release();}
    });

  app.post<{Params:{countId:string}}>('/cycle-counts/:countId/approve',
    {preHandler:requirePermission(database,'inventory.count.approve',warehouseScope)},async(request,reply)=>{
      if(!database||!request.identity)return reply.code(503).send({error:{code:'INVENTORY_UNAVAILABLE',message:'Cycle count approval is unavailable'}});
      const id=uuid.safeParse(request.params.countId);const scopeBody=z.strictObject({warehouseId:uuid}).safeParse(request.body);if(!id.success||!scopeBody.success)return reply.code(400).send({error:{code:'VALIDATION_ERROR',message:'Invalid cycle count approval'}});
      const actorId=await staffId(database,request.identity);if(!actorId)return reply.code(403).send({error:{code:'STAFF_NOT_PROVISIONED',message:'Staff account is not provisioned'}});
      const client=await database.connect();
      try{
        await client.query('BEGIN');
        const count=await client.query<{id:string;status:string;warehouse_id:string;submitted_by:string|null}>('SELECT id,status,warehouse_id,submitted_by FROM public.stock_counts WHERE id=$1 FOR UPDATE',[id.data]);
        if(!count.rows[0]){await client.query('ROLLBACK');return reply.code(404).send({error:{code:'COUNT_NOT_FOUND',message:'Cycle count not found'}});}
        if(count.rows[0].warehouse_id!==scopeBody.data.warehouseId){await client.query('ROLLBACK');return reply.code(400).send({error:{code:'WAREHOUSE_SCOPE_MISMATCH',message:'Warehouse does not match cycle count'}});}
        if(count.rows[0].status!=='SUBMITTED'){await client.query('ROLLBACK');return reply.code(409).send({error:{code:'INVALID_COUNT_STATE',message:'Only submitted counts can be approved'}});}
        if(count.rows[0].submitted_by===actorId){await client.query('ROLLBACK');return reply.code(403).send({error:{code:'MAKER_CHECKER_REQUIRED',message:'A different staff member must approve the cycle count'}});}
        const items=await client.query<{variant_id:string;system_qty:number;counted_qty:number;reason_code:string|null;snapshot_version:number}>('SELECT variant_id,system_qty,counted_qty,reason_code,snapshot_version FROM public.stock_count_items WHERE stock_count_id=$1 ORDER BY variant_id',[id.data]);
        if(items.rows.some(x=>x.counted_qty===null)){await client.query('ROLLBACK');return reply.code(409).send({error:{code:'COUNT_INCOMPLETE',message:'All count lines must have a physical quantity'}});}
        for(const item of items.rows){
          const delta=Number(item.counted_qty)-Number(item.system_qty);if(!item.reason_code && Number(item.counted_qty)!==Number(item.system_qty)){await client.query('ROLLBACK');return reply.code(409).send({error:{code:'COUNT_VARIANCE_REASON_REQUIRED',message:'Every stock variance requires an explicit reason before approval'}});}
          const balance=await client.query('SELECT on_hand_qty,reserved_qty,blocked_qty,version FROM public.stock_balances WHERE variant_id=$1 AND warehouse_id=$2 FOR UPDATE',[item.variant_id,count.rows[0].warehouse_id]);
          const current=balance.rows[0];
          if(!current||Number(current.version)!==Number(item.snapshot_version)||Number(current.on_hand_qty)+delta<Number(current.reserved_qty)+Number(current.blocked_qty)){await client.query('ROLLBACK');return reply.code(409).send({error:{code:'COUNT_VARIANCE_CONFLICT',message:'Count snapshot is stale or conflicts with reservations/blocked stock; recount before approval'}});}
          if(delta===0)continue;
          await client.query('UPDATE public.stock_balances SET on_hand_qty=on_hand_qty+$1,version=version+1,updated_at=now() WHERE variant_id=$2 AND warehouse_id=$3',[delta,item.variant_id,count.rows[0].warehouse_id]);
          await client.query(
            `INSERT INTO public.stock_ledger (variant_id,warehouse_id,movement_type,quantity_delta,reference_type,reference_id,idempotency_key,reason_code,actor_id)
             VALUES ($1,$2,'ADJUSTMENT',$3,'STOCK_COUNT',$4,$5,$6,$7)`,
            [item.variant_id,count.rows[0].warehouse_id,delta,id.data,`count:${id.data}:${item.variant_id}`,item.reason_code??'CYCLE_COUNT_VARIANCE',actorId]);
        }
        await client.query("UPDATE public.stock_counts SET status='APPROVED',approved_by=$2,updated_at=now() WHERE id=$1",[id.data,actorId]);
        await audit(client,actorId,'CYCLE_COUNT_APPROVED','STOCK_COUNT',id.data,{status:'SUBMITTED'},{status:'APPROVED',itemCount:items.rows.length},'Cycle count variance approved',request.id);
        await client.query('COMMIT');return reply.send({data:{countId:id.data,status:'APPROVED'}});
      }catch(error){await client.query('ROLLBACK').catch(()=>undefined);request.log.error({err:error},'Cycle count approval failed');return reply.code(500).send({error:{code:'CYCLE_COUNT_APPROVE_FAILED',message:'Could not approve cycle count'}});}
      finally{client.release();}
    });

  app.get('/transfers', {preHandler:requirePermission(database,'inventory.transfer',warehouseScope)}, async(request,reply)=>{
    if(!database)return reply.code(503).send({error:{code:'INVENTORY_UNAVAILABLE',message:'Transfers are unavailable'}});
    const query=z.strictObject({warehouseId:uuid}).safeParse(request.query);
    if(!query.success)return reply.code(400).send({error:{code:'VALIDATION_ERROR',message:'A warehouse scope is required'}});
    const result=await database.query(
      `SELECT st.id,st.transfer_number AS "transferNumber",st.status,st.created_at AS "createdAt",st.source_warehouse_id AS "sourceWarehouseId",st.destination_warehouse_id AS "destinationWarehouseId",
        sw.code AS "sourceWarehouseCode",sw.name AS "sourceWarehouseName",
        dw.code AS "destinationWarehouseCode",dw.name AS "destinationWarehouseName",
        st.requested_by AS "requestedBy",st.approved_by AS "dispatchedBy",
        COALESCE(json_agg(json_build_object('variantId',sti.variant_id,'quantity',sti.quantity,'receivedQuantity',sti.received_quantity)) FILTER (WHERE sti.id IS NOT NULL),'[]'::json) AS items
       FROM public.stock_transfers st JOIN public.warehouses sw ON sw.id=st.source_warehouse_id
       JOIN public.warehouses dw ON dw.id=st.destination_warehouse_id
       LEFT JOIN public.stock_transfer_items sti ON sti.transfer_id=st.id
       WHERE st.source_warehouse_id=$1 OR st.destination_warehouse_id=$1
       GROUP BY st.id,sw.code,sw.name,dw.code,dw.name ORDER BY st.created_at DESC LIMIT 100`,
      [query.data.warehouseId]);
    return reply.send({data:result.rows});
  });

  app.get('/cycle-counts', {preHandler:requirePermission(database,'inventory.read',warehouseScope)}, async(request,reply)=>{
    if(!database)return reply.code(503).send({error:{code:'INVENTORY_UNAVAILABLE',message:'Cycle counts are unavailable'}});
    const query=z.strictObject({warehouseId:uuid}).safeParse(request.query);
    if(!query.success)return reply.code(400).send({error:{code:'VALIDATION_ERROR',message:'A warehouse scope is required'}});
    const result=await database.query(
      `SELECT sc.id,sc.count_number AS "countNumber",sc.status,sc.created_at AS "createdAt",
        sc.submitted_by AS "submittedBy",sc.approved_by AS "approvedBy",w.code AS "warehouseCode",w.name AS "warehouseName",
        COUNT(sci.id)::int AS "itemCount",
        COALESCE(json_agg(json_build_object('variantId',sci.variant_id,'systemQuantity',sci.system_qty,'countedQuantity',sci.counted_qty,'reasonCode',sci.reason_code)) FILTER (WHERE sci.id IS NOT NULL),'[]'::json) AS items
       FROM public.stock_counts sc JOIN public.warehouses w ON w.id=sc.warehouse_id
       LEFT JOIN public.stock_count_items sci ON sci.stock_count_id=sc.id
       WHERE sc.warehouse_id=$1 GROUP BY sc.id,w.code,w.name ORDER BY sc.created_at DESC LIMIT 100`,
      [query.data.warehouseId]);
    return reply.send({data:result.rows});
  });

  app.get('/goods-receipts', {preHandler:requirePermission(database,'production.order.manage',globalScope)}, async(request,reply)=>{
    if(!database)return reply.code(503).send({error:{code:'PROCUREMENT_UNAVAILABLE',message:'Goods receipts are unavailable'}});
    const result=await database.query(
      `SELECT gr.id,gr.receipt_number AS "receiptNumber",gr.status,gr.received_at AS "receivedAt",
        po.po_number AS "purchaseOrderNumber",w.code AS "warehouseCode",w.name AS "warehouseName",
        COALESCE(json_agg(json_build_object('variantId',poi.variant_id,'receivedQuantity',gri.received_qty,'acceptedQuantity',gri.accepted_qty,'rejectedQuantity',gri.rejected_qty)) FILTER (WHERE gri.id IS NOT NULL),'[]'::json) AS items
       FROM public.goods_receipts gr JOIN public.purchase_orders po ON po.id=gr.purchase_order_id
       JOIN public.warehouses w ON w.id=gr.warehouse_id
       LEFT JOIN public.goods_receipt_items gri ON gri.goods_receipt_id=gr.id
       LEFT JOIN public.purchase_order_items poi ON poi.id=gri.purchase_order_item_id
       GROUP BY gr.id,po.po_number,w.code,w.name ORDER BY gr.received_at DESC LIMIT 100`);
    return reply.send({data:result.rows});
  });

  app.get('/purchase-orders', {preHandler:requirePermission(database,'procurement.purchase_order.read',globalScope)}, async(request,reply)=>{
    if(!database)return reply.code(503).send({error:{code:'PROCUREMENT_UNAVAILABLE',message:'Purchase orders are unavailable'}});
    const result=await database.query(
      `SELECT po.id,po.po_number AS "poNumber",po.status,po.currency,po.subtotal_minor::text AS "subtotalMinor",
        po.tax_minor::text AS "taxMinor",po.total_minor::text AS "totalMinor",po.expected_at AS "expectedAt",
        po.created_at AS "createdAt",s.supplier_code AS "supplierCode",s.legal_name AS "supplierName",
        w.code AS "warehouseCode",w.name AS "warehouseName"
       FROM public.purchase_orders po JOIN public.suppliers s ON s.id=po.supplier_id
       JOIN public.warehouses w ON w.id=po.warehouse_id ORDER BY po.created_at DESC LIMIT 100`);
    return reply.send({data:result.rows});
  });


  app.get('/suppliers', {preHandler:requirePermission(database,'procurement.purchase_order.write',globalScope)}, async(_request,reply)=>{
    if(!database)return reply.code(503).send({error:{code:'PROCUREMENT_UNAVAILABLE',message:'Supplier directory is unavailable'}});
    const result=await database.query(
      "SELECT id, supplier_code AS \"supplierCode\", legal_name AS \"legalName\" FROM public.suppliers WHERE status='ACTIVE' ORDER BY supplier_code LIMIT 200",
    );
    return reply.send({data:result.rows});
  });

  app.get('/purchase-order-variants', {preHandler:requirePermission(database,'procurement.purchase_order.write',globalScope)}, async(_request,reply)=>{
    if(!database)return reply.code(503).send({error:{code:'PROCUREMENT_UNAVAILABLE',message:'Purchase order catalogue is unavailable'}});
    const result=await database.query(
      `SELECT pv.id AS "variantId", pv.sku, pv.variant_name AS "variantName", p.name AS "productName"
       FROM public.product_variants pv JOIN public.products p ON p.id=pv.product_id
       WHERE pv.status='ACTIVE' AND p.status='ACTIVE'
       ORDER BY p.name,pv.sku LIMIT 1000`,
    );
    return reply.send({data:result.rows});
  });

  app.get<{Params:{purchaseOrderId:string}}>('/purchase-orders/:purchaseOrderId', {preHandler:requirePermission(database,'procurement.purchase_order.read',globalScope)}, async(request,reply)=>{
    if(!database)return reply.code(503).send({error:{code:'PROCUREMENT_UNAVAILABLE',message:'Purchase order detail is unavailable'}});
    const id=z.string().uuid().safeParse(request.params.purchaseOrderId);
    if(!id.success)return reply.code(400).send({error:{code:'VALIDATION_ERROR',message:'Invalid purchase order id'}});
    const header=await database.query(
      `SELECT po.id,po.po_number AS "poNumber",po.status,po.expected_at AS "expectedAt",
        s.legal_name AS "supplierName",w.name AS "warehouseName"
       FROM public.purchase_orders po JOIN public.suppliers s ON s.id=po.supplier_id
       JOIN public.warehouses w ON w.id=po.warehouse_id WHERE po.id=$1`,
      [id.data],
    );
    if(!header.rows[0])return reply.code(404).send({error:{code:'PURCHASE_ORDER_NOT_FOUND',message:'Purchase order not found'}});
    const items=await database.query(
      `SELECT poi.variant_id AS "variantId",pv.sku,p.name AS "productName",
        poi.ordered_qty AS "orderedQuantity",poi.received_qty AS "receivedQuantity",
        (poi.ordered_qty-poi.received_qty) AS "outstandingQuantity",
        poi.unit_cost_minor::text AS "unitCostMinor",poi.tax_minor::text AS "taxMinor"
       FROM public.purchase_order_items poi
       JOIN public.product_variants pv ON pv.id=poi.variant_id
       JOIN public.products p ON p.id=pv.product_id
       WHERE poi.purchase_order_id=$1 ORDER BY pv.sku`,
      [id.data],
    );
    return reply.send({data:{...header.rows[0],items:items.rows}});
  });

  app.post('/purchase-orders', {preHandler:requirePermission(database,'procurement.purchase_order.write',globalScope)}, async(request,reply)=>{
    if(!database||!request.identity)return reply.code(503).send({error:{code:'PROCUREMENT_UNAVAILABLE',message:'Purchase orders are unavailable'}});
    const schema=z.strictObject({
      idempotencyKey:z.string().trim().min(16).max(160),supplierId:uuid,warehouseId:uuid,expectedAt:z.string().datetime().optional(),
      items:z.array(z.strictObject({variantId:uuid,quantity:z.number().int().min(1).max(100000),unitCostMinor:z.number().int().min(0).max(1000000000),taxMinor:z.number().int().min(0).max(1000000000)})).min(1).max(200),
    });
    const parsed=schema.safeParse(request.body);
    if(!parsed.success)return reply.code(400).send({error:{code:'VALIDATION_ERROR',message:'Invalid purchase order'}});
    const actorId=await staffId(database,request.identity);if(!actorId)return reply.code(403).send({error:{code:'STAFF_NOT_PROVISIONED',message:'Staff account is not provisioned'}});
    const grouped=new Map<string,{quantity:number;unitCostMinor:number;taxMinor:number}>();
    for(const line of parsed.data.items){
      const existing=grouped.get(line.variantId);
      if(existing&&(existing.unitCostMinor!==line.unitCostMinor||existing.taxMinor!==line.taxMinor))return reply.code(400).send({error:{code:'DUPLICATE_VARIANT',message:'Duplicate SKU lines must use the same unit cost and tax'}});
      grouped.set(line.variantId,{quantity:(existing?.quantity??0)+line.quantity,unitCostMinor:line.unitCostMinor,taxMinor:line.taxMinor});
    }
    const subtotal=[...grouped.values()].reduce((sum,line)=>sum+line.quantity*line.unitCostMinor,0);
    const tax=[...grouped.values()].reduce((sum,line)=>sum+line.taxMinor,0);
    if(!Number.isSafeInteger(subtotal)||!Number.isSafeInteger(tax)||!Number.isSafeInteger(subtotal+tax))return reply.code(400).send({error:{code:'AMOUNT_OUT_OF_RANGE',message:'Purchase order amount exceeds supported range'}});
    const poHash=createHash('sha256').update(JSON.stringify({supplierId:parsed.data.supplierId,warehouseId:parsed.data.warehouseId,expectedAt:parsed.data.expectedAt??null,items:[...grouped].sort(([a],[b])=>a.localeCompare(b))})).digest('hex');
    const client=await database.connect();
    try{
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',[parsed.data.idempotencyKey]);
      const prior=await client.query<{id:string;po_number:string;status:string;request_hash:string}>('SELECT id,po_number,status,request_hash FROM public.purchase_orders WHERE idempotency_key=$1',[parsed.data.idempotencyKey]);
      if(prior.rows[0]){await client.query('COMMIT');if(prior.rows[0].request_hash!==poHash)return reply.code(409).send({error:{code:'IDEMPOTENCY_CONFLICT',message:'Idempotency key was already used for a different purchase order'}});return reply.send({data:{purchaseOrderId:prior.rows[0].id,poNumber:prior.rows[0].po_number,status:prior.rows[0].status,replayed:true}});}
      const supplier=await client.query("SELECT id FROM public.suppliers WHERE id=$1 AND status='ACTIVE' FOR SHARE",[parsed.data.supplierId]);
      const warehouse=await client.query("SELECT id FROM public.warehouses WHERE id=$1 AND active=true FOR SHARE",[parsed.data.warehouseId]);
      if(!supplier.rows[0]||!warehouse.rows[0]){await client.query('ROLLBACK');return reply.code(400).send({error:{code:'INVALID_SUPPLIER_OR_WAREHOUSE',message:'Select an active supplier and warehouse'}});}
      const poNumber=`PO-${new Date().toISOString().slice(0,10).replaceAll('-','')}-${randomUUID().slice(0,8).toUpperCase()}`;
      const po=await client.query<{id:string}>(`INSERT INTO public.purchase_orders
        (po_number,supplier_id,warehouse_id,status,expected_at,created_by,subtotal_minor,tax_minor,total_minor,idempotency_key,request_hash)
        VALUES ($1,$2,$3,'PENDING_APPROVAL',$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
        [poNumber,parsed.data.supplierId,parsed.data.warehouseId,parsed.data.expectedAt??null,actorId,subtotal,tax,subtotal+tax,parsed.data.idempotencyKey,poHash]);
      for(const [variantId,line] of grouped)await client.query(
        'INSERT INTO public.purchase_order_items (purchase_order_id,variant_id,ordered_qty,unit_cost_minor,tax_minor) VALUES ($1,$2,$3,$4,$5)',
        [po.rows[0]?.id,variantId,line.quantity,line.unitCostMinor,line.taxMinor]);
      await audit(client,actorId,'PURCHASE_ORDER_CREATED','PURCHASE_ORDER',po.rows[0]!.id,null,{poNumber,status:'PENDING_APPROVAL',subtotalMinor:subtotal,taxMinor:tax,totalMinor:subtotal+tax,itemCount:grouped.size},'Purchase order submitted for approval',request.id);
      await client.query('COMMIT');return reply.code(201).send({data:{purchaseOrderId:po.rows[0]?.id,poNumber,status:'PENDING_APPROVAL',totalMinor:subtotal+tax}});
    }catch(error){await client.query('ROLLBACK').catch(()=>undefined);request.log.error({err:error},'Purchase order creation failed');return reply.code(500).send({error:{code:'PURCHASE_ORDER_CREATE_FAILED',message:'Could not create purchase order'}});}
    finally{client.release();}
  });

  app.post<{Params:{purchaseOrderId:string}}>('/purchase-orders/:purchaseOrderId/approve',
    {preHandler:requirePermission(database,'procurement.purchase_order.approve',globalScope)},async(request,reply)=>{
      if(!database||!request.identity)return reply.code(503).send({error:{code:'PROCUREMENT_UNAVAILABLE',message:'Purchase order approval is unavailable'}});
      const id=uuid.safeParse(request.params.purchaseOrderId);if(!id.success)return reply.code(400).send({error:{code:'VALIDATION_ERROR',message:'Invalid purchase order id'}});
      const actorId=await staffId(database,request.identity);if(!actorId)return reply.code(403).send({error:{code:'STAFF_NOT_PROVISIONED',message:'Staff account is not provisioned'}});
      const client=await database.connect();
      try{
        await client.query('BEGIN');
        const result=await client.query<{id:string;status:string;created_by:string|null;po_number:string}>('SELECT id,status,created_by,po_number FROM public.purchase_orders WHERE id=$1 FOR UPDATE',[id.data]);
        const po=result.rows[0];
        if(!po){await client.query('ROLLBACK');return reply.code(404).send({error:{code:'PURCHASE_ORDER_NOT_FOUND',message:'Purchase order not found'}});}
        if(po.status!=='PENDING_APPROVAL'){await client.query('ROLLBACK');return reply.code(409).send({error:{code:'INVALID_PURCHASE_ORDER_STATE',message:'Only pending purchase orders can be approved'}});}
        if(po.created_by===actorId){await client.query('ROLLBACK');return reply.code(403).send({error:{code:'MAKER_CHECKER_REQUIRED',message:'A different staff member must approve this purchase order'}});}
        await client.query("UPDATE public.purchase_orders SET status='APPROVED',approved_by=$2,ordered_at=now(),updated_at=now() WHERE id=$1",[id.data,actorId]);
        await audit(client,actorId,'PURCHASE_ORDER_APPROVED','PURCHASE_ORDER',id.data,{status:po.status},{status:'APPROVED',poNumber:po.po_number},'Purchase order approved',request.id);
        await client.query('COMMIT');return reply.send({data:{purchaseOrderId:id.data,status:'APPROVED'}});
      }catch(error){await client.query('ROLLBACK').catch(()=>undefined);request.log.error({err:error},'Purchase order approval failed');return reply.code(500).send({error:{code:'PURCHASE_ORDER_APPROVE_FAILED',message:'Could not approve purchase order'}});}
      finally{client.release();}
    });

  app.post<{Params:{purchaseOrderId:string}}>('/purchase-orders/:purchaseOrderId/receipts',
    {preHandler:requirePermission(database,'procurement.purchase_order.write',globalScope)},async(request,reply)=>{
      if(!database||!request.identity)return reply.code(503).send({error:{code:'PROCUREMENT_UNAVAILABLE',message:'Goods receipt is unavailable'}});
      const id=uuid.safeParse(request.params.purchaseOrderId);
      const schema=z.strictObject({idempotencyKey:z.string().trim().min(16).max(160),items:z.array(z.strictObject({variantId:uuid,receivedQuantity:z.number().int().min(0).max(100000)})).min(1).max(200)});
      const parsed=schema.safeParse(request.body);
      if(!id.success||!parsed.success)return reply.code(400).send({error:{code:'VALIDATION_ERROR',message:'Invalid goods receipt'}});
      const actorId=await staffId(database,request.identity);if(!actorId)return reply.code(403).send({error:{code:'STAFF_NOT_PROVISIONED',message:'Staff account is not provisioned'}});
      const grouped=new Map<string,number>();for(const line of parsed.data.items)grouped.set(line.variantId,(grouped.get(line.variantId)??0)+line.receivedQuantity);
      const client=await database.connect();
      try{
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',[parsed.data.idempotencyKey]);
        const requestHash=createHash('sha256').update(JSON.stringify({purchaseOrderId:id.data,items:[...grouped].sort(([a],[b])=>a.localeCompare(b))})).digest('hex');
        const prior=await client.query<{id:string;receipt_number:string;request_hash:string}>('SELECT id,receipt_number,request_hash FROM public.goods_receipts WHERE idempotency_key=$1',[parsed.data.idempotencyKey]);
        if(prior.rows[0]){await client.query('COMMIT');if(prior.rows[0].request_hash!==requestHash)return reply.code(409).send({error:{code:'IDEMPOTENCY_CONFLICT',message:'Idempotency key was already used for a different receipt'}});return reply.send({data:{receiptId:prior.rows[0].id,receiptNumber:prior.rows[0].receipt_number,replayed:true}});}
        const poResult=await client.query<{id:string;status:string;warehouse_id:string;po_number:string}>('SELECT id,status,warehouse_id,po_number FROM public.purchase_orders WHERE id=$1 FOR UPDATE',[id.data]);
        const po=poResult.rows[0];
        if(!po){await client.query('ROLLBACK');return reply.code(404).send({error:{code:'PURCHASE_ORDER_NOT_FOUND',message:'Purchase order not found'}});}
        if(!['APPROVED','SENT','PARTIALLY_RECEIVED'].includes(po.status)){await client.query('ROLLBACK');return reply.code(409).send({error:{code:'INVALID_PURCHASE_ORDER_STATE',message:'Purchase order is not approved for receiving'}});}
        const poItems=await client.query<{id:string;variant_id:string;ordered_qty:number;received_qty:number}>('SELECT id,variant_id,ordered_qty,received_qty FROM public.purchase_order_items WHERE purchase_order_id=$1 ORDER BY variant_id FOR UPDATE',[id.data]);
        if(poItems.rows.length!==grouped.size||poItems.rows.some(line=>!grouped.has(line.variant_id)||Number(line.received_qty)+(grouped.get(line.variant_id)??0)>Number(line.ordered_qty))||![...grouped.values()].some(quantity=>quantity>0)){
          await client.query('ROLLBACK');return reply.code(409).send({error:{code:'RECEIPT_QUANTITY_EXCEEDED',message:'Receipt lines must match PO SKUs and cannot exceed outstanding quantities'}});}
        const receiptNumber=`GR-${new Date().toISOString().slice(0,10).replaceAll('-','')}-${randomUUID().slice(0,8).toUpperCase()}`;
        const receipt=await client.query<{id:string}>(`INSERT INTO public.goods_receipts (receipt_number,purchase_order_id,warehouse_id,received_by,status,idempotency_key,request_hash)
          VALUES ($1,$2,$3,$4,'QC_PENDING',$5,$6) RETURNING id`,[receiptNumber,id.data,po.warehouse_id,actorId,parsed.data.idempotencyKey,requestHash]);
        for(const line of poItems.rows){const received=grouped.get(line.variant_id)!;
          if(received>0){
            await client.query('INSERT INTO public.goods_receipt_items (goods_receipt_id,purchase_order_item_id,received_qty,accepted_qty,rejected_qty) VALUES ($1,$2,$3,0,0)',[receipt.rows[0]?.id,line.id,received]);
            await client.query('UPDATE public.purchase_order_items SET received_qty=received_qty+$1 WHERE id=$2',[received,line.id]);
          }
        }
        const remaining=poItems.rows.some(line=>Number(line.received_qty)+(grouped.get(line.variant_id)??0)<Number(line.ordered_qty));
        await client.query('UPDATE public.purchase_orders SET status=$2,updated_at=now() WHERE id=$1',[id.data,remaining?'PARTIALLY_RECEIVED':'RECEIVED']);
        await audit(client,actorId,'GOODS_RECEIPT_RECORDED','GOODS_RECEIPT',receipt.rows[0]!.id,null,{receiptNumber,purchaseOrderId:id.data,status:'QC_PENDING',items:parsed.data.items},'Goods received pending quality inspection',request.id);
        await client.query('COMMIT');return reply.code(201).send({data:{receiptId:receipt.rows[0]?.id,receiptNumber,status:'QC_PENDING'}});
      }catch(error){await client.query('ROLLBACK').catch(()=>undefined);request.log.error({err:error},'Goods receipt creation failed');return reply.code(500).send({error:{code:'GOODS_RECEIPT_FAILED',message:'Could not record goods receipt'}});}
      finally{client.release();}
    });

  app.post<{Params:{receiptId:string}}>('/goods-receipts/:receiptId/quality-check',
    {preHandler:requirePermission(database,'production.order.manage',globalScope)},async(request,reply)=>{
      if(!database||!request.identity)return reply.code(503).send({error:{code:'QUALITY_CONTROL_UNAVAILABLE',message:'Goods receipt quality control is unavailable'}});
      const id=uuid.safeParse(request.params.receiptId);
      const schema=z.strictObject({notes:z.string().trim().min(3).max(1000),items:z.array(z.strictObject({variantId:uuid,acceptedQuantity:z.number().int().min(0).max(100000),rejectedQuantity:z.number().int().min(0).max(100000),rejectionReason:z.string().trim().min(3).max(300).optional()})).min(1).max(200)});
      const parsed=schema.safeParse(request.body);
      if(!id.success||!parsed.success)return reply.code(400).send({error:{code:'VALIDATION_ERROR',message:'Invalid quality inspection'}});
      const actorId=await staffId(database,request.identity);if(!actorId)return reply.code(403).send({error:{code:'STAFF_NOT_PROVISIONED',message:'Staff account is not provisioned'}});
      const client=await database.connect();
      try{
        await client.query('BEGIN');
        const receiptResult=await client.query<{id:string;status:string;warehouse_id:string;received_by:string|null}>('SELECT id,status,warehouse_id,received_by FROM public.goods_receipts WHERE id=$1 FOR UPDATE',[id.data]);
        const receipt=receiptResult.rows[0];
        if(!receipt){await client.query('ROLLBACK');return reply.code(404).send({error:{code:'GOODS_RECEIPT_NOT_FOUND',message:'Goods receipt not found'}});}
        if(receipt.status!=='QC_PENDING'){await client.query('ROLLBACK');return reply.code(409).send({error:{code:'INVALID_RECEIPT_STATE',message:'Only receipts pending quality inspection can be inspected'}});}
        if(receipt.received_by===actorId){await client.query('ROLLBACK');return reply.code(403).send({error:{code:'MAKER_CHECKER_REQUIRED',message:'A different staff member must perform goods receipt quality inspection'}});}
        const lines=await client.query<{id:string;variant_id:string;received_qty:number;purchase_order_item_id:string}>(
          `SELECT gri.id,poi.variant_id,gri.received_qty,gri.purchase_order_item_id FROM public.goods_receipt_items gri
           JOIN public.purchase_order_items poi ON poi.id=gri.purchase_order_item_id WHERE gri.goods_receipt_id=$1 ORDER BY poi.variant_id FOR UPDATE OF gri`,[id.data]);
        const supplied=new Map(parsed.data.items.map(line=>[line.variantId,line]));
        if(lines.rows.length===0||lines.rows.length!==supplied.size||lines.rows.some(line=>!supplied.has(line.variant_id))){await client.query('ROLLBACK');return reply.code(400).send({error:{code:'QC_ITEMS_MISMATCH',message:'Inspection must include every receipt SKU exactly once'}});}
        let acceptedTotal=0;let rejectedTotal=0;
        for(const line of lines.rows){
          const decision=supplied.get(line.variant_id)!;
          if(decision.acceptedQuantity+decision.rejectedQuantity!==Number(line.received_qty)){await client.query('ROLLBACK');return reply.code(400).send({error:{code:'QC_QUANTITY_MISMATCH',message:'Accepted and rejected quantities must equal received quantity'}});}
          if(decision.rejectedQuantity>0&&!decision.rejectionReason){await client.query('ROLLBACK');return reply.code(400).send({error:{code:'REJECTION_REASON_REQUIRED',message:'Rejected goods require a reason'}});}
          acceptedTotal+=decision.acceptedQuantity;rejectedTotal+=decision.rejectedQuantity;
          await client.query('UPDATE public.goods_receipt_items SET accepted_qty=$1,rejected_qty=$2,rejection_reason=$3 WHERE id=$4',[decision.acceptedQuantity,decision.rejectedQuantity,decision.rejectionReason??null,line.id]);
          if(decision.acceptedQuantity>0){
            await client.query('INSERT INTO public.stock_balances (variant_id,warehouse_id) VALUES ($1,$2) ON CONFLICT DO NOTHING',[line.variant_id,receipt.warehouse_id]);
            await client.query('UPDATE public.stock_balances SET on_hand_qty=on_hand_qty+$1,version=version+1,updated_at=now() WHERE variant_id=$2 AND warehouse_id=$3',[decision.acceptedQuantity,line.variant_id,receipt.warehouse_id]);
            await client.query(
              `INSERT INTO public.stock_ledger (variant_id,warehouse_id,movement_type,quantity_delta,reference_type,reference_id,idempotency_key,reason_code,actor_id)
               VALUES ($1,$2,'RECEIPT',$3,'GOODS_RECEIPT',$4,$5,$6,$7)`,
              [line.variant_id,receipt.warehouse_id,decision.acceptedQuantity,id.data,`goods-receipt:${id.data}:${line.variant_id}`,'QC_ACCEPTED',actorId]);
          }
        }
        const status=acceptedTotal>0?'ACCEPTED':'REJECTED';
        await client.query('UPDATE public.goods_receipts SET status=$2 WHERE id=$1',[id.data,status]);
        await client.query(
          `INSERT INTO public.quality_checks (reference_type,reference_id,inspector_id,result,measurements,notes)
           VALUES ('GOODS_RECEIPT',$1,$2,$3,$4::jsonb,$5)`,
          [id.data,actorId,rejectedTotal===0?'PASS':acceptedTotal===0?'FAIL':'CONDITIONAL',JSON.stringify({acceptedQuantity:acceptedTotal,rejectedQuantity:rejectedTotal}),parsed.data.notes]);
        await audit(client,actorId,'GOODS_RECEIPT_INSPECTED','GOODS_RECEIPT',id.data,{status:'QC_PENDING'},{status,acceptedQuantity:acceptedTotal,rejectedQuantity:rejectedTotal},parsed.data.notes,request.id);
        await client.query('COMMIT');return reply.send({data:{receiptId:id.data,status,acceptedQuantity:acceptedTotal,rejectedQuantity:rejectedTotal}});
      }catch(error){await client.query('ROLLBACK').catch(()=>undefined);request.log.error({err:error},'Goods receipt quality inspection failed');return reply.code(500).send({error:{code:'GOODS_RECEIPT_QC_FAILED',message:'Could not complete quality inspection'}});}
      finally{client.release();}
    });

};
