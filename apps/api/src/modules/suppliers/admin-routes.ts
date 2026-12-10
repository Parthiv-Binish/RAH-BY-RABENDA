import type {FastifyPluginAsync} from 'fastify';
import type {Pool,PoolClient} from 'pg';
import {z} from 'zod';
import {requirePermission} from '../access/guards.js';
type Options={database:Pool|null};
const globalScope=()=>({type:'GLOBAL' as const});
const uuid=z.string().uuid();
const addressSchema=z.strictObject({line1:z.string().trim().max(180).nullable().optional(),line2:z.string().trim().max(180).nullable().optional(),city:z.string().trim().max(100).nullable().optional(),district:z.string().trim().max(100).nullable().optional(),state:z.string().trim().max(100).nullable().optional(),postalCode:z.string().trim().max(12).nullable().optional(),country:z.string().trim().max(80).default('India')});
const supplierSchema=z.strictObject({supplierCode:z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9_-]{1,39}$/),legalName:z.string().trim().min(2).max(180),gstin:z.string().trim().toUpperCase().regex(/^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/).nullable().optional(),contactName:z.string().trim().max(120).nullable().optional(),email:z.string().trim().email().max(254).nullable().optional(),phone:z.string().trim().regex(/^\+?[0-9 ()-]{7,24}$/).nullable().optional(),address:addressSchema.default({country:'India'}),status:z.enum(['ACTIVE','INACTIVE','ON_HOLD']).default('ACTIVE')});
const updateSchema=supplierSchema.partial().refine(v=>Object.keys(v).length>0,{message:'At least one field is required'});
async function staffActor(client:PoolClient,identity:{issuer:string;subject:string}){const r=await client.query<{id:string}>("SELECT id FROM public.app_users WHERE auth_issuer=$1 AND auth_subject=$2 AND user_type='STAFF' AND status='ACTIVE' FOR SHARE",[identity.issuer,identity.subject]);return r.rows[0]?.id??null;}
export const supplierAdminRoutes:FastifyPluginAsync<Options>=async(app,{database})=>{
 const guard=requirePermission(database,'procurement.supplier.manage',globalScope);
 app.get('/',{preHandler:guard},async(request,reply)=>{
  if(!database)return reply.code(503).send({error:{code:'SUPPLIER_UNAVAILABLE',message:'Supplier directory is unavailable'}});
  const parsed=z.string().trim().max(80).optional().safeParse((request.query as {q?:unknown})?.q);
  if(!parsed.success)return reply.code(400).send({error:{code:'VALIDATION_ERROR',message:'Invalid supplier search'}});
  const result=await database.query(`SELECT s.id,s.supplier_code AS "supplierCode",s.legal_name AS "legalName",s.gstin,s.contact_name AS "contactName",s.email,s.phone,s.address_snapshot AS address,s.status,s.created_at AS "createdAt",s.updated_at AS "updatedAt",count(DISTINCT po.id)::int AS "purchaseOrderCount",max(po.created_at) AS "lastPurchaseOrderAt" FROM public.suppliers s LEFT JOIN public.purchase_orders po ON po.supplier_id=s.id WHERE ($1::text IS NULL OR s.supplier_code ILIKE '%'||$1||'%' OR s.legal_name ILIKE '%'||$1||'%') GROUP BY s.id ORDER BY s.legal_name LIMIT 200`,[parsed.data??null]);
  return reply.send({data:result.rows});
 });
 app.post('/',{preHandler:guard},async(request,reply)=>{
  if(!database||!request.identity)return reply.code(503).send({error:{code:'SUPPLIER_UNAVAILABLE',message:'Supplier management is unavailable'}});
  const parsed=supplierSchema.safeParse(request.body);if(!parsed.success)return reply.code(400).send({error:{code:'VALIDATION_ERROR',message:'Invalid supplier details'}});
  const client=await database.connect();
  try{await client.query('BEGIN');const actor=await staffActor(client,request.identity);if(!actor){await client.query('ROLLBACK');return reply.code(403).send({error:{code:'STAFF_NOT_PROVISIONED',message:'Staff account is not provisioned'}});}
   const v=parsed.data;const inserted=await client.query<{id:string}>(`INSERT INTO public.suppliers(supplier_code,legal_name,gstin,contact_name,email,phone,address_snapshot,status) VALUES($1,$2,$3,$4,$5,$6,$7::jsonb,$8) RETURNING id`,[v.supplierCode,v.legalName,v.gstin??null,v.contactName??null,v.email??null,v.phone??null,JSON.stringify(v.address),v.status]);
   const id=inserted.rows[0]?.id;if(!id)throw new Error('Supplier insert returned no ID');
   await client.query("INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,after_json,reason,correlation_id) VALUES($1,'SUPPLIER_CREATED','SUPPLIER',$2,$3::jsonb,'Supplier master record created',$4)",[actor,id,JSON.stringify({supplierCode:v.supplierCode,legalName:v.legalName,status:v.status}),request.id]);
   await client.query('COMMIT');return reply.code(201).send({data:{id}});
  }catch(error){await client.query('ROLLBACK').catch(()=>undefined);if(typeof error==='object'&&error!==null&&'code'in error&&(error as {code?:string}).code==='23505')return reply.code(409).send({error:{code:'SUPPLIER_CODE_EXISTS',message:'Supplier code already exists'}});request.log.error({err:error},'Supplier creation failed');return reply.code(500).send({error:{code:'SUPPLIER_CREATE_FAILED',message:'Could not create supplier'}});}finally{client.release();}
 });
 app.patch<{Params:{supplierId:string}}>('/:supplierId',{preHandler:guard},async(request,reply)=>{
  if(!database||!request.identity)return reply.code(503).send({error:{code:'SUPPLIER_UNAVAILABLE',message:'Supplier management is unavailable'}});
  const id=uuid.safeParse(request.params.supplierId),parsed=updateSchema.safeParse(request.body);if(!id.success||!parsed.success)return reply.code(400).send({error:{code:'VALIDATION_ERROR',message:'Invalid supplier update'}});
  const client=await database.connect();
  try{await client.query('BEGIN');const actor=await staffActor(client,request.identity);if(!actor){await client.query('ROLLBACK');return reply.code(403).send({error:{code:'STAFF_NOT_PROVISIONED',message:'Staff account is not provisioned'}});}
   const before=await client.query<{supplier_code:string;legal_name:string;status:string}>("SELECT supplier_code,legal_name,status FROM public.suppliers WHERE id=$1 FOR UPDATE",[id.data]);
   if(!before.rows[0]){await client.query('ROLLBACK');return reply.code(404).send({error:{code:'SUPPLIER_NOT_FOUND',message:'Supplier not found'}});}
   const v=parsed.data;
   const updated=await client.query(`UPDATE public.suppliers SET supplier_code=COALESCE($2,supplier_code),legal_name=COALESCE($3,legal_name),gstin=CASE WHEN $4 THEN $5 ELSE gstin END,contact_name=CASE WHEN $6 THEN $7 ELSE contact_name END,email=CASE WHEN $8 THEN $9 ELSE email END,phone=CASE WHEN $10 THEN $11 ELSE phone END,address_snapshot=CASE WHEN $12 THEN $13::jsonb ELSE address_snapshot END,status=COALESCE($14,status),updated_at=now() WHERE id=$1 RETURNING id`,[id.data,v.supplierCode??null,v.legalName??null,'gstin'in v,v.gstin??null,'contactName'in v,v.contactName??null,'email'in v,v.email??null,'phone'in v,v.phone??null,'address'in v,v.address?JSON.stringify(v.address):null,v.status??null]);
   await client.query("INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,before_json,after_json,reason,correlation_id) VALUES($1,'SUPPLIER_UPDATED','SUPPLIER',$2,$3::jsonb,$4::jsonb,'Supplier master record updated',$5)",[actor,id.data,JSON.stringify(before.rows[0]),JSON.stringify({supplierCode:v.supplierCode??before.rows[0].supplier_code,legalName:v.legalName??before.rows[0].legal_name,status:v.status??before.rows[0].status}),request.id]);
   await client.query('COMMIT');return reply.send({data:updated.rows[0]});
  }catch(error){await client.query('ROLLBACK').catch(()=>undefined);if(typeof error==='object'&&error!==null&&'code'in error&&(error as {code?:string}).code==='23505')return reply.code(409).send({error:{code:'SUPPLIER_CODE_EXISTS',message:'Supplier code already exists'}});request.log.error({err:error},'Supplier update failed');return reply.code(500).send({error:{code:'SUPPLIER_UPDATE_FAILED',message:'Could not update supplier'}});}finally{client.release();}
 });
};
