'use client';

import {useCallback,useEffect,useState,type FormEvent} from 'react';
import {useRouter} from 'next/navigation';

type Assignment={assignmentId:string;roleId:string;roleCode:string;roleName:string;scopeType:'GLOBAL'|'STORE'|'WAREHOUSE';scopeId:string|null;expiresAt:string|null};
type Staff={id:string;accountStatus:string;employeeCode:string;department:string|null;jobTitle:string|null;staffStatus:string;createdAt:string;roles:Assignment[]};
type Role={id:string;code:string;name:string;description:string|null;scopeType:'GLOBAL'|'STORE'|'WAREHOUSE';isSystem:boolean;permissionCount:number;permissionCodes:string[]};
type Permission={code:string;module:string;action:string;description:string|null};
type Envelope<T>={data?:T;error?:{message?:string;code?:string}};
export function StaffAdminClient(){
 const router=useRouter();
 const [staff,setStaff]=useState<Staff[]>([]);
 const [roles,setRoles]=useState<Role[]>([]);const [permissions,setPermissions]=useState<Permission[]>([]);
 const [newRoleCode,setNewRoleCode]=useState('');const [newRoleName,setNewRoleName]=useState('');const [newRoleDescription,setNewRoleDescription]=useState('');const [newRoleScope,setNewRoleScope]=useState<'GLOBAL'|'STORE'|'WAREHOUSE'>('GLOBAL');const [newRolePermissions,setNewRolePermissions]=useState<string[]>([]);const [editingRole,setEditingRole]=useState<Role|null>(null);const [editPermissionCodes,setEditPermissionCodes]=useState<string[]>([]);
 const [selected,setSelected]=useState('');
 const [authSubject,setAuthSubject]=useState('');const [employeeCode,setEmployeeCode]=useState('');const [department,setDepartment]=useState('');const [jobTitle,setJobTitle]=useState('');
 const [roleId,setRoleId]=useState('');
 const [scopeId,setScopeId]=useState('');
 const [expiresAt,setExpiresAt]=useState('');
 const [loading,setLoading]=useState(true);
 const [busy,setBusy]=useState('');
 const [error,setError]=useState('');
 const [message,setMessage]=useState('');
 const selectedRole=roles.find(role=>role.id===roleId);
 const load=useCallback(async()=>{
  setLoading(true);setError('');
  try{
   const auth=await fetch('/api/auth/session',{cache:'no-store'});const authData=await auth.json() as {authenticated?:boolean};
   if(!authData.authenticated){router.replace('/admin/login');return;}
   const [staffRes,rolesRes,permissionsRes]=await Promise.all([fetch('/api/admin/staff/staff',{cache:'no-store'}),fetch('/api/admin/staff/roles',{cache:'no-store'}),fetch('/api/admin/staff/permissions',{cache:'no-store'})]);
   const [s,r,p]=await Promise.all([staffRes.json() as Promise<Envelope<Staff[]>>,rolesRes.json() as Promise<Envelope<Role[]>>,permissionsRes.json() as Promise<Envelope<Permission[]>>]);
   if([staffRes,rolesRes,permissionsRes].some(response=>response.status===401)){router.replace('/admin/login');return;}
   if(!staffRes.ok)throw new Error(s.error?.message??'Staff directory is unavailable.');
   if(!rolesRes.ok)throw new Error(r.error?.message??'Role directory is unavailable.');
   if(!permissionsRes.ok)throw new Error(p.error?.message??'Permission catalogue is unavailable.');
   setStaff(s.data??[]);setRoles(r.data??[]);setPermissions(p.data??[]);
   if(!roleId&&r.data?.[0])setRoleId(r.data[0].id);
  }catch(e){setError(e instanceof Error?e.message:'Could not load staff administration.');}
  finally{setLoading(false);}
 },[router,roleId]);
 useEffect(()=>{void load();},[load]);
 async function provision(event:FormEvent<HTMLFormElement>){
  event.preventDefault();setBusy('provision');setError('');setMessage('');
  try{
   const res=await fetch('/api/admin/staff/staff',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({authSubject:authSubject.trim(),employeeCode:employeeCode.trim().toUpperCase(),department:department.trim()||null,jobTitle:jobTitle.trim()||null})});
   const data=await res.json() as Envelope<{employeeCode:string}>;
   if(!res.ok)throw new Error(data.error?.message??'Staff provisioning failed.');
   setAuthSubject('');setEmployeeCode('');setDepartment('');setJobTitle('');setMessage('Staff identity '+(data.data?.employeeCode??'')+' provisioned. Assign the least-privilege role next.');await load();
  }catch(e){setError(e instanceof Error?e.message:'Staff provisioning failed.');}finally{setBusy('');}
 }
 async function createRole(event:FormEvent<HTMLFormElement>){
  event.preventDefault();setBusy('create-role');setError('');setMessage('');
  try{const res=await fetch('/api/admin/staff/roles',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({code:newRoleCode.trim().toUpperCase(),name:newRoleName.trim(),description:newRoleDescription.trim()||null,scopeType:newRoleScope,permissionCodes:newRolePermissions})});const data=await res.json() as Envelope<unknown>;
   if(!res.ok)throw new Error(data.error?.message??'Custom role could not be created.');
   setNewRoleCode('');setNewRoleName('');setNewRoleDescription('');setNewRoleScope('GLOBAL');setNewRolePermissions([]);setMessage('Custom role created and audited.');await load();
  }catch(e){setError(e instanceof Error?e.message:'Custom role creation failed.');}finally{setBusy('');}
 }
 async function saveRolePermissions(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(!editingRole)return;setBusy('edit-role');setError('');setMessage('');
  try{const res=await fetch('/api/admin/staff/roles/'+editingRole.id+'/permissions',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({permissionCodes:editPermissionCodes})});const data=await res.json() as Envelope<unknown>;
   if(!res.ok)throw new Error(data.error?.message??'Role permissions could not be updated.');
   setEditingRole(null);setMessage('Custom role permissions updated and audited.');await load();
  }catch(e){setError(e instanceof Error?e.message:'Role permission update failed.');}finally{setBusy('');}
 }
 function togglePermission(list:string[],setter:(value:string[])=>void,code:string,checked:boolean){setter(checked?[...list,code]:list.filter(value=>value!==code));}
 async function changeStatus(item:Staff){
  const next=item.accountStatus==='ACTIVE'?'SUSPENDED':'ACTIVE';
  if(!window.confirm((next==='SUSPENDED'?'Suspend':'Reactivate')+' '+item.employeeCode+'?'))return;
  setBusy(item.id);setError('');setMessage('');
  try{
   const res=await fetch('/api/admin/staff/staff/'+item.id+'/status',{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({status:next})});
   const data=await res.json() as Envelope<unknown>;
   if(!res.ok)throw new Error(data.error?.message??'Staff status could not be changed.');
   setMessage(item.employeeCode+' account status updated.');await load();
  }catch(e){setError(e instanceof Error?e.message:'Status update failed.');}
  finally{setBusy('');}
 }
 async function grant(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(!selected||!selectedRole)return;
  if(selectedRole.scopeType!=='GLOBAL'&&!scopeId.trim()){setError('A store or warehouse scope ID is required.');return;}
  setBusy('grant');setError('');setMessage('');
  try{
   const res=await fetch('/api/admin/staff/staff/'+selected+'/roles',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({roleId,scopeType:selectedRole.scopeType,scopeId:selectedRole.scopeType==='GLOBAL'?null:scopeId.trim(),expiresAt:expiresAt?new Date(expiresAt).toISOString():null})});
   const data=await res.json() as Envelope<unknown>;
   if(!res.ok)throw new Error(data.error?.message??'Role assignment failed.');
   setScopeId('');setExpiresAt('');setMessage('Role assigned and audit event recorded.');await load();
  }catch(e){setError(e instanceof Error?e.message:'Role assignment failed.');}
  finally{setBusy('');}
 }
 async function revoke(item:Staff,assignment:Assignment){
  if(!window.confirm('Revoke '+assignment.roleName+' from '+item.employeeCode+'?'))return;
  setBusy(assignment.assignmentId);setError('');setMessage('');
  try{
   const res=await fetch('/api/admin/staff/staff/'+item.id+'/roles/'+assignment.assignmentId,{method:'DELETE'});
   const data=await res.json() as Envelope<unknown>;
   if(!res.ok)throw new Error(data.error?.message??'Role revocation failed.');
   setMessage('Role revoked and audit event recorded.');await load();
  }catch(e){setError(e instanceof Error?e.message:'Role revocation failed.');}
  finally{setBusy('');}
 }
 return <div className="admin-content">
  <div className="admin-title-row"><div><p className="eyebrow">IDENTITY & ACCESS</p><h1>Staff & role administration</h1><p>Manage already-provisioned staff accounts and scoped role grants. New identities must first complete your trusted identity-provider onboarding.</p></div><button className="admin-secondary-button" onClick={()=>void load()} disabled={loading}>Refresh</button></div>
  {error&&<p className="admin-error" role="alert">{error}</p>}{message&&<p className="admin-hint" role="status">{message}</p>}
  <section className="admin-panel"><p className="eyebrow">STAFF ONBOARDING</p><h2>Provision an existing identity</h2>
   <form className="admin-product-form" onSubmit={provision}>
    <label>Identity-provider subject<input value={authSubject} onChange={e=>setAuthSubject(e.target.value)} minLength={2} maxLength={255} required placeholder="Exact subject claim from the configured OIDC provider"/></label>
    <label>Employee code<input value={employeeCode} onChange={e=>setEmployeeCode(e.target.value.toUpperCase())} minLength={2} maxLength={32} required placeholder="e.g. RAH-OPS-001"/></label>
    <label>Department<input value={department} onChange={e=>setDepartment(e.target.value)} maxLength={100}/></label>
    <label>Job title<input value={jobTitle} onChange={e=>setJobTitle(e.target.value)} maxLength={120}/></label>
    <button className="admin-primary-button" disabled={busy!==''||!authSubject.trim()||!employeeCode.trim()}>{busy==='provision'?'Provisioning…':'Provision staff account'}</button>
   </form>
   <p className="admin-hint">Create the person in your trusted OIDC identity provider first, then enter its exact subject claim here. This action never converts an existing customer account into staff. New staff receive no roles until separately assigned.</p>
  </section>
  <section className="admin-panel"><p className="eyebrow">ROLE CATALOGUE</p><h2>Available roles</h2><div className="admin-table-wrap"><table><thead><tr><th>Role</th><th>Scope</th><th>Permissions</th><th>Type</th><th></th></tr></thead><tbody>{roles.map(role=><tr key={role.id}><td><strong>{role.name}</strong><small>{role.code}</small></td><td>{role.scopeType}</td><td>{role.permissionCount}</td><td>{role.isSystem?'System role':'Custom role'}</td><td>{!role.isSystem&&<button className="admin-secondary-button" onClick={()=>{setEditingRole(role);setEditPermissionCodes(role.permissionCodes??[]);}}>Edit permissions</button>}</td></tr>)}</tbody></table></div>
   <p className="admin-hint">System roles are immutable. Custom roles can be created and edited here. The API blocks delegation of the staff-management permission through custom roles.</p>
  </section>
  <section className="admin-panel"><p className="eyebrow">CUSTOM ROLE BUILDER</p><h2>Create role and permission set</h2><form className="admin-product-form" onSubmit={createRole}>
   <label>Role code<input value={newRoleCode} onChange={e=>setNewRoleCode(e.target.value.toUpperCase())} maxLength={40} minLength={3} required placeholder="e.g. CATALOGUE_EDITOR"/></label>
   <label>Role name<input value={newRoleName} onChange={e=>setNewRoleName(e.target.value)} maxLength={100} minLength={2} required/></label>
   <label>Scope<select value={newRoleScope} onChange={e=>setNewRoleScope(e.target.value as 'GLOBAL'|'STORE'|'WAREHOUSE')}><option value="GLOBAL">Global</option><option value="STORE">Store</option><option value="WAREHOUSE">Warehouse</option></select></label>
   <label>Description<input value={newRoleDescription} onChange={e=>setNewRoleDescription(e.target.value)} maxLength={500}/></label>
   <div className="admin-permission-grid">{permissions.map(permission=><label key={permission.code} className="admin-checkbox-label"><input type="checkbox" checked={newRolePermissions.includes(permission.code)} disabled={permission.code==='staff.manage'} onChange={e=>togglePermission(newRolePermissions,setNewRolePermissions,permission.code,e.target.checked)}/><span><strong>{permission.code}</strong><small>{permission.description??permission.module+' · '+permission.action}</small></span></label>)}</div>
   <button className="admin-primary-button" disabled={busy!==''||!newRoleCode.trim()||!newRoleName.trim()}>{busy==='create-role'?'Creating…':'Create custom role'}</button>
  </form></section>
  {editingRole&&<section className="admin-panel"><div className="admin-list-heading"><div><p className="eyebrow">CUSTOM ROLE PERMISSIONS</p><h2>{editingRole.name}</h2><p>{editingRole.code} · {editingRole.scopeType}</p></div><button className="admin-secondary-button" onClick={()=>setEditingRole(null)}>Close</button></div>
   <form className="admin-product-form" onSubmit={saveRolePermissions}><div className="admin-permission-grid">{permissions.map(permission=><label key={permission.code} className="admin-checkbox-label"><input type="checkbox" checked={editPermissionCodes.includes(permission.code)} disabled={permission.code==='staff.manage'} onChange={e=>togglePermission(editPermissionCodes,setEditPermissionCodes,permission.code,e.target.checked)}/><span><strong>{permission.code}</strong><small>{permission.description??permission.module+' · '+permission.action}</small></span></label>)}</div><button className="admin-primary-button" disabled={busy!==''}>{busy==='edit-role'?'Saving…':'Save permission set'}</button></form>
  </section>}
  <section className="admin-panel"><div className="admin-list-heading"><div><p className="eyebrow">STAFF DIRECTORY</p><h2>Provisioned staff</h2></div><span>{staff.length}</span></div>
   {loading?<p>Loading staff…</p>:staff.length===0?<p>No staff identities have been provisioned.</p>:<div className="admin-table-wrap"><table><thead><tr><th>Employee</th><th>Account</th><th>Roles & scopes</th><th>Actions</th></tr></thead><tbody>{staff.map(item=><tr key={item.id}><td><strong>{item.employeeCode}</strong><small>{item.jobTitle??item.department??'Staff'} · {new Date(item.createdAt).toLocaleDateString('en-IN')}</small></td><td>{item.accountStatus}</td><td>{item.roles.length?item.roles.map(role=><div key={role.assignmentId} className="admin-inline-actions"><span>{role.roleName} · {role.scopeType}{role.scopeId?' · '+role.scopeId:''}</span><button className="admin-text-button" disabled={busy!==''} onClick={()=>void revoke(item,role)}>Revoke</button></div>):'No active roles'}</td><td><button className="admin-secondary-button" disabled={busy!==''} onClick={()=>{setSelected(item.id);setMessage('Role assignment target: '+item.employeeCode);}}>{selected===item.id?'Selected':'Assign role'}</button><button className="admin-secondary-button" disabled={busy!==''} onClick={()=>void changeStatus(item)}>{item.accountStatus==='ACTIVE'?'Suspend':'Reactivate'}</button></td></tr>)}</tbody></table></div>}
  </section>
  {selected&&<section className="admin-panel"><div className="admin-list-heading"><div><p className="eyebrow">ACCESS GRANT</p><h2>Assign role</h2><p>{staff.find(item=>item.id===selected)?.employeeCode}</p></div><button className="admin-secondary-button" onClick={()=>setSelected('')}>Close</button></div>
   <form className="admin-product-form" onSubmit={grant}>
    <label>Role<select value={roleId} onChange={event=>setRoleId(event.target.value)} required>{roles.map(role=><option key={role.id} value={role.id}>{role.name} · {role.scopeType}</option>)}</select></label>
    {selectedRole&&selectedRole.scopeType!=='GLOBAL'&&<label>{selectedRole.scopeType} ID<input value={scopeId} onChange={event=>setScopeId(event.target.value)} placeholder="UUID of the store or warehouse" required/></label>}
    <label>Expiry (optional)<input type="datetime-local" value={expiresAt} onChange={event=>setExpiresAt(event.target.value)}/></label>
    <button className="admin-primary-button" disabled={busy!==''||!selectedRole}>{busy==='grant'?'Assigning…':'Grant role'}</button>
   </form>
   <p className="admin-hint">Role grants are recorded in the immutable audit trail. Self-role changes are blocked; the last active platform administrator cannot be revoked.</p>
  </section>}
 </div>;
}
