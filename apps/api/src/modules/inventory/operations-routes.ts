import type { FastifyPluginAsync } from 'fastify';
import type { Pool } from 'pg';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { requirePermission } from '../access/guards.js';

type Options = { database: Pool | null };
const globalScope = () => ({ type: 'GLOBAL' as const });
const warehouseScope = (request: { body?: unknown; params?: unknown }) => {
  const body = request.body as { warehouseId?: string; sourceWarehouseId?: string } | undefined;
  const params = request.params as { warehouseId?: string } | undefined;
  const id = body?.warehouseId ?? body?.sourceWarehouseId ?? params?.warehouseId;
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
  sourceWarehouseId: z.string().uuid(),
  destinationWarehouseId: z.string().uuid(),
  reason: z.string().trim().min(3).max(500),
  items: z.array(z.strictObject({ variantId: z.string().uuid(), quantity: z.number().int().min(1).max(100000) })).min(1).max(200),
}).refine((v) => v.sourceWarehouseId !== v.destinationWarehouseId, { message: 'Transfer warehouses must differ' });
export const receiveTransferSchema = z.strictObject({
  items: z.array(z.strictObject({ variantId: z.string().uuid(), receivedQuantity: z.number().int().min(0).max(100000) })).min(1).max(200),
  reason: z.string().trim().min(3).max(500),
});
export const countCreateSchema = z.strictObject({
  warehouseId: z.string().uuid(),
  variantIds: z.array(z.string().uuid()).min(1).max(500),
});
export const countSubmitSchema = z.strictObject({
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
    const client=await database.connect();
    try {
      await client.query('BEGIN');
      const transferNumber=`TR-${new Date().toISOString().slice(0,10).replaceAll('-','')}-${randomUUID().slice(0,8).toUpperCase()}`;
      const transfer=await client.query<{id:string}>(
        `INSERT INTO public.stock_transfers (transfer_number,source_warehouse_id,destination_warehouse_id,status,requested_by)
         VALUES ($1,$2,$3,'DRAFT',$4) RETURNING id`,
        [transferNumber,parsed.data.sourceWarehouseId,parsed.data.destinationWarehouseId,actorId]);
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

  app.post<{Params:{transferId:string}}>('/transfers/:transferId/dispatch',
    {preHandler:requirePermission(database,'inventory.transfer',warehouseScope)},async(request,reply)=>{
      if(!database||!request.identity)return reply.code(503).send({error:{code:'INVENTORY_UNAVAILABLE',message:'Transfers are unavailable'}});
      const id=uuid.safeParse(request.params.transferId);
      if(!id.success)return reply.code(400).send({error:{code:'VALIDATION_ERROR',message:'Invalid transfer id'}});
      const actorId=await staffId(database,request.identity);
      if(!actorId)return reply.code(403).send({error:{code:'STAFF_NOT_PROVISIONED',message:'Staff account is not provisioned'}});
      const client=await database.connect();
      try{
        await client.query('BEGIN');
        const result=await client.query<{id:string;status:string;source_warehouse_id:string;destination_warehouse_id:string;transfer_number:string;requested_by:string|null}>(
          'SELECT id,status,source_warehouse_id,destination_warehouse_id,transfer_number,requested_by FROM public.stock_transfers WHERE id=$1 FOR UPDATE',[id.data]);
        const transfer=result.rows[0];
        if(!transfer){await client.query('ROLLBACK');return reply.code(404).send({error:{code:'TRANSFER_NOT_FOUND',message:'Transfer not found'}});}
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
        const result=await client.query<{id:string;status:string;destination_warehouse_id:string}>('SELECT id,status,destination_warehouse_id FROM public.stock_transfers WHERE id=$1 FOR UPDATE',[id.data]);
        const transfer=result.rows[0];
        if(!transfer){await client.query('ROLLBACK');return reply.code(404).send({error:{code:'TRANSFER_NOT_FOUND',message:'Transfer not found'}});}
        if(transfer.status!=='IN_TRANSIT'){await client.query('ROLLBACK');return reply.code(409).send({error:{code:'INVALID_TRANSFER_STATE',message:'Only in-transit transfers can be received'}});}
        const items=await client.query<{variant_id:string;quantity:number}>('SELECT variant_id,quantity FROM public.stock_transfer_items WHERE transfer_id=$1 ORDER BY variant_id',[id.data]);
        if(items.rows.length!==quantities.size||items.rows.some(x=>!quantities.has(x.variant_id)||(quantities.get(x.variant_id)??-1)!==Number(x.quantity))){
          await client.query('ROLLBACK');return reply.code(400).send({error:{code:'INVALID_RECEIPT_QUANTITIES',message:'Receipt quantities must match transfer items and cannot exceed dispatched quantities'}});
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

  app.post('/cycle-counts', {preHandler:requirePermission(database,'inventory.read',warehouseScope)}, async(request,reply)=>{
    if(!database||!request.identity)return reply.code(503).send({error:{code:'INVENTORY_UNAVAILABLE',message:'Cycle counts are unavailable'}});
    const parsed=countCreateSchema.safeParse(request.body);if(!parsed.success)return reply.code(400).send({error:{code:'VALIDATION_ERROR',message:'Invalid cycle count'}});
    const actorId=await staffId(database,request.identity);if(!actorId)return reply.code(403).send({error:{code:'STAFF_NOT_PROVISIONED',message:'Staff account is not provisioned'}});
    const client=await database.connect();
    try{
      await client.query('BEGIN');
      const countNumber=`CC-${new Date().toISOString().slice(0,10).replaceAll('-','')}-${randomUUID().slice(0,8).toUpperCase()}`;
      const count=await client.query<{id:string}>("INSERT INTO public.stock_counts (warehouse_id,count_number,status) VALUES ($1,$2,'IN_PROGRESS') RETURNING id",[parsed.data.warehouseId,countNumber]);
      const ids=[...new Set(parsed.data.variantIds)];
      for(const variantId of ids){
        const snap=await client.query<{on_hand_qty:number;version:number}>('SELECT on_hand_qty,version FROM public.stock_balances WHERE warehouse_id=$1 AND variant_id=$2 FOR UPDATE',[parsed.data.warehouseId,variantId]);
        await client.query('INSERT INTO public.stock_count_items (stock_count_id,variant_id,system_qty,snapshot_version) VALUES ($1,$2,$3,$4)',[count.rows[0]?.id,variantId,Number(snap.rows[0]?.on_hand_qty??0),Number(snap.rows[0]?.version??0)]);
      }
      await audit(client,actorId,'CYCLE_COUNT_CREATED','STOCK_COUNT',count.rows[0]!.id,null,{countNumber,warehouseId:parsed.data.warehouseId,itemCount:ids.length},'Cycle count started',request.id);
      await client.query('COMMIT');return reply.code(201).send({data:{countId:count.rows[0]?.id,countNumber,status:'IN_PROGRESS'}});
    }catch(error){await client.query('ROLLBACK').catch(()=>undefined);request.log.error({err:error},'Cycle count creation failed');return reply.code(500).send({error:{code:'CYCLE_COUNT_CREATE_FAILED',message:'Could not create cycle count'}});}
    finally{client.release();}
  });

  app.post<{Params:{countId:string}}>('/cycle-counts/:countId/submit',
    {preHandler:requirePermission(database,'inventory.read',warehouseScope)},async(request,reply)=>{
      if(!database||!request.identity)return reply.code(503).send({error:{code:'INVENTORY_UNAVAILABLE',message:'Cycle counts are unavailable'}});
      const id=uuid.safeParse(request.params.countId);const parsed=countSubmitSchema.safeParse(request.body);
      if(!id.success||!parsed.success)return reply.code(400).send({error:{code:'VALIDATION_ERROR',message:'Invalid cycle count submission'}});
      const actorId=await staffId(database,request.identity);if(!actorId)return reply.code(403).send({error:{code:'STAFF_NOT_PROVISIONED',message:'Staff account is not provisioned'}});
      const client=await database.connect();
      try{
        await client.query('BEGIN');
        const count=await client.query<{id:string;status:string}>('SELECT id,status FROM public.stock_counts WHERE id=$1 FOR UPDATE',[id.data]);
        if(!count.rows[0]){await client.query('ROLLBACK');return reply.code(404).send({error:{code:'COUNT_NOT_FOUND',message:'Cycle count not found'}});}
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
      const id=uuid.safeParse(request.params.countId);if(!id.success)return reply.code(400).send({error:{code:'VALIDATION_ERROR',message:'Invalid cycle count id'}});
      const actorId=await staffId(database,request.identity);if(!actorId)return reply.code(403).send({error:{code:'STAFF_NOT_PROVISIONED',message:'Staff account is not provisioned'}});
      const client=await database.connect();
      try{
        await client.query('BEGIN');
        const count=await client.query<{id:string;status:string;warehouse_id:string;submitted_by:string|null}>('SELECT id,status,warehouse_id,submitted_by FROM public.stock_counts WHERE id=$1 FOR UPDATE',[id.data]);
        if(!count.rows[0]){await client.query('ROLLBACK');return reply.code(404).send({error:{code:'COUNT_NOT_FOUND',message:'Cycle count not found'}});}
        if(count.rows[0].status!=='SUBMITTED'){await client.query('ROLLBACK');return reply.code(409).send({error:{code:'INVALID_COUNT_STATE',message:'Only submitted counts can be approved'}});}
        if(count.rows[0].submitted_by===actorId){await client.query('ROLLBACK');return reply.code(403).send({error:{code:'MAKER_CHECKER_REQUIRED',message:'A different staff member must approve the cycle count'}});}
        const items=await client.query<{variant_id:string;system_qty:number;counted_qty:number;reason_code:string|null;snapshot_version:number}>('SELECT variant_id,system_qty,counted_qty,reason_code,snapshot_version FROM public.stock_count_items WHERE stock_count_id=$1 ORDER BY variant_id',[id.data]);
        if(items.rows.some(x=>x.counted_qty===null)){await client.query('ROLLBACK');return reply.code(409).send({error:{code:'COUNT_INCOMPLETE',message:'All count lines must have a physical quantity'}});}
        for(const item of items.rows){
          const delta=Number(item.counted_qty)-Number(item.system_qty);if(delta===0)continue;
          const balance=await client.query('SELECT on_hand_qty,reserved_qty,blocked_qty,version FROM public.stock_balances WHERE variant_id=$1 AND warehouse_id=$2 FOR UPDATE',[item.variant_id,count.rows[0].warehouse_id]);
          const current=balance.rows[0];
          if(!current||Number(current.version)!==Number(item.snapshot_version)||Number(current.on_hand_qty)+delta<Number(current.reserved_qty)+Number(current.blocked_qty)){await client.query('ROLLBACK');return reply.code(409).send({error:{code:'COUNT_VARIANCE_CONFLICT',message:'Count variance conflicts with reservations or blocked stock; reconcile before approval'}});}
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
};
