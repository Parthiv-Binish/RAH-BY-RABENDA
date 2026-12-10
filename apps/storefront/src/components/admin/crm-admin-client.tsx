'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';

type Customer = { id:string; status:string; createdAt:string; orderCount:number; capturedSpendMinor:string; ticketCount:number; noteCount?:number };
type Profile = Customer & { orders:Array<{id:string;orderNumber:string;orderStatus:string;paymentStatus:string;totalMinor:string;createdAt:string}>; tickets:Array<{id:string;ticketNumber:string;subject:string;priority:string;status:string;createdAt:string}>; tags:Array<{id:string;code:string;label:string}>; notes:Array<{id:string;note:string;createdAt:string;authorEmployeeCode:string|null}>; consent:Array<{purpose:string;channel:string;decision:string;policyVersion:string;recordedAt:string}> };
type Envelope<T> = { data?:T; error?:{message?:string} };
const money=(minor:string)=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(Number(minor||0)/100);

export function CrmAdminClient() {
  const router=useRouter();
  const [items,setItems]=useState<Customer[]>([]);
  const [selected,setSelected]=useState<Profile|null>(null);
  const [query,setQuery]=useState('');
  const [note,setNote]=useState('');
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');

  const load=useCallback(async()=>{
    setLoading(true);setError('');
    try {
      const session=await fetch('/api/auth/session',{cache:'no-store'});
      const auth=await session.json() as {authenticated?:boolean};
      if(!auth.authenticated){router.replace('/admin/login');return;}
      const response=await fetch('/api/admin/crm/customers?limit=50'+(query.trim()?'&q='+encodeURIComponent(query.trim()):''),{cache:'no-store'});
      const payload=await response.json() as Envelope<Customer[]>;
      if(response.status===401){router.replace('/admin/login');return;}
      if(!response.ok)throw new Error(payload.error?.message??'Customer directory is unavailable.');
      setItems(payload.data??[]);
    } catch(cause){setError(cause instanceof Error?cause.message:'Could not load CRM.');}
    finally{setLoading(false);}
  },[query,router]);

  useEffect(()=>{void load();},[load]);

  async function openCustomer(id:string){
    setBusy(true);setError('');setMessage('');
    try{
      const response=await fetch('/api/admin/crm/customers/'+id,{cache:'no-store'});
      const payload=await response.json() as Envelope<Profile>;
      if(!response.ok||!payload.data)throw new Error(payload.error?.message??'Customer profile is unavailable.');
      setSelected(payload.data);
    }catch(cause){setError(cause instanceof Error?cause.message:'Could not load customer profile.');}
    finally{setBusy(false);}
  }

  async function addNote(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(!selected||!note.trim())return;
    setBusy(true);setError('');setMessage('');
    try{
      const response=await fetch('/api/admin/crm/customers/'+selected.id+'/notes',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({note:note.trim()})});
      const payload=await response.json() as Envelope<{id:string}>;
      if(!response.ok)throw new Error(payload.error?.message??'Note could not be saved.');
      setNote('');setMessage('Staff-only note saved and audit event recorded.');await openCustomer(selected.id);
    }catch(cause){setError(cause instanceof Error?cause.message:'Could not save note.');}
    finally{setBusy(false);}
  }

  return <div className="admin-content">
    <div className="admin-title-row"><div><p className="eyebrow">CUSTOMER RELATIONSHIPS</p><h1>CRM · Customer 360</h1><p>Privacy-minimised customer history, order and support context, consent status and internal notes.</p></div><button className="admin-secondary-button" onClick={()=>void load()} disabled={loading}>Refresh</button></div>
    {error&&<p className="admin-error" role="alert">{error}</p>}{message&&<p className="admin-hint" role="status">{message}</p>}
    <section className="admin-panel">
      <form className="admin-search-form" onSubmit={event=>{event.preventDefault();void load();}}><label>Search by customer reference<input value={query} onChange={event=>setQuery(event.target.value)} placeholder="Customer UUID" maxLength={80}/></label><button className="admin-primary-button" type="submit" disabled={loading}>Search</button></form>
      {loading?<p>Loading customers…</p>:items.length===0?<p>No customers match this reference.</p>:<div className="admin-table-wrap"><table><thead><tr><th>Customer reference</th><th>Status</th><th>Orders</th><th>Captured spend</th><th>Support</th><th></th></tr></thead><tbody>{items.map(item=><tr key={item.id}><td><code>{item.id}</code><small>Joined {new Date(item.createdAt).toLocaleDateString('en-IN')}</small></td><td>{item.status}</td><td>{item.orderCount}</td><td>{money(item.capturedSpendMinor)}</td><td>{item.ticketCount}</td><td><button className="admin-secondary-button" onClick={()=>void openCustomer(item.id)} disabled={busy}>Open profile</button></td></tr>)}</tbody></table></div>}
    </section>
    {selected&&<section className="admin-panel">
      <div className="admin-list-heading"><div><p className="eyebrow">CUSTOMER PROFILE</p><h2>{selected.id}</h2></div><button className="admin-secondary-button" onClick={()=>setSelected(null)}>Close</button></div>
      <p>{selected.status} · {selected.orderCount} orders · {money(selected.capturedSpendMinor)} captured spend · {selected.ticketCount} support tickets</p>
      <h3>Consent register</h3>{selected.consent.length?<div className="admin-table-wrap"><table><thead><tr><th>Purpose</th><th>Channel</th><th>Latest decision</th><th>Policy</th><th>Recorded</th></tr></thead><tbody>{selected.consent.map((item,i)=><tr key={item.purpose+item.channel+i}><td>{item.purpose}</td><td>{item.channel}</td><td>{item.decision}</td><td>{item.policyVersion}</td><td>{new Date(item.recordedAt).toLocaleString('en-IN')}</td></tr>)}</tbody></table></div>:<p>No consent events recorded.</p>}
      <h3>Recent orders</h3>{selected.orders.length?<ul>{selected.orders.map(order=><li key={order.id}>{order.orderNumber} · {order.orderStatus} · {order.paymentStatus} · {money(order.totalMinor)}</li>)}</ul>:<p>No orders.</p>}
      <h3>Support history</h3>{selected.tickets.length?<ul>{selected.tickets.map(ticket=><li key={ticket.id}>{ticket.ticketNumber} · {ticket.subject} · {ticket.priority} · {ticket.status}</li>)}</ul>:<p>No support tickets.</p>}
      <h3>Tags</h3>{selected.tags.length?<p>{selected.tags.map(tag=>tag.label).join(' · ')}</p>:<p>No active tags.</p>}
      <h3>Staff-only notes</h3>{selected.notes.map(item=><blockquote key={item.id}>{item.note}<small>{item.authorEmployeeCode??'Staff'} · {new Date(item.createdAt).toLocaleString('en-IN')}</small></blockquote>)}
      <form className="admin-product-form" onSubmit={addNote}><label>Add internal note<textarea value={note} onChange={event=>setNote(event.target.value)} minLength={3} maxLength={2000} required/></label><button className="admin-primary-button" disabled={busy||note.trim().length<3}>Save staff-only note</button></form>
      <p className="admin-hint">Contact details and full address lines are intentionally excluded from this CRM view. Access is permission-gated; notes are staff-only and audited.</p>
    </section>}
  </div>;
}
