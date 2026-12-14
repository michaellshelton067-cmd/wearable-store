import {loginCustomer} from './customer-auth-service.mjs';
export function customerLoginHandler({identityProvider,sessions,rateLimiter,allowedOrigin,enabled=false}){
 return async request=>{
  const reply=(body,status,headers={})=>Response.json(body,{status,headers:{'Cache-Control':'no-store',...headers}});
  if(!enabled)return reply({error:'Unavailable'},503);
  if(request.method!=='POST'||request.headers.get('origin')!==allowedOrigin)return reply({error:'Forbidden'},403);
  if(!request.headers.get('content-type')?.startsWith('application/json'))return reply({error:'Invalid request'},415);
  try{
   const reader=request.body?.getReader();if(!reader)return reply({error:'Invalid request'},400);
   let size=0;const chunks=[];
   while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>4096){await reader.cancel();return reply({error:'Invalid request'},413);}chunks.push(Buffer.from(value));}
   const {email,password}=JSON.parse(Buffer.concat(chunks).toString('utf8'));
   if(typeof email!=='string'||email.length>254||typeof password!=='string'||!password||password.length>1024)return reply({error:'Invalid credentials'},401);
   if(!await rateLimiter.allow(email.trim().toLowerCase()))return reply({error:'Try again later'},429);
   const result=await loginCustomer({email,password},{identityProvider,sessions});
   return reply({authenticated:true},200,{'Set-Cookie':result.setCookie});
  }catch{return reply({error:'Unable to sign in'},401);}
 };
}
