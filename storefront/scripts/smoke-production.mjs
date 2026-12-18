import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {performance} from 'node:perf_hooks';
import {setTimeout as delay} from 'node:timers/promises';
const base='http://127.0.0.1:3180';
const env={...process.env,NODE_ENV:'production',NEXT_TELEMETRY_DISABLED:'1'};
for(const key of ['DRAFT_CATALOG_URL','RAILWAY_PUBLIC_DOMAIN','RAILWAY_TCP_PROXY_DOMAIN'])delete env[key];
const server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3180'],{env,stdio:'inherit'});
try{
 let ready=false;
 for(let i=0;i<60;i++){if(server.exitCode!==null)throw Error('Production server exited');try{const r=await fetch(base,{signal:AbortSignal.timeout(1000)});await r.text();if(r.ok){ready=true;break;}}catch{}await delay(500);}
 assert.ok(ready,'Production server not ready');
 const metrics=[];
 const request=async(path,opts={})=>{const start=performance.now();const r=await fetch(base+path,{...opts,signal:AbortSignal.timeout(10000),redirect:'manual'});const body=await r.text();metrics.push({path,status:r.status,elapsed_ms:Math.round(performance.now()-start),decoded_bytes:Buffer.byteLength(body)});return {r,body};};
 const page=async(path,expected)=>{const {r,body}=await request(path);assert.equal(r.status,200);assert.match(r.headers.get('x-robots-tag')||'',/noindex/);assert.ok(body.includes(expected),path+' missing expected content');return body;};
 await page('/','Find your finish');
 for(const finish of ['deep-rose','gold','stealth','brushed-silver','silver','black'])await page('/oura-ring-5/'+finish,'DRAFT PRODUCT / NOT FOR SALE');
 await page('/draft','Your draft cart');
 const missing=await request('/oura-ring-5/not-a-finish');assert.equal(missing.r.status,404);
 const robots=await request('/robots.txt');assert.equal(robots.r.status,200);assert.match(robots.body,/Disallow:\s*\//);
 const quote=await request('/api/preview/quote',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({items:[{id:'gold',size:6,qty:2}]})});
 assert.equal(quote.r.status,200);assert.match(quote.r.headers.get('cache-control')||'',/no-store/);const q=JSON.parse(quote.body);assert.equal(q.reference_subtotal_cents,99800);assert.equal(q.checkout_available,false);assert.equal(q.inventory_verified,false);
 const invalid=await request('/api/preview/quote',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({items:[{id:'gold',size:99,qty:1}]})});assert.equal(invalid.r.status,400);
 const health=await request('/api/healthz');assert.equal(health.r.status,503);
 console.log('Production HTTP smoke measurements (local CI, not Core Web Vitals): '+JSON.stringify(metrics));
}finally{server.kill('SIGTERM');}
