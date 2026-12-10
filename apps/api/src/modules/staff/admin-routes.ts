import type { FastifyPluginAsync } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import { requirePermission } from '../access/guards.js';

type Options={database:Pool|null};
const globalScope=()=>({type:'GLOBAL' as const});
const uuid=z.string().uuid();
const statusSchema=z.strictObject({status:z.enum(['ACTIVE','SUSPENDED'])});
const provisionSchema=z.strictObject({authSubject:z.string().trim().min(2).max(255),employeeCode:z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{2,32}$/),department:z.string().trim().max(100).nullable().optional(),jobTitle:z.string().trim().max(120).nullable().optional()});
const roleCreateSchema=z.strictObject({code:z.string().trim().toUpperCase().regex(/^[A-Z][A-Z0-9_]{2,39}$/),name:z.string().trim().min(2).max(100),description:z.string().trim().max(500).nullable().optional(),scopeType:z.enum(['GLOBAL','STORE','WAREHOUSE']),permissionCodes:z.array(z.string().regex(/^[a-z][a-z0-9_.-]{1,100}$/)).max(200)});
const rolePermissionsSchema=z.strictObject({permissionCodes:z.array(z.string().regex(/^[a-z][a-z0-9_.-]{1,100}$/)).max(200)});
const grantSchema=z.strictObject({
  roleId:uuid,
  scopeType:z.enum(['GLOBAL','STORE','WAREHOUSE']),
  scopeId:uuid.nullable().optional(),
  expiresAt:z.string().datetime({offset:true}).nullable().optional(),
}).refine(v=>(v.scopeType==='GLOBAL'&&!v.scopeId)||(v.scopeType!=='GLOBAL'&&!!v.scopeId),{message:'Scope ID must match role scope'}).refine(v=>!v.expiresAt||new Date(v.expiresAt).getTime()>Date.now(),{message:'Role expiry must be in the future'});
async function actorId(database:Pool,identity:{issuer:string;subject:string}) {
  const result=await database.query<{id:string}>("SELECT id FROM public.app_users WHERE auth_issuer=$1 AND auth_subject=$2 AND user_type='STAFF' AND status='ACTIVE'",[identity.issuer,identity.subject]);
  return result.rows[0]?.id??null;
}
export const staffAdminRoutes:FastifyPluginAsync<Options>=async(app,{database})=>{
  const guard=requirePermission(database,'staff.manage',globalScope);
  app.post('/staff',{preHandler:guard},async(request,reply)=>{
    if(!database||!request.identity)return reply.code(503).send({error:{code:'STAFF_ADMIN_UNAVAILABLE',message:'Staff provisioning is unavailable'}});
    const parsed=provisionSchema.safeParse(request.body);
    if(!parsed.success)return reply.code(400).send({error:{code:'VALIDATION_ERROR',message:'Invalid staff provisioning details'}});
    const client=await database.connect();
    try{
      await client.query('BEGIN');
      const administrator=await actorId(database,request.identity);
      if(!administrator){await client.query('ROLLBACK');return reply.code(403).send({error:{code:'STAFF_NOT_PROVISIONED',message:'Administrator is not provisioned'}});}
      const inserted=await client.query<{id:string}>(
        "INSERT INTO public.app_users(auth_issuer,auth_subject,user_type,status) VALUES($1,$2,'STAFF','ACTIVE') ON CONFLICT(auth_issuer,auth_subject) DO NOTHING RETURNING id",
        [request.identity.issuer,parsed.data.authSubject]);
      if(!inserted.rows[0]){await client.query('ROLLBACK');return reply.code(409).send({error:{code:'IDENTITY_ALREADY_EXISTS',message:'This identity is already registered; existing accounts are never converted into staff'}});}
      const staffId=inserted.rows[0].id;
      await client.query("INSERT INTO public.staff_profiles(user_id,employee_code,department,job_title,status) VALUES($1,$2,$3,$4,'ACTIVE')",
        [staffId,parsed.data.employeeCode,parsed.data.department??null,parsed.data.jobTitle??null]);
      await client.query("INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,after_json,reason,correlation_id) VALUES($1,'STAFF_PROVISIONED','STAFF',$2,$3::jsonb,'Platform administrator provisioned an existing identity-provider subject',$4)",
        [administrator,staffId,JSON.stringify({employeeCode:parsed.data.employeeCode,department:parsed.data.department??null,jobTitle:parsed.data.jobTitle??null,issuer:request.identity.issuer}),request.id]);
      await client.query('COMMIT');
      return reply.code(201).send({data:{staffId,employeeCode:parsed.data.employeeCode,accountStatus:'ACTIVE',roles:[]}});
    }catch(error){
      await client.query('ROLLBACK').catch(()=>undefined);
      if(typeof error==='object'&&error!==null&&'code'in error&&(error as {code?:string}).code==='23505')return reply.code(409).send({error:{code:'EMPLOYEE_CODE_EXISTS',message:'Employee code is already in use'}});
      request.log.error({err:error},'Staff provisioning failed');
      return reply.code(500).send({error:{code:'STAFF_PROVISION_FAILED',message:'Could not provision staff identity'}});
    }finally{client.release();}
  });
  app.get('/staff',{preHandler:guard},async(_request,reply)=>{
    if(!database)return reply.code(503).send({error:{code:'STAFF_ADMIN_UNAVAILABLE',message:'Staff directory is unavailable'}});
    const result=await database.query(
      `SELECT u.id,u.status AS "accountStatus",sp.employee_code AS "employeeCode",sp.department,sp.job_title AS "jobTitle",sp.status AS "staffStatus",u.created_at AS "createdAt",
       COALESCE(json_agg(json_build_object('assignmentId',ur.id,'roleId',r.id,'roleCode',r.code,'roleName',r.name,'scopeType',ur.scope_type,'scopeId',ur.scope_id,'expiresAt',ur.expires_at) ORDER BY r.name) FILTER(WHERE ur.id IS NOT NULL),'[]'::json) AS roles
       FROM public.app_users u JOIN public.staff_profiles sp ON sp.user_id=u.id
       LEFT JOIN public.user_roles ur ON ur.user_id=u.id AND (ur.expires_at IS NULL OR ur.expires_at>now())
       LEFT JOIN public.roles r ON r.id=ur.role_id
       WHERE u.user_type='STAFF' GROUP BY u.id,sp.employee_code,sp.department,sp.job_title,sp.status
       ORDER BY sp.employee_code LIMIT 500`);
    return reply.send({data:result.rows});
  });
  app.get('/roles',{preHandler:guard},async(_request,reply)=>{
    if(!database)return reply.code(503).send({error:{code:'STAFF_ADMIN_UNAVAILABLE',message:'Role directory is unavailable'}});
    const result=await database.query(`SELECT r.id,r.code,r.name,r.description,r.scope_type AS "scopeType",r.is_system AS "isSystem",count(rp.permission_id)::int AS "permissionCount",
      COALESCE(array_agg(p.code) FILTER(WHERE p.code IS NOT NULL),ARRAY[]::text[]) AS "permissionCodes"
      FROM public.roles r LEFT JOIN public.role_permissions rp ON rp.role_id=r.id LEFT JOIN public.permissions p ON p.id=rp.permission_id
      GROUP BY r.id ORDER BY r.name`);
    return reply.send({data:result.rows});
  });
  app.get('/permissions',{preHandler:guard},async(_request,reply)=>{
    if(!database)return reply.code(503).send({error:{code:'STAFF_ADMIN_UNAVAILABLE',message:'Permission catalogue is unavailable'}});
    const result=await database.query("SELECT code,module,action,description FROM public.permissions ORDER BY module,action,code");
    return reply.send({data:result.rows});
  });
  app.post('/roles',{preHandler:guard},async(request,reply)=>{
    if(!database||!request.identity)return reply.code(503).send({error:{code:'STAFF_ADMIN_UNAVAILABLE',message:'Role creation is unavailable'}});
    const parsed=roleCreateSchema.safeParse(request.body);
    if(!parsed.success)return reply.code(400).send({error:{code:'VALIDATION_ERROR',message:'Invalid custom role'}});
    if(parsed.data.permissionCodes.includes('staff.manage'))return reply.code(422).send({error:{code:'PRIVILEGED_PERMISSION_BLOCKED',message:'Staff administration cannot be delegated through a custom role'}});
    const client=await database.connect();
    try{
      await client.query('BEGIN');
      const actor=await actorId(database,request.identity);
      if(!actor){await client.query('ROLLBACK');return reply.code(403).send({error:{code:'STAFF_NOT_PROVISIONED',message:'Administrator is not provisioned'}});}
      const permissions=await client.query("SELECT code FROM public.permissions WHERE code=ANY($1::text[])",[parsed.data.permissionCodes]);
      if(permissions.rows.length!==new Set(parsed.data.permissionCodes).size){await client.query('ROLLBACK');return reply.code(422).send({error:{code:'UNKNOWN_PERMISSION',message:'One or more permission codes are unknown or duplicated'}});}
      const inserted=await client.query<{id:string}>(`INSERT INTO public.roles(code,name,description,scope_type,is_system) VALUES($1,$2,$3,$4,false) RETURNING id`,[parsed.data.code,parsed.data.name,parsed.data.description??null,parsed.data.scopeType]);
      const roleId=inserted.rows[0]?.id;
      if(!roleId)throw new Error('Role insert returned no ID');
      await client.query("INSERT INTO public.role_permissions(role_id,permission_id) SELECT $1,id FROM public.permissions WHERE code=ANY($2::text[]) ON CONFLICT DO NOTHING",[roleId,parsed.data.permissionCodes]);
      await client.query("INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,after_json,reason,correlation_id) VALUES($1,'CUSTOM_ROLE_CREATED','ROLE',$2,$3::jsonb,'Platform administrator created a custom role',$4)",[actor,roleId,JSON.stringify({code:parsed.data.code,scopeType:parsed.data.scopeType,permissionCodes:parsed.data.permissionCodes}),request.id]);
      await client.query('COMMIT');return reply.code(201).send({data:{id:roleId}});
    }catch(error){await client.query('ROLLBACK').catch(()=>undefined);if(typeof error==='object'&&error!==null&&'code'in error&&(error as {code?:string}).code==='23505')return reply.code(409).send({error:{code:'ROLE_CODE_EXISTS',message:'Role code already exists'}});request.log.error({err:error},'Custom role creation failed');return reply.code(500).send({error:{code:'ROLE_CREATE_FAILED',message:'Could not create custom role'}});}
    finally{client.release();}
  });
  app.put<{Params:{roleId:string}}>('/roles/:roleId/permissions',{preHandler:guard},async(request,reply)=>{
    if(!database||!request.identity)return reply.code(503).send({error:{code:'STAFF_ADMIN_UNAVAILABLE',message:'Role permissions are unavailable'}});
    const id=uuid.safeParse(request.params.roleId),parsed=rolePermissionsSchema.safeParse(request.body);
    if(!id.success||!parsed.success)return reply.code(400).send({error:{code:'VALIDATION_ERROR',message:'Invalid role permission set'}});
    if(parsed.data.permissionCodes.includes('staff.manage'))return reply.code(422).send({error:{code:'PRIVILEGED_PERMISSION_BLOCKED',message:'Staff administration cannot be delegated through a custom role'}});
    const client=await database.connect();
    try{
      await client.query('BEGIN');
      const actor=await actorId(database,request.identity);
      if(!actor){await client.query('ROLLBACK');return reply.code(403).send({error:{code:'STAFF_NOT_PROVISIONED',message:'Administrator is not provisioned'}});}
      const role=await client.query<{id:string;code:string;is_system:boolean}>("SELECT id,code,is_system FROM public.roles WHERE id=$1 FOR UPDATE",[id.data]);
      if(!role.rows[0]){await client.query('ROLLBACK');return reply.code(404).send({error:{code:'ROLE_NOT_FOUND',message:'Role not found'}});}
      if(role.rows[0].is_system){await client.query('ROLLBACK');return reply.code(409).send({error:{code:'SYSTEM_ROLE_IMMUTABLE',message:'System role permissions cannot be edited'}});}
      const before=await client.query("SELECT p.code FROM public.role_permissions rp JOIN public.permissions p ON p.id=rp.permission_id WHERE rp.role_id=$1 ORDER BY p.code",[id.data]);
      const permissions=await client.query("SELECT code FROM public.permissions WHERE code=ANY($1::text[])",[parsed.data.permissionCodes]);
      if(permissions.rows.length!==new Set(parsed.data.permissionCodes).size){await client.query('ROLLBACK');return reply.code(422).send({error:{code:'UNKNOWN_PERMISSION',message:'One or more permission codes are unknown or duplicated'}});}
      await client.query("DELETE FROM public.role_permissions WHERE role_id=$1",[id.data]);
      await client.query("INSERT INTO public.role_permissions(role_id,permission_id) SELECT $1,id FROM public.permissions WHERE code=ANY($2::text[]) ON CONFLICT DO NOTHING",[id.data,parsed.data.permissionCodes]);
      await client.query("INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,before_json,after_json,reason,correlation_id) VALUES($1,'CUSTOM_ROLE_PERMISSIONS_UPDATED','ROLE',$2,$3::jsonb,$4::jsonb,'Platform administrator updated custom role permissions',$5)",[actor,id.data,JSON.stringify({permissionCodes:before.rows.map(row=>row.code)}),JSON.stringify({permissionCodes:parsed.data.permissionCodes}),request.id]);
      await client.query('COMMIT');return reply.send({data:{roleId:id.data,permissionCodes:parsed.data.permissionCodes}});
    }catch(error){await client.query('ROLLBACK').catch(()=>undefined);request.log.error({err:error},'Custom role permission update failed');return reply.code(500).send({error:{code:'ROLE_PERMISSION_UPDATE_FAILED',message:'Could not update role permissions'}});}
    finally{client.release();}
  });
  app.patch<{Params:{staffId:string}}>('/staff/:staffId/status',{preHandler:guard},async(request,reply)=>{
    if(!database||!request.identity)return reply.code(503).send({error:{code:'STAFF_ADMIN_UNAVAILABLE',message:'Staff administration is unavailable'}});
    const id=uuid.safeParse(request.params.staffId),body=statusSchema.safeParse(request.body);
    if(!id.success||!body.success)return reply.code(400).send({error:{code:'VALIDATION_ERROR',message:'Invalid staff status update'}});
    const actor=await actorId(database,request.identity);
    if(!actor)return reply.code(403).send({error:{code:'STAFF_NOT_PROVISIONED',message:'Administrator is not provisioned'}});
    if(actor===id.data)return reply.code(409).send({error:{code:'SELF_STATUS_CHANGE_BLOCKED',message:'Administrators cannot change their own account status'}});
    const client=await database.connect();
    try{
      await client.query('BEGIN');
      const target=await client.query<{id:string;status:string}>("SELECT u.id,u.status FROM public.app_users u JOIN public.staff_profiles sp ON sp.user_id=u.id WHERE u.id=$1 AND u.user_type='STAFF' FOR UPDATE",[id.data]);
      if(!target.rows[0]){await client.query('ROLLBACK');return reply.code(404).send({error:{code:'STAFF_NOT_FOUND',message:'Staff account not found'}});}
      const next=body.data.status;
      await client.query("UPDATE public.app_users SET status=$2,updated_at=now() WHERE id=$1",[id.data,next]);
      await client.query("UPDATE public.staff_profiles SET status=$2,updated_at=now() WHERE user_id=$1",[id.data,next==='ACTIVE'?'ACTIVE':'SUSPENDED']);
      await client.query("INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,before_json,after_json,reason,correlation_id) VALUES($1,'STAFF_STATUS_CHANGED','STAFF',$2,$3::jsonb,$4::jsonb,'Platform administrator status change',$5)",[actor,id.data,JSON.stringify({status:target.rows[0].status}),JSON.stringify({status:next}),request.id]);
      await client.query('COMMIT');
      return reply.send({data:{staffId:id.data,status:next}});
    }catch(error){await client.query('ROLLBACK').catch(()=>undefined);request.log.error({err:error},'Staff status change failed');return reply.code(500).send({error:{code:'STAFF_STATUS_UPDATE_FAILED',message:'Could not update staff account'}});}
    finally{client.release();}
  });
  app.post<{Params:{staffId:string}}>('/staff/:staffId/roles',{preHandler:guard},async(request,reply)=>{
    if(!database||!request.identity)return reply.code(503).send({error:{code:'STAFF_ADMIN_UNAVAILABLE',message:'Role assignment is unavailable'}});
    const id=uuid.safeParse(request.params.staffId),body=grantSchema.safeParse(request.body);
    if(!id.success||!body.success)return reply.code(400).send({error:{code:'VALIDATION_ERROR',message:'Invalid role assignment'}});
    const actor=await actorId(database,request.identity);
    if(!actor)return reply.code(403).send({error:{code:'STAFF_NOT_PROVISIONED',message:'Administrator is not provisioned'}});
    if(actor===id.data)return reply.code(409).send({error:{code:'SELF_ROLE_CHANGE_BLOCKED',message:'Administrators cannot change their own roles'}});
    const client=await database.connect();
    try{
      await client.query('BEGIN');
      const target=await client.query("SELECT id FROM public.app_users WHERE id=$1 AND user_type='STAFF' AND status='ACTIVE' FOR UPDATE",[id.data]);
      if(!target.rows[0]){await client.query('ROLLBACK');return reply.code(404).send({error:{code:'STAFF_NOT_FOUND',message:'Active staff account not found'}});}
      const role=await client.query<{id:string;scope_type:string}>("SELECT id,scope_type FROM public.roles WHERE id=$1 FOR SHARE",[body.data.roleId]);
      if(!role.rows[0]){await client.query('ROLLBACK');return reply.code(404).send({error:{code:'ROLE_NOT_FOUND',message:'Role not found'}});}
      if(role.rows[0].scope_type!==body.data.scopeType){await client.query('ROLLBACK');return reply.code(422).send({error:{code:'ROLE_SCOPE_MISMATCH',message:'Assignment scope must match the role scope'}});}
      if(body.data.scopeType==='STORE'||body.data.scopeType==='WAREHOUSE'){
        const table=body.data.scopeType==='STORE'?'public.stores':'public.warehouses';
        const scope=await client.query('SELECT id FROM '+table+' WHERE id=$1 AND active=true FOR SHARE',[body.data.scopeId]);
        if(!scope.rows[0]){await client.query('ROLLBACK');return reply.code(422).send({error:{code:'INVALID_ROLE_SCOPE',message:'The selected active store or warehouse does not exist'}});}
      }
      const inserted=await client.query<{id:string}>(
        `INSERT INTO public.user_roles(user_id,role_id,scope_type,scope_id,granted_by,expires_at)
         VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT DO NOTHING RETURNING id`,
        [id.data,body.data.roleId,body.data.scopeType,body.data.scopeId??null,actor,body.data.expiresAt??null]);
      if(!inserted.rows[0]){
        const existing=await client.query("SELECT id FROM public.user_roles WHERE user_id=$1 AND role_id=$2 AND scope_type=$3 AND scope_id IS NOT DISTINCT FROM $4::uuid",[id.data,body.data.roleId,body.data.scopeType,body.data.scopeId??null]);
        await client.query('ROLLBACK');
        return reply.code(409).send({error:{code:'ROLE_ALREADY_ASSIGNED',message:'This role is already assigned for the selected scope'},data:existing.rows[0]??null});
      }
      await client.query("INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,after_json,reason,correlation_id) VALUES($1,'STAFF_ROLE_GRANTED','STAFF',$2,$3::jsonb,'Platform administrator role assignment',$4)",[actor,id.data,JSON.stringify({assignmentId:inserted.rows[0].id,roleId:body.data.roleId,scopeType:body.data.scopeType,scopeId:body.data.scopeId??null}),request.id]);
      await client.query('COMMIT');
      return reply.code(201).send({data:{assignmentId:inserted.rows[0].id}});
    }catch(error){await client.query('ROLLBACK').catch(()=>undefined);request.log.error({err:error},'Staff role assignment failed');return reply.code(500).send({error:{code:'ROLE_ASSIGNMENT_FAILED',message:'Could not assign role'}});}
    finally{client.release();}
  });
  app.delete<{Params:{staffId:string;assignmentId:string}}>('/staff/:staffId/roles/:assignmentId',{preHandler:guard},async(request,reply)=>{
    if(!database||!request.identity)return reply.code(503).send({error:{code:'STAFF_ADMIN_UNAVAILABLE',message:'Role revocation is unavailable'}});
    const id=uuid.safeParse(request.params.staffId),assignment=uuid.safeParse(request.params.assignmentId);
    if(!id.success||!assignment.success)return reply.code(400).send({error:{code:'VALIDATION_ERROR',message:'Invalid role assignment reference'}});
    const actor=await actorId(database,request.identity);
    if(!actor)return reply.code(403).send({error:{code:'STAFF_NOT_PROVISIONED',message:'Administrator is not provisioned'}});
    if(actor===id.data)return reply.code(409).send({error:{code:'SELF_ROLE_CHANGE_BLOCKED',message:'Administrators cannot revoke their own roles'}});
    const client=await database.connect();
    try{
      await client.query('BEGIN');
      const current=await client.query<{id:string;role_id:string;scope_type:string;scope_id:string|null}>("SELECT id,role_id,scope_type,scope_id FROM public.user_roles WHERE id=$1 AND user_id=$2 FOR UPDATE",[assignment.data,id.data]);
      if(!current.rows[0]){await client.query('ROLLBACK');return reply.code(404).send({error:{code:'ASSIGNMENT_NOT_FOUND',message:'Role assignment not found'}});}
      const role=await client.query<{code:string}>("SELECT code FROM public.roles WHERE id=$1",[current.rows[0].role_id]);
      if(role.rows[0]?.code==='PLATFORM_ADMIN'){
        const count=await client.query<{count:string}>(`SELECT count(DISTINCT ur.user_id)::text AS count FROM public.user_roles ur
          JOIN public.roles r ON r.id=ur.role_id JOIN public.app_users u ON u.id=ur.user_id
          WHERE r.code='PLATFORM_ADMIN' AND u.status='ACTIVE' AND (ur.expires_at IS NULL OR ur.expires_at>now())`);
        if(Number(count.rows[0]?.count??0)<=1){await client.query('ROLLBACK');return reply.code(409).send({error:{code:'LAST_PLATFORM_ADMIN',message:'The last active platform administrator cannot be removed'}});}
      }
      await client.query("DELETE FROM public.user_roles WHERE id=$1",[assignment.data]);
      await client.query("INSERT INTO public.audit_logs(actor_id,action,entity_type,entity_id,before_json,reason,correlation_id) VALUES($1,'STAFF_ROLE_REVOKED','STAFF',$2,$3::jsonb,'Platform administrator role revocation',$4)",[actor,id.data,JSON.stringify({assignmentId:assignment.data,roleId:current.rows[0].role_id,scopeType:current.rows[0].scope_type,scopeId:current.rows[0].scope_id}),request.id]);
      await client.query('COMMIT');
      return reply.send({data:{revoked:true}});
    }catch(error){await client.query('ROLLBACK').catch(()=>undefined);request.log.error({err:error},'Staff role revocation failed');return reply.code(500).send({error:{code:'ROLE_REVOCATION_FAILED',message:'Could not revoke role'}});}
    finally{client.release();}
  });
};
