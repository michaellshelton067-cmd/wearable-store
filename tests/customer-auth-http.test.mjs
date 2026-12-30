import test from 'node:test';
import assert from 'node:assert/strict';
import {customerLoginHandler,customerLogout} from '../src/customer-auth-http.mjs';
const origin='https://fixture.example',config={enabled:true,allowedOrigin:origin,identityProvider:{verifyCredentials:async()=>({verified:true,customerId:'fixture',accessToken:'private'})},sessions:{saveSession:async()=>{}},rateLimiter:{allow:async()=>true}};
const request=(o=origin)=>new Request(origin+'/login',{method:'POST',headers:{origin:o,'content-type':'application/json'},body:JSON.stringify({email:'fixture@example.com',password:'fixture'})});
test('disabled and cross-origin login rejected',async()=>{assert.equal((await customerLoginHandler({...config,enabled:false})(request())).status,503);assert.equal((await customerLoginHandler(config)(request('https://other.example'))).status,403);});
test('rate limit prevents login',async()=>assert.equal((await customerLoginHandler({...config,rateLimiter:{allow:async()=>false}})(request())).status,429));
test('verified login issues secure cookie',async()=>{const response=await customerLoginHandler(config)(request());assert.equal(response.status,200);assert.ok(response.headers.get('set-cookie').includes('HttpOnly'));});
test('logout requires same origin and revokes only a hashed token',async()=>{
 const revoked=[];
 const services={...config,sessions:{revokeSession:async hash=>revoked.push(hash)}};
 const token='a'.repeat(64);
 assert.equal((await customerLogout(request('https://other.example'),services,token)).status,403);
 assert.equal(revoked.length,0);
 const response=await customerLogout(request(),services,token);
 assert.match(response.headers.get('set-cookie'),/Max-Age=0/);
 assert.equal(revoked.length,1);
 assert.match(revoked[0],/^[a-f0-9]{64}$/);
 assert.notEqual(revoked[0],token);
});
test('registration validates input before provider writes and shares login throttling',async()=>{
 let calls=0;
 const handler=customerLoginHandler({...config,register:true,rateLimiter:{allow:async()=>false},
  identityProvider:{register:async()=>calls++}});
 assert.equal((await handler(request())).status,400);
 const valid=new Request(origin+'/register',{method:'POST',headers:{origin,'Content-Type':'application/json'},
  body:JSON.stringify({email:'customer@example.invalid',password:'long enough for testing'})});
 assert.equal((await handler(valid)).status,429);
 assert.equal(calls,0);
});

test('login limiter receives a client IP only from an explicitly trusted proxy chain',async()=>{
 let observed;
 const handler=customerLoginHandler({...config,trustedProxyHops:1,
  rateLimiter:{allow:async(email,ip)=>(observed={email,ip},true)}});
 const valid=new Request(origin+'/login',{method:'POST',headers:{origin,'content-type':'application/json',
  'x-forwarded-for':'198.51.100.99, 203.0.113.10, 10.0.0.2'},body:JSON.stringify({email:'fixture@example.com',password:'fixture'})});
 assert.equal((await handler(valid)).status,200);
 assert.deepEqual(observed,{email:'fixture@example.com',ip:'203.0.113.10'});
});
test('untrusted forwarded headers are not used as client IPs',async()=>{
 let observed='not-called';
 const handler=customerLoginHandler({...config,rateLimiter:{allow:async(email,ip)=>(observed=ip,true)}});
 const forged=new Request(origin+'/login',{method:'POST',headers:{origin,'content-type':'application/json',
  'x-forwarded-for':'198.51.100.7'},body:JSON.stringify({email:'fixture@example.com',password:'fixture'})});
 assert.equal((await handler(forged)).status,200);
 assert.equal(observed,null);
});
