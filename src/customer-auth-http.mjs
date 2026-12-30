import {loginCustomer} from './customer-auth-service.mjs';
import {isIP} from 'node:net';
import {revokeCustomerSession} from './customer-session.mjs';
import {clearCustomerSessionCookie} from './customer-session-repository.mjs';
export function customerLoginHandler({identityProvider,sessions,rateLimiter,allowedOrigin,enabled=false,register=false,trustedProxyHops=0}){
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
   const normalized=email.trim().toLowerCase();
   if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(normalized)||normalized.length>254)return reply({error:'Invalid credentials'},401);
   if(register&&(password.length<12||Buffer.byteLength(password)>72))return reply({error:'Use 12 or more characters, up to 72 bytes'},400);
   let clientIp=null;
   if(Number.isInteger(trustedProxyHops)&&trustedProxyHops>0&&trustedProxyHops<=5){
    const chain=(request.headers.get('x-forwarded-for')||'').split(',').map(value=>value.trim()).filter(Boolean);
    const index=chain.length-trustedProxyHops-1;
    if(index>=0&&isIP(chain[index]))clientIp=chain[index];
   }
   if(!await rateLimiter.allow(normalized,clientIp))return reply({error:'Try again later'},429);
   const credentials={email:normalized,password};
   if(register)await identityProvider.register(credentials);
   const result=await loginCustomer(credentials,{identityProvider,sessions});
   return reply({authenticated:true},200,{'Set-Cookie':result.setCookie});
  }catch{return reply({error:'Unable to sign in'},401);}
 };
}
export async function customerLogout(request,{sessions,allowedOrigin},token){
 const headers={'Cache-Control':'no-store'};
 if(request.method!=='POST'||request.headers.get('origin')!==allowedOrigin)
  return Response.json({error:'Forbidden'},{status:403,headers});
 await revokeCustomerSession(token,sessions);
 return Response.json({authenticated:false},{headers:{...headers,'Set-Cookie':clearCustomerSessionCookie()}});
}
