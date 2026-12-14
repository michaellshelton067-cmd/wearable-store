import http from 'node:http';
import { adminRuntime,isAuthorized,isAllowedRequest } from './src/admin-runtime.mjs';
import { readFile,mkdir } from 'node:fs/promises';
import { openDraftDb } from './src/draft-db.mjs';
import { openEditorial, workspaceStatus } from './src/workspace.mjs';
import { openPostgresDrafts } from './src/postgres-drafts.mjs';
import { projectDraftCatalog } from './src/catalog-projection.mjs';
import { providerStatus } from './src/provider-status.mjs';
import { merchantReview,operationsMetrics,orderSummary } from './src/operations-report.mjs';
import { merchantReviewCsv,inventoryAlerts,campaignDraft,createDraftSnapshot,verifyDraftSnapshot,recentOrders } from './src/advanced-operations.mjs';
import { draftHandlers,googleReadiness } from './src/business-workflows.mjs';
import { accessRole,permits,createRequestMonitor } from './src/admin-security.mjs';
import { paymentPreview,emailPreview,recoveryPreview,exportBusinessReport,createAuthThrottle } from './src/commerce-services.mjs';
import { stripeSandboxSession,verifyStripeEvent } from './src/sandbox-payments.mjs';
import { emailSandbox,shippingQuote } from './src/sandbox-services.mjs';
import { pricingRule,marketingRule,seoAudit } from './src/commerce-intelligence.mjs';
import { generateContentDraft } from './src/ai-content.mjs';
import { connectAggregateCache } from './src/aggregate-cache.mjs';
import { procurementPlan,reconcileSettlement,profitReport,funnelReport,experimentReport,assistantReview,integrationRegistry,readSupplierFeed } from './src/enterprise-commerce.mjs';
import { enterpriseAssistant } from './src/enterprise-assistant.mjs';
import { contribution } from './src/catalog-intelligence.mjs';
const runtime=adminRuntime();
const port=runtime.port;
await mkdir(new URL('./.local-data/',import.meta.url),{recursive:true,mode:0o700});
const dbPath=process.env.DRAFT_DB||new URL('./.local-data/drafts.sqlite',import.meta.url).pathname;
const usePostgres=process.env.DRAFT_STORAGE==='postgres';
if(process.env.DRAFT_STORAGE&&!['sqlite','postgres'].includes(process.env.DRAFT_STORAGE))throw Error('Invalid DRAFT_STORAGE');
async function connect(){
 for(let attempt=1;attempt<=8;attempt++){
  try{return await openPostgresDrafts(process.env.DATABASE_URL);}catch(e){if(attempt===8)throw Error('PostgreSQL initialization failed; check the private connection and permissions');if(!runtime.privateMode)throw e;await new Promise(r=>setTimeout(r,2000));}
 }
}
const stores=usePostgres?await connect():{db:openDraftDb(dbPath),editorial:openEditorial(dbPath)};
const {db,editorial}=stores;
const cacheRuntime=await connectAggregateCache();
let workerTimer=null,workerBusy=false;
if(stores.intelligence&&process.env.INTERNAL_WORKER_ENABLED==='true'&&process.env.CATALOG_WRITES_PAUSED!=='true'){workerTimer=setInterval(async()=>{if(workerBusy)return;workerBusy=true;try{await stores.intelligence.runNext();}catch{console.error('Internal worker failed');}finally{workerBusy=false;}},5000);workerTimer.unref();}
let enterpriseTimer=null,enterpriseBusy=false;
if(stores.enterprise&&process.env.ENTERPRISE_WORKER_ENABLED==='true'&&process.env.CATALOG_WRITES_PAUSED!=='true'){
 enterpriseTimer=setInterval(async()=>{if(enterpriseBusy)return;enterpriseBusy=true;try{await stores.enterprise.processNext();}catch{console.error('Enterprise worker failed');}finally{enterpriseBusy=false;}},5000);enterpriseTimer.unref();
}
const monitor=createRequestMonitor();
const throttle=createAuthThrottle();
const viewerToken=process.env.ADMIN_VIEWER_TOKEN;
if(viewerToken&&(!/^[a-f0-9]{64}$/.test(viewerToken)||viewerToken===runtime.token))throw Error('Invalid viewer token configuration');
const json=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data));};
async function rawBody(req,max=16384){let size=0,parts=[];for await(const chunk of req){size+=chunk.length;if(size>max)throw Error('Request too large');parts.push(chunk);}return Buffer.concat(parts);}
async function body(req){return JSON.parse((await rawBody(req)).toString());}
const server=http.createServer(async(req,res)=>{res.setHeader('Cache-Control','no-store');res.setHeader('X-Robots-Tag','noindex, nofollow');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
 const host=runtime.hostFor(server.address().port);
 const allowed=isAllowedRequest(req.headers,host)||(runtime.localHostFor&&isAllowedRequest(req.headers,runtime.localHostFor(server.address().port)));
 try{
 const path=new URL(req.url,'http://localhost').pathname;
 const start=performance.now();res.once('finish',()=>monitor.record({method:req.method,path,status:res.statusCode,duration_ms:performance.now()-start}));
 if(req.method==='GET'&&path==='/healthz'&&runtime.privateMode&&(req.headers.host==='healthcheck.railway.app'||allowed)){try{await stores.ping();return json(res,200,{status:'ready'});}catch{return json(res,503,{status:'unavailable'});}}
 if(!allowed)return json(res,403,{error:'Private access only'});
const asset=Object.hasOwn({'/':1,'/admin.js':1,'/admin.css':1,'/account':1,'/account.js':1},path)?{'/':['index.html','text/html; charset=utf-8'],'/admin.js':['admin.js','text/javascript'],'/admin.css':['admin.css','text/css'],'/account':['account.html','text/html; charset=utf-8'],'/account.js':['account.js','text/javascript']}[path]:null;if(req.method==='GET'&&asset){res.writeHead(200,{'Content-Type':asset[1]});return res.end(await readFile(new URL('./admin/'+asset[0],import.meta.url)));}
 if(path==='/api/internal/catalog'&&req.method==='GET'&&process.env.DRAFT_CATALOG_READ_ENABLED==='true'&&(!runtime.localHostFor||req.headers.host===host))return json(res,200,projectDraftCatalog(await db.list()));
 if(req.method==='POST'&&path==='/api/sandbox/stripe-webhook'){
  if(!stores.sandbox||!process.env.STRIPE_TEST_WEBHOOK_SECRET)return json(res,503,{error:'Sandbox disabled'});
  let event;try{event=verifyStripeEvent(await rawBody(req,65536),req.headers['stripe-signature'],process.env.STRIPE_TEST_WEBHOOK_SECRET);}catch{return json(res,400,{error:'Invalid sandbox event'});}
  return json(res,200,await stores.sandbox.ingest(event));
 }
 if(path==='/api/sandbox/account'||path==='/api/sandbox/review'){
  if(!stores.accounts)return json(res,503,{error:'Account sandbox disabled'});
  const token=typeof req.headers.authorization==='string'&&req.headers.authorization.startsWith('Bearer ')?req.headers.authorization.slice(7):'';
  if(req.method==='GET'&&path==='/api/sandbox/account'){const account=await stores.accounts.account(token);return account?json(res,200,account):json(res,401,{error:'Invalid account session'});}
  if(req.method==='POST'&&path==='/api/sandbox/review'){
   if(process.env.CATALOG_WRITES_PAUSED==='true')return json(res,503,{error:'Catalog maintenance: edits paused'});
   if(!await stores.accounts.account(token))return json(res,401,{error:'Invalid account session'});
   return json(res,201,await stores.accounts.review(token,await body(req)));
  }
  return json(res,404,{error:'Not found'});
 }
 const peer=req.socket.remoteAddress||'unknown';
 if(throttle.blocked(peer)){res.setHeader('Retry-After','60');return json(res,429,{error:'Too many authentication failures'});}
 const role=accessRole(req.headers.authorization,runtime.token,viewerToken);
 if(!role){throttle.fail(peer);return json(res,401,{error:'Admin token required'});}
 throttle.clear(peer);
 if(!permits(role,req.method,path))return json(res,403,{error:'Role not permitted'});
 if(req.method==='GET'&&path==='/api/admin/access')return json(res,200,{role,viewer_configured:!!viewerToken});
 if(req.method==='GET'&&path==='/api/admin/business-readiness')return json(res,200,googleReadiness());
 if(req.method==='GET'&&path==='/api/admin/request-monitor')return json(res,200,monitor.report());
 const draftMatch=/^\/api\/admin\/business-draft\/(customer|supplier|purchase|shipping|promotion)$/.exec(path);
 if(req.method==='POST'&&draftMatch)return json(res,200,draftHandlers[draftMatch[1]](await body(req)));
 if(process.env.CATALOG_WRITES_PAUSED==='true'&&req.method==='PATCH')return json(res,503,{error:'Catalog maintenance: edits paused'});
 if(req.method==='POST'&&path==='/api/admin/sandbox-checkout'){
  if(!stores.sandbox||process.env.CATALOG_WRITES_PAUSED==='true')return json(res,503,{error:'Sandbox checkout unavailable'});
  return json(res,200,await stores.sandbox.save(await stripeSandboxSession(await body(req))));
 }
 if(req.method==='POST'&&path==='/api/admin/sandbox-email'){
  if(process.env.EMAIL_SANDBOX_ENABLED!=='true')return json(res,503,{error:'Email sandbox disabled'});
  return json(res,200,await emailSandbox(await body(req)));
 }
 if(req.method==='POST'&&path==='/api/admin/shipping-quote')return json(res,200,shippingQuote(await body(req)));
 if(req.method==='POST'&&path==='/api/admin/account-session'){
  if(!stores.accounts||process.env.CATALOG_WRITES_PAUSED==='true')return json(res,503,{error:'Account sandbox unavailable'});
  const input=await body(req);return json(res,200,await stores.accounts.createSession(input.customer_reference));
 }
 if(req.method==='GET'&&path==='/api/admin/reviews')return stores.accounts?json(res,200,await stores.accounts.listReviews()):json(res,503,{error:'Account sandbox unavailable'});
 const reviewMatch=/^\/api\/admin\/reviews\/(\d{1,18})$/.exec(path);
 if(req.method==='PATCH'&&reviewMatch){if(!stores.accounts)return json(res,503,{error:'Account sandbox unavailable'});const input=await body(req);return json(res,200,await stores.accounts.moderate(reviewMatch[1],input.state));}
 if(req.method==='GET'&&path==='/api/admin/enterprise'){
  const metrics=operationsMetrics(await db.list(),await editorial.list());
  return json(res,200,{enabled:!!stores.enterprise,writes_paused:process.env.CATALOG_WRITES_PAUSED==='true',integrations:integrationRegistry(),assistant:assistantReview(metrics),external_actions:false});
 }
 if(req.method==='POST'&&path==='/api/admin/enterprise-preview/assistant'){
  const metrics=operationsMetrics(await db.list(),await editorial.list());return json(res,200,await enterpriseAssistant(metrics));
 }
 const enterprisePreview=/^\/api\/admin\/enterprise-preview\/(procurement|settlement|profit|funnel|experiment)$/.exec(path);
 if(req.method==='POST'&&enterprisePreview){const handlers={procurement:procurementPlan,settlement:reconcileSettlement,profit:profitReport,funnel:funnelReport,experiment:experimentReport};return json(res,200,handlers[enterprisePreview[1]](await body(req)));}
 if(req.method==='POST'&&path==='/api/admin/enterprise-preview/supplier-feed'){
  if(process.env.SUPPLIER_FEED_ENABLED!=='true')return json(res,503,{error:'Supplier feed disabled'});
  return json(res,200,await readSupplierFeed());
 }
 if(path.startsWith('/api/admin/enterprise/')){
  if(!stores.enterprise)return json(res,503,{error:'Enterprise records not enabled'});
  if(req.method!=='GET'&&process.env.CATALOG_WRITES_PAUSED==='true')return json(res,503,{error:'Catalog maintenance: edits paused'});
  if(req.method==='GET'&&path==='/api/admin/enterprise/overview')return json(res,200,await stores.enterprise.overview());
  if(req.method==='POST'&&path==='/api/admin/enterprise/events')return json(res,201,await stores.enterprise.enqueue(await body(req)));
  if(req.method==='POST'&&path==='/api/admin/enterprise/process-next')return json(res,200,{event:await stores.enterprise.processNext()});
  if(req.method==='POST'&&path==='/api/admin/enterprise/support')return json(res,201,await stores.enterprise.openCase(await body(req)));
  const supportMatch=/^\/api\/admin\/enterprise\/support\/([A-Za-z0-9_-]{1,64})$/.exec(path);
  if(req.method==='GET'&&supportMatch){const c=await stores.enterprise.getCase(supportMatch[1]);return c?json(res,200,c):json(res,404,{error:'Case not found'});}
  if(req.method==='PATCH'&&supportMatch)return json(res,200,await stores.enterprise.updateCase(supportMatch[1],await body(req)));
  if(req.method==='POST'&&path==='/api/admin/enterprise/assign')return json(res,200,await stores.enterprise.assign(await body(req)));
 }
 if(req.method==='GET'&&path==='/api/admin/intelligence'){
  const [metrics,seo]=await Promise.all([cacheRuntime.cache.get('catalog-metrics',async()=>operationsMetrics(await db.list(),await editorial.list())),cacheRuntime.cache.get('seo-audit',async()=>seoAudit(await editorial.list()))]);
  return json(res,200,{metrics,seo,enabled:!!stores.intelligence,writes_paused:process.env.CATALOG_WRITES_PAUSED==='true',external_actions:false});
 }
 if(req.method==='POST'&&path==='/api/admin/pricing-rule')return json(res,200,pricingRule(await body(req)));
 if(req.method==='POST'&&path==='/api/admin/marketing-rule')return json(res,200,marketingRule(await body(req)));
 if(req.method==='POST'&&path==='/api/admin/content-draft'){const input=await body(req);return json(res,200,await generateContentDraft(input.product_id));}
 if(path.startsWith('/api/admin/intelligence/')){
  if(!stores.intelligence)return json(res,503,{error:'Intelligence records not enabled'});
  if(req.method!=='GET'&&process.env.CATALOG_WRITES_PAUSED==='true')return json(res,503,{error:'Catalog maintenance: edits paused'});
  if(req.method==='GET'&&path==='/api/admin/intelligence/inventory')return json(res,200,await stores.intelligence.inventory());
  if(req.method==='GET'&&path==='/api/admin/intelligence/segments')return json(res,200,await stores.intelligence.segments());
  if(req.method==='GET'&&path==='/api/admin/intelligence/jobs')return json(res,200,await stores.intelligence.jobs());
  if(req.method==='POST'&&path==='/api/admin/intelligence/observation')return json(res,201,await stores.intelligence.observe(await body(req)));
  if(req.method==='POST'&&path==='/api/admin/intelligence/jobs'){const input=await body(req);return json(res,201,await stores.intelligence.enqueue(input.kind,input.key));}
  if(req.method==='POST'&&path==='/api/admin/intelligence/run-next')return json(res,200,{job:await stores.intelligence.runNext()});
 }
 if(req.method==='POST'&&path==='/api/admin/payment-preview')return json(res,200,paymentPreview(await body(req)));
 if(req.method==='POST'&&path==='/api/admin/email-preview')return json(res,200,emailPreview(await body(req)));
 if(req.method==='POST'&&path==='/api/admin/recovery-preview')return json(res,200,recoveryPreview(await body(req)));
 if(req.method==='GET'&&path==='/api/admin/records-status')return json(res,200,{enabled:!!stores.business,writes_paused:process.env.CATALOG_WRITES_PAUSED==='true'});
 const recordMatch=/^\/api\/admin\/records\/(customer|supplier|purchase)$/.exec(path);
 const transitionMatch=/^\/api\/admin\/records\/purchase\/([A-Za-z0-9_-]{1,64})$/.exec(path);
 if(recordMatch||transitionMatch||path==='/api/admin/business-report.csv'){
  if(!stores.business)return json(res,503,{error:'Persistent business records not enabled'});
  if(process.env.CATALOG_WRITES_PAUSED==='true'&&req.method!=='GET')return json(res,503,{error:'Catalog maintenance: edits paused'});
  if(recordMatch&&req.method==='GET')return json(res,200,await stores.business.list(recordMatch[1],new URL(req.url,'http://localhost').searchParams.get('after')||''));
  if(recordMatch&&req.method==='POST')return json(res,201,await stores.business.create(recordMatch[1],await body(req)));
  if(transitionMatch&&req.method==='PATCH')return json(res,200,await stores.business.transition(transitionMatch[1],await body(req)));
  if(path==='/api/admin/business-report.csv'&&req.method==='GET'){const csv=exportBusinessReport(await stores.business.report());res.writeHead(200,{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="business-report.csv"'});return res.end(csv);}
 }
 if(req.method==='GET'&&path==='/api/admin/workspace'){const workspace=workspaceStatus(await db.list(),await editorial.list());const providers=await providerStatus();workspace.integrations=workspace.integrations.map(i=>providers.find(p=>p.name===i.name)??(i.name==='PostgreSQL'&&usePostgres?{name:i.name,status:'connected_read_only'}:i));return json(res,200,{...workspace,storage_backend:usePostgres?'postgresql':'sqlite'});}
 if(req.method==='GET'&&path==='/api/admin/operations'){const [rows,pages,orders]=await Promise.all([db.list(),editorial.list(),orderSummary()]);return json(res,200,{merchant:merchantReview(rows),analytics:operationsMetrics(rows,pages),orders});}
 if(req.method==='GET'&&path==='/api/admin/merchant-review.csv'){res.writeHead(200,{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="merchant-review.csv"'});return res.end(merchantReviewCsv(await db.list()));}
 if(req.method==='GET'&&path==='/api/admin/inventory')return json(res,200,inventoryAlerts(await db.list()));
 if(req.method==='GET'&&path==='/api/admin/orders')return json(res,200,await recentOrders());
 if(req.method==='POST'&&path==='/api/admin/campaign-preview')return json(res,200,campaignDraft(await body(req)));
 if(req.method==='GET'&&path==='/api/admin/snapshot'){const [rows,pages]=await Promise.all([db.list(),editorial.list()]);const snapshot=createDraftSnapshot(rows,pages);verifyDraftSnapshot(snapshot);return json(res,200,snapshot);}
 if(req.method==='GET'&&path==='/api/admin/editorial')return json(res,200,await editorial.list());
 const pageMatch=/^\/api\/admin\/editorial\/([a-z-]+)$/.exec(path);if(req.method==='PATCH'&&pageMatch)return json(res,200,await editorial.update(pageMatch[1],await body(req)));
 if(req.method==='GET'&&path==='/api/admin/catalog')return json(res,200,await db.overview());
 if(req.method==='GET'&&path==='/api/admin/audit')return json(res,200,await db.audit());
 if(req.method==='POST'&&path==='/api/admin/contribution')return json(res,200,contribution(await body(req)));
 const match=/^\/api\/admin\/variants\/([A-Z0-9-]+)$/.exec(path);if(req.method==='PATCH'&&match)return json(res,200,await db.update(match[1],await body(req)));
 return json(res,404,{error:'Not found'});
 }catch(e){const known=/^(Expected revision|Unknown or immutable field|No changes|Invalid |Source note|Unknown SKU|Unknown page|Revision conflict|Record the source|GTIN already assigned|Request too large|Provide nonnegative)/.test(e.message);if(runtime.privateMode&&!known){console.error('Private admin request failed');return json(res,500,{error:'Request failed'});}return json(res,e.message.startsWith('Revision conflict')?409:400,{error:e.message});}});
server.maxHeadersCount=64;server.keepAliveTimeout=5000;server.requestTimeout=20000;server.headersTimeout=10000;
server.listen(port,runtime.bind,()=>{if(runtime.privateMode)console.log('Private admin ready on port '+server.address().port);else console.log('Private admin: http://127.0.0.1:'+server.address().port+'\nSession token: '+runtime.token);});
for(const signal of ['SIGTERM','SIGINT'])process.once(signal,()=>{server.close(async()=>{try{if(workerTimer)clearInterval(workerTimer);if(enterpriseTimer)clearInterval(enterpriseTimer);await cacheRuntime.close();if(stores.close)await stores.close();else{editorial.close();db.close();}}finally{process.exit(0);}});setTimeout(()=>process.exit(1),8000).unref();});
