'use client';
import {useCallback,useEffect,useState,type FormEvent} from 'react';
import {useRouter} from 'next/navigation';
type Content={announcementEnabled:boolean;announcementText:string;heroEyebrow:string;heroTitle:string;heroDescription:string;primaryCtaLabel:string;primaryCtaHref:string;secondaryCtaLabel:string;secondaryCtaHref:string;storyTitle:string;storyDescription:string};
type Draft={id:string;revision:number;payload:Content;createdAt:string;authorEmployeeCode:string|null};
type Envelope<T>={data?:T;error?:{message?:string}};
const defaults:Content={announcementEnabled:false,announcementText:'',heroEyebrow:'RAH BY RABENDA / THE EVERYDAY EDIT',heroTitle:'Good things.\nEvery day.',heroDescription:'Discover clothing and lifestyle pieces chosen to bring a little more ease, character and confidence to everyday living.',primaryCtaLabel:'SHOP THE COLLECTION',primaryCtaHref:'/collections/men',secondaryCtaLabel:'Explore departments',secondaryCtaHref:'/#departments',storyTitle:'Less noise.\nMore of what matters.',storyDescription:'We believe the best things earn their place in your everyday. Explore a growing collection across clothing and lifestyle, with clear product details and a shopping experience designed to feel easy.'};
export function ContentAdminClient(){
 const router=useRouter();const [form,setForm]=useState<Content>(defaults);const [current,setCurrent]=useState<{revision:number;payload:Content;publishedAt:string}|null>(null);const [drafts,setDrafts]=useState<Draft[]>([]);const [loading,setLoading]=useState(true);const [busy,setBusy]=useState('');const [error,setError]=useState('');const [message,setMessage]=useState('');
 const load=useCallback(async()=>{
  setLoading(true);setError('');
  try{const auth=await fetch('/api/auth/session',{cache:'no-store'});const authData=await auth.json() as {authenticated?:boolean};if(!authData.authenticated){router.replace('/admin/login');return;}
   const res=await fetch('/api/admin/content/homepage',{cache:'no-store'});const payload=await res.json() as Envelope<{current:{revision:number;payload:Content;publishedAt:string}|null;drafts:Draft[]}>;
   if(res.status===401){router.replace('/admin/login');return;}if(!res.ok||!payload.data)throw new Error(payload.error?.message??'CMS workspace is unavailable.');
   setCurrent(payload.data.current);setDrafts(payload.data.drafts??[]);if(payload.data.drafts?.[0])setForm(payload.data.drafts[0].payload);else if(payload.data.current)setForm(payload.data.current.payload);else setForm(defaults);
  }catch(e){setError(e instanceof Error?e.message:'Could not load CMS.');}finally{setLoading(false);}
 },[router]);
 useEffect(()=>{void load();},[load]);
 function set<K extends keyof Content>(key:K,value:Content[K]){setForm(state=>({...state,[key]:value}));}
 async function save(event:FormEvent<HTMLFormElement>){event.preventDefault();setBusy('save');setError('');setMessage('');
  try{const res=await fetch('/api/admin/content/homepage/drafts',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(form)});const data=await res.json() as Envelope<{revision:number}>;
   if(!res.ok)throw new Error(data.error?.message??'Draft could not be saved.');setMessage('Homepage draft v'+data.data?.revision+' saved. A different platform administrator must publish it.');await load();
  }catch(e){setError(e instanceof Error?e.message:'Draft save failed.');}finally{setBusy('');}
 }
 async function publish(draft:Draft){if(!window.confirm('Publish homepage revision v'+draft.revision+'? This replaces the live homepage content.'))return;setBusy(draft.id);setError('');setMessage('');
  try{const res=await fetch('/api/admin/content/homepage/drafts/'+draft.id+'/publish',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});const data=await res.json() as Envelope<{revision:number}>;
   if(!res.ok)throw new Error(data.error?.message??'Publish failed.');setMessage('Homepage revision v'+data.data?.revision+' is now live.');await load();
  }catch(e){setError(e instanceof Error?e.message:'Publish failed.');}finally{setBusy('');}
 }
 const field=(key:keyof Content,label:string,rows=1)=><label>{label}{rows===1?<input value={String(form[key])} onChange={e=>set(key,e.target.value as never)} maxLength={key.includes('Href')?240:500}/>:<textarea rows={rows} value={String(form[key])} onChange={e=>set(key,e.target.value as never)} maxLength={500}/>}</label>;
 return <div className="admin-content">
  <div className="admin-title-row"><div><p className="eyebrow">STOREFRONT EXPERIENCE</p><h1>Homepage content studio</h1><p>Edit homepage copy and calls to action. Drafts require independent publishing by a platform administrator.</p></div><button className="admin-secondary-button" onClick={()=>void load()} disabled={loading}>Refresh</button></div>
  {error&&<p className="admin-error" role="alert">{error}</p>}{message&&<p className="admin-hint" role="status">{message}</p>}
  <section className="admin-panel"><div className="admin-list-heading"><div><p className="eyebrow">LIVE CONTENT</p><h2>{current?'Published revision v'+current.revision:'No CMS revision published'}</h2></div>{current&&<span>{new Date(current.publishedAt).toLocaleString('en-IN')}</span>}</div><p>{current?'The storefront is currently using this revision.':'The storefront is using its built-in fallback copy.'}</p></section>
  <section className="admin-panel"><p className="eyebrow">HOMEPAGE EDITOR</p><h2>Content draft</h2>
   <form className="admin-product-form" onSubmit={save}>
    <label className="admin-checkbox-label"><input type="checkbox" checked={form.announcementEnabled} onChange={e=>set('announcementEnabled',e.target.checked)}/> Show announcement strip</label>
    {field('announcementText','Announcement text')}
    {field('heroEyebrow','Hero eyebrow')}
    {field('heroTitle','Hero title',2)}
    {field('heroDescription','Hero description',3)}
    {field('primaryCtaLabel','Primary button label')}
    {field('primaryCtaHref','Primary internal link')}
    {field('secondaryCtaLabel','Secondary button label')}
    {field('secondaryCtaHref','Secondary internal link')}
    {field('storyTitle','Story heading',2)}
    {field('storyDescription','Story description',3)}
    <button className="admin-primary-button" type="submit" disabled={busy!==''}>{busy==='save'?'Saving…':'Save draft'}</button>
   </form>
   <p className="admin-hint">Only internal relative links are accepted. This editor does not accept raw HTML or arbitrary scripts. Image uploads and scheduled publishing are not part of this first CMS release.</p>
  </section>
  <section className="admin-panel"><p className="eyebrow">MAKER-CHECKER PUBLISHING</p><h2>Unpublished revisions</h2>
   {loading?<p>Loading drafts…</p>:drafts.length===0?<p>No pending drafts.</p>:<div className="admin-table-wrap"><table><thead><tr><th>Revision</th><th>Author</th><th>Created</th><th>Action</th></tr></thead><tbody>{drafts.map(draft=><tr key={draft.id}><td>v{draft.revision}</td><td>{draft.authorEmployeeCode??'Staff'}</td><td>{new Date(draft.createdAt).toLocaleString('en-IN')}</td><td><button className="admin-secondary-button" disabled={busy!==''} onClick={()=>void publish(draft)}>Publish</button></td></tr>)}</tbody></table></div>}
   <p className="admin-hint">The API blocks an author from publishing their own draft. Publishing requires a separate permission and creates an immutable audit event.</p>
  </section>
 </div>;
}
