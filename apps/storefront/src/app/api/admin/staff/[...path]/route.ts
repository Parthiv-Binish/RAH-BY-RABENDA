import { resolveApiBaseUrl } from '@/lib/api-base-url';
import { NextRequest, NextResponse } from 'next/server';
import { getFreshAuthSession } from '@/lib/auth';

export const runtime='nodejs';
export const dynamic='force-dynamic';
type Context={params:Promise<{path:string[]}>};
async function handle(request:NextRequest,context:Context,method:'GET'|'POST'|'PATCH'|'DELETE'){
 const session=await getFreshAuthSession();
 if(!session)return NextResponse.json({error:{code:'UNAUTHENTICATED',message:'Sign in is required'}},{status:401});
 if(method!=='GET'){
  const origin=process.env.AUTH_OIDC_REDIRECT_URI?new URL(process.env.AUTH_OIDC_REDIRECT_URI).origin:request.nextUrl.origin;
  if(request.headers.get('origin')!==origin)return NextResponse.json({error:{code:'INVALID_ORIGIN',message:'Request origin is not allowed'}},{status:403});
 }
 const {path}=await context.params;
 if(!path.length||path.some(part=>!/^[a-zA-Z0-9._~-]{1,128}$/.test(part)||part==='.'||part==='..'))return NextResponse.json({error:{code:'INVALID_PATH',message:'Staff API path is invalid'}},{status:400});
 const base=resolveApiBaseUrl(process.env.API_BASE_URL,process.env.NODE_ENV);
 if(!base)return NextResponse.json({error:{code:'API_NOT_CONFIGURED',message:'The private API origin is not configured securely'}},{status:503});
 let body:string|undefined;
 if(method==='POST'||method==='PATCH'){
  body=await request.text();
  if(new TextEncoder().encode(body).byteLength>1_048_576)return NextResponse.json({error:{code:'PAYLOAD_TOO_LARGE',message:'Request body exceeds the 1 MiB limit'}},{status:413});
 }
 const target=new URL('/api/v1/admin/staff/'+path.map(encodeURIComponent).join('/'),base);
 target.search=request.nextUrl.search;
 try{
  const upstream=await fetch(target,{method,headers:{Authorization:'Bearer '+session.accessToken,...(body!==undefined?{'Content-Type':request.headers.get('content-type')??'application/json'}:{})},...(body!==undefined?{body}:{}),cache:'no-store',redirect:'error'});
  const headers=new Headers({'Cache-Control':'no-store'});const type=upstream.headers.get('content-type');if(type)headers.set('Content-Type',type);
  return new NextResponse(await upstream.arrayBuffer(),{status:upstream.status,headers});
 }catch{return NextResponse.json({error:{code:'API_UNAVAILABLE',message:'Staff administration API is unavailable'}},{status:503});}
}
export const GET=(r:NextRequest,c:Context)=>handle(r,c,'GET');
export const POST=(r:NextRequest,c:Context)=>handle(r,c,'POST');
export const PATCH=(r:NextRequest,c:Context)=>handle(r,c,'PATCH');
export const DELETE=(r:NextRequest,c:Context)=>handle(r,c,'DELETE');
