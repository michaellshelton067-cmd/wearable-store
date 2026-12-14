import test from 'node:test';
import assert from 'node:assert/strict';
import {customerLoginHandler} from '../src/customer-auth-http.mjs';
const origin='https://fixture.example',config={enabled:true,allowedOrigin:origin,identityProvider:{verifyCredentials:async()=>({verified:true,customerId:'fixture'})},sessions:{saveSession:async()=>{}},rateLimiter:{allow:async()=>true}};
const request=(o=origin)=>new Request(origin+'/login',{method:'POST',headers:{origin:o,'content-type':'application/json'},body:JSON.stringify({email:'fixture@example.com',password:'fixture'})});
test('disabled and cross-origin login rejected',async()=>{assert.equal((await customerLoginHandler({...config,enabled:false})(request())).status,503);assert.equal((await customerLoginHandler(config)(request('https://other.example'))).status,403);});
test('rate limit prevents login',async()=>assert.equal((await customerLoginHandler({...config,rateLimiter:{allow:async()=>false}})(request())).status,429));
test('verified login issues secure cookie',async()=>{const response=await customerLoginHandler(config)(request());assert.equal(response.status,200);assert.ok(response.headers.get('set-cookie').includes('HttpOnly'));});
