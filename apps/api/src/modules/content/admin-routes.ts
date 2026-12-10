import type { FastifyPluginAsync } from 'fastify';
import type { Pool,PoolClient } from 'pg';
import {z} from 'zod';
import {requirePermission} from '../access/guards.js';
type Options={database:Pool|null};
const globalScope=()=>({type:'GLOBAL' as const});
const homepageSchema=z.strictObject({
 announcementEnabled:z.boolean(),
 announcementText:z.string().trim().max(180),
 heroEyebrow:z.string().trim().min(2).max(80),
 heroTitle:z.string().trim().min(3).max(120),
 heroDescription:z.string().trim().min(10).max(500),
 primaryCtaLabel:z.string().trim().min(2).max(40),
 primaryCtaHref:z.string().trim().regex(/^\/(?!\/)[a-zA-Z0-9/_?=&#%-]*$/).max(240),
 secondaryCtaLabel:z.string().trim().max(40),
 secondaryCtaHref:z.string().trim().regex(/^\/(?!\/)[a-zA-Z0-9/_?=&%-]*$/).max(240),
 storyTitle:z.string().trim().min(3).max(120),
 storyDescription:z.string().trim().min(10).max(500),
});
async function actor(client:PoolClient,identity:{issuer:string;subject:string}){
 const r=await client.query<{id:string}>("SELECT id FROM public.app_users WHERE auth_issuer=$1 AND auth_subject=$2 AND user_type='STAFF' AND status='ACTIVE' FOR SHARE",[identity.issuer,identity.subject]);
 return r.rows[0]?.id??null;
}
export const publicContentRoutes:FastifyPluginAsync<Options>=async(app,{database})=>{
 app.get('/homepage',async(_request,reply)=>{
  if(!database)return reply.code(503).send({error:{code:'CONTENT_UNAVAILABLE',message:'Storefront content is unavailable'}});
  const r=await database.query("SELECT revision,payload,published_at AS \"publishedAt\" FROM public.storefront_content WHERE content_key='HOMEPAGE'");
  return reply.send({data:r.rows[0]??null});
 });
};
export const contentAdminRoutes:FastifyPluginAsync<Options>=async(app,{database})=>{
 app.get('/homepage',{preHandler:requirePermission(database,'storefront.content.manage',globalScope)},async(_request,reply)=>{
  if(!database)return reply.code(503).send({error:{code:'CONTENT_UNAVAILABLE',message:'Content workspace is unavailable'}});
  const [current,drafts]=await Promise.all([
   database.query("SELECT revision,payload,published_at AS \"publishedAt\" FROM public.storefront_content WHERE content_key='HOMEPAGE'"),
   database.query("SELECT d.id,d.revision,d.payload,d.created_at AS \"createdAt\",sp.employee_code AS \"authorEmployeeCode\" FROM public.storefront_content_drafts d LEFT JOIN public.staff_profiles sp ON sp.user_id=d.created_by WHERE d.content_key='HOMEPAGE' AND d.published_at IS NULL ORDER BY d.revision DESC LIMIT 20"),
  ]);
  return reply.send({data:{current:current.rows[0]??null,drafts:drafts.rows}});
 });
 app.post('/homepage/drafts',{preHandler:requirePermission(database,'storefront.content.manage',globalScope)},async(request,reply)=>{
  if(!database||!request.identity)return reply.code(503).send({error:{code:'CONTENT_UNAVAILABLE',message:'Content authoring is unavailable'}});
  const parsed=homepageSchema.safeParse(request.body);
  if(!parsed.success)return reply.code(400).send({error:{code:'VALIDATION_ERROR',message:'Homepage content is invalid'}});
  if(!parsed.data.announcementEnabled&&parsed.data.announcementText.trim()) { /* retained text is allowed for later reactivation */ }
  const client=await database.connect();
  try{
   await client.query('BEGIN');
   await client.query("SELECT pg_advisory_xact_lock(hashtext('storefront-content-homepage'))");
   const author=await actor(client,request.identity);
   if(!author){await client.query('ROLLBACK');return reply.code(403).send({error:{code:'STAFF_NOT_PROVISIONED',message:'Staff account is not provisioned'}});}
   const revision=await client.query<{next:number}>("SELECT COALESCE(GREATEST((SELECT max(revision) FROM public.storefront_content_drafts WHERE content_key='HOMEPAGE'),(SELECT revision FROM public.storefront_content WHERE content_key='HOMEPAGE')),0)+1 AS next");
   const inserted=await client.query<{id:string;revision:number}>("INSERT INTO public.storefront_content_drafts(content_key,revision,payload,created_by) VALUES('HOMEPAGE',$1,$2::jsonb,$3) RETURNING id,revision",[revision.rows[0]?.next,JSON.stringify(parsed.data),author]);
   await client.query("INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,after_json,reason,correlation_id) VALUES($1,'STOREFRONT_CONTENT_DRAFT_CREATED','STOREFRONT_CONTENT',$2,$3::jsonb,'Homepage content draft created',$4)",[author,inserted.rows[0]?.id,JSON.stringify({revision:inserted.rows[0]?.revision,contentKey:'HOMEPAGE'}),request.id]);
   await client.query('COMMIT');
   return reply.code(201).send({data:inserted.rows[0]});
  }catch(error){await client.query('ROLLBACK').catch(()=>undefined);request.log.error({err:error},'Homepage draft creation failed');return reply.code(500).send({error:{code:'CONTENT_DRAFT_FAILED',message:'Could not save homepage draft'}});}
  finally{client.release();}
 });
 app.post<{Params:{draftId:string}}>('/homepage/drafts/:draftId/publish',{preHandler:requirePermission(database,'storefront.content.publish',globalScope)},async(request,reply)=>{
  if(!database||!request.identity)return reply.code(503).send({error:{code:'CONTENT_UNAVAILABLE',message:'Publishing is unavailable'}});
  const id=z.string().uuid().safeParse(request.params.draftId);
  if(!id.success)return reply.code(400).send({error:{code:'VALIDATION_ERROR',message:'Invalid draft reference'}});
  const client=await database.connect();
  try{
   await client.query('BEGIN');
   await client.query("SELECT pg_advisory_xact_lock(hashtext('storefront-content-homepage'))");
   const publisher=await actor(client,request.identity);
   if(!publisher){await client.query('ROLLBACK');return reply.code(403).send({error:{code:'STAFF_NOT_PROVISIONED',message:'Publisher is not provisioned'}});}
   const draft=await client.query<{id:string;revision:number;payload:unknown;created_by:string}>("SELECT id,revision,payload,created_by FROM public.storefront_content_drafts WHERE id=$1 AND content_key='HOMEPAGE' AND published_at IS NULL FOR UPDATE",[id.data]);
   if(!draft.rows[0]){await client.query('ROLLBACK');return reply.code(404).send({error:{code:'DRAFT_NOT_FOUND',message:'Unpublished content draft not found'}});}
   if(draft.rows[0].created_by===publisher){await client.query('ROLLBACK');return reply.code(409).send({error:{code:'MAKER_CHECKER_REQUIRED',message:'The author cannot publish their own content draft'}});}
   await client.query("INSERT INTO public.storefront_content(content_key,revision,payload,published_by,published_at,updated_at) VALUES('HOMEPAGE',$1,$2::jsonb,$3,now(),now()) ON CONFLICT(content_key) DO UPDATE SET revision=EXCLUDED.revision,payload=EXCLUDED.payload,published_by=EXCLUDED.published_by,published_at=now(),updated_at=now()",[draft.rows[0].revision,JSON.stringify(draft.rows[0].payload),publisher]);
   await client.query("UPDATE public.storefront_content_drafts SET published_by=$2,published_at=now() WHERE id=$1",[id.data,publisher]);
   await client.query("INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,after_json,reason,correlation_id) VALUES($1,'STOREFRONT_CONTENT_PUBLISHED','STOREFRONT_CONTENT',$2,$3::jsonb,'Independent publisher approved homepage revision',$4)",[publisher,id.data,JSON.stringify({revision:draft.rows[0].revision,contentKey:'HOMEPAGE',authorId:draft.rows[0].created_by}),request.id]);
   await client.query('COMMIT');
   return reply.send({data:{published:true,revision:draft.rows[0].revision}});
  }catch(error){await client.query('ROLLBACK').catch(()=>undefined);request.log.error({err:error},'Homepage publishing failed');return reply.code(500).send({error:{code:'CONTENT_PUBLISH_FAILED',message:'Could not publish homepage revision'}});}
  finally{client.release();}
 });
};
