import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {customerLoginLimiter} from '../src/customer-login-limiter.mjs';
import {isAllowedRequest} from '../src/admin-runtime.mjs';
import {isPrivatePayloadOrigin} from '../src/product-assets.mjs';

test('admin origin guard accepts the same host over HTTP or HTTPS only',()=>{
 const host='admin.example.test:4174';
 assert.equal(isAllowedRequest({host,origin:'https://'+host},host),true);
 assert.equal(isAllowedRequest({host,origin:'http://'+host},host),true);
 assert.equal(isAllowedRequest({host,origin:'https://attacker.example'},host),false);
 assert.equal(isAllowedRequest({host:'attacker.example',origin:'https://'+host},host),false);
});

test('Payload requests are restricted to the private Railway service or disposable loopback',()=>{
 assert.equal(isPrivatePayloadOrigin(new URL('http://payload.railway.internal:3000'),{}),true);
 assert.equal(isPrivatePayloadOrigin(new URL('https://payload.railway.internal:3000'),{}),false);
 assert.equal(isPrivatePayloadOrigin(new URL('http://payload.example.com:3000'),{}),false);
 assert.equal(isPrivatePayloadOrigin(new URL('http://127.0.0.1:3096'),{STACK_CI_TEST:'true'}),true);
 assert.equal(isPrivatePayloadOrigin(new URL('http://127.0.0.1:3096'),{}),false);
});

test('customer login limiter uses separate email and IP windows',async()=>{
 const counts=new Map();
 const pool={query:async(_sql,[key])=>{const attempts=(counts.get(key)||0)+1;counts.set(key,attempts);return {rows:[{attempts}]};}};
 const limiter=customerLoginLimiter(pool);
 for(let i=0;i<5;i++)assert.equal(await limiter.allow('person@example.test','203.0.113.8'),true);
 assert.equal(await limiter.allow('person@example.test','203.0.113.8'),false);
 assert.equal(await limiter.allow('other@example.test','203.0.113.8'),true);
 assert.equal(counts.size,3);
});

test('customer payment polling cannot persist provider state; PayPal capture remains webhook-authoritative',async()=>{
 const source=await readFile(new URL('../storefront/app/api/checkout/payment/route.js',import.meta.url),'utf8');
 assert.doesNotMatch(source,/reconcile\s*\(/);
 assert.match(source,/\['start','capture','status'\]/);
 assert.match(source,/gateway\.inspect\(row,action==='capture'\)/);
 assert.match(source,/state:row\.state,provider_state:remote\.state/);
});

test('Payload actor and approval permission are bound to a signed short-lived assertion',async()=>{
 const source=await readFile(new URL('../providers/payload/app/(payload)/api/product-assets/route.ts',import.meta.url),'utf8');
 assert.match(source,/createHmac\('sha256',secret\)/);
 assert.match(source,/staffIdentity\.expires/);
 assert.match(source,/staffIdentity\.action!==action/);
 assert.match(source,/staffIdentity\.permissions\?\.includes\('media:approve'\)/);
 assert.match(source,/source\.actor!==actor/);
 assert.doesNotMatch(source,/const \{actor,product,action/);
 const caller=await readFile(new URL('../src/product-assets.mjs',import.meta.url),'utf8');
 assert.match(caller,/createHmac\('sha256',secret\)/);
 assert.match(caller,/X-Product-Identity/);
 assert.match(caller,/actor\.can\('approval'\)/);
});

test('RLS migration forces a service policy across the private application schema',async()=>{
 const sql=await readFile(new URL('../db/002-security-rls.sql',import.meta.url),'utf8');
 assert.match(sql,/ENABLE ROW LEVEL SECURITY/);
 assert.match(sql,/FORCE ROW LEVEL SECURITY/);
 assert.match(sql,/current_setting\(''app.actor_role'',true\) = ''service''/);
 assert.match(sql,/pg_tables WHERE schemaname='wearable_draft'/);
 const source=await readFile(new URL('../src/postgres-drafts.mjs',import.meta.url),'utf8');
 assert.doesNotMatch(source,/002-security-rls\.sql/);
 assert.match(source,/relforcerowsecurity/);
 assert.match(source,/service_policy/);
 assert.match(source,/options:'-c app\.actor_role=service'/);
 assert.match(source,/rolsuper\|\|role\.rolbypassrls/);
});

test('admin shell and static application assets require a signed HttpOnly session gate',async()=>{
 const source=await readFile(new URL('../admin-server.mjs',import.meta.url),'utf8');
 assert.match(source,/createHmac\('sha256',sessionSecret\(decoded\.role\)\)/);
 assert.match(source,/timingSafeEqual\(expected,supplied\)/);
 assert.doesNotMatch(source,/adminSessions/);
 assert.match(source,/HttpOnly; SameSite=Strict/);
 assert.match(source,/if\(req\.method==='GET'&&\(screen\|\|asset\)&&!session/);
 assert.match(source,/api\/admin\/session/);
 const login=await readFile(new URL('../admin/login.html',import.meta.url),'utf8');
 assert.doesNotMatch(login,/admin-screens/);
});
