import {adminRoute} from './admin/routes.mjs';
import {privateProductRequest} from './src/product-publication.mjs';
import {productActor,ProductError} from './src/product-workspace.mjs';
import {checkPaymentIP} from './src/payment-staff.mjs';
import {CustomerError} from './src/admin-customers.mjs';
import http from 'node:http';
import {createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
import {spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import {reconcileInventory} from './src/provider-status.mjs';
import { adminRuntime,adminRole,canAccess,isAllowedRequest } from './src/admin-runtime.mjs';
import { readFile,mkdir } from 'node:fs/promises';
import { openDraftDb } from './src/draft-db.mjs';
import { openEditorial, workspaceStatus } from './src/workspace.mjs';
import { openPostgresDrafts } from './src/postgres-drafts.mjs';
import { projectDraftCatalog } from './src/catalog-projection.mjs';
import { providerStatus, readPayloadEditorial } from './src/provider-status.mjs';
import { contribution } from './src/catalog-intelligence.mjs';
import { planEditorialSync } from './src/editorial-sync-plan.mjs';
import { orderMonitor } from './src/order-monitor.mjs';
import { projectEditorial } from './src/editorial-projection.mjs';
import { seoReadiness, structuredDataPreview } from './src/seo-readiness.mjs';
const runtime=adminRuntime();
// Ask the OS for an unused loopback port so an older checkout cannot
// answer the browser opened for this process. Hosted startup is unchanged.
const openLocal=process.argv.includes('--open');
if(openLocal&&runtime.privateMode)throw Error('admin:open is for local use only');
const port=openLocal?0:runtime.port;
await mkdir(new URL('./.local-data/',import.meta.url),{recursive:true,mode:0o700});
const dbPath=process.env.DRAFT_DB||fileURLToPath(new URL('./.local-data/drafts.sqlite',import.meta.url));
const usePostgres=process.env.DRAFT_STORAGE==='postgres';
if(process.env.DRAFT_STORAGE&&!['sqlite','postgres'].includes(process.env.DRAFT_STORAGE))throw Error('Invalid DRAFT_STORAGE');
async function connect(){
 for(let attempt=1;attempt<=8;attempt++){
  try{return await openPostgresDrafts(process.env.DATABASE_URL);}catch(e){if(attempt===8)throw Error('PostgreSQL initialization failed; check the private connection and permissions');if(!runtime.privateMode)throw e;await new Promise(r=>setTimeout(r,2000));}
 }
}
const stores=usePostgres?await connect():{db:openDraftDb(dbPath),editorial:openEditorial(dbPath)};
const {db,editorial}=stores;
if(stores.products&&process.env.PRODUCT_PRIVATE_WORKER==='true'){
 let busy=false;
 setInterval(async()=>{
  if(busy)return;
  busy=true;
  try{await stores.products.releases.tick();}catch{console.error('Private product reconciliation unavailable');}
  finally{busy=false;}
 },30000).unref();
}
const json=(res,status,data)=>{res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(data));};
function sessionSecret(role){
 const secret=role==='reader'?runtime.readerToken:runtime.token;
 if(!secret)throw Error('Admin session signing key unavailable');
 return secret;
}
function sessionRole(req){
 const cookie=String(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith('admin_session='));
 const value=cookie?.slice('admin_session='.length);
 if(!value)return null;
 const [payload,signature,...extra]=value.split('.');
 if(!payload||!signature||extra.length||!/^[A-Za-z0-9_-]{43}$/.test(signature))return null;
 try{
  const decoded=JSON.parse(Buffer.from(payload,'base64url').toString('utf8'));
  if(!decoded||!['editor','reader'].includes(decoded.role)||!Number.isSafeInteger(decoded.expires)||
    decoded.expires<=Date.now()||decoded.expires>Date.now()+8*60*60*1000)return null;
  const expected=createHmac('sha256',sessionSecret(decoded.role)).update(payload).digest();
  const supplied=Buffer.from(signature,'base64url');
  if(expected.length!==supplied.length||!timingSafeEqual(expected,supplied))return null;
  return decoded.role;
 }catch{return null;}
}
function createSession(res,req,role){
 const expires=Date.now()+8*60*60*1000;
 const payload=Buffer.from(JSON.stringify({role,expires})).toString('base64url');
 const signature=createHmac('sha256',sessionSecret(role)).update(payload).digest('base64url');
 const secure=runtime.privateMode||req.headers['x-forwarded-proto']==='https'?'; Secure':'';
 res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store',
  'Set-Cookie':'admin_session='+payload+'.'+signature+'; Path=/; HttpOnly; SameSite=Strict; Max-Age=28800'+secure});
 res.end(JSON.stringify({authenticated:true,role}));
}
async function body(req,limit=16384){let size=0,parts=[];for await(const chunk of req){size+=chunk.length;if(size>limit)throw Error('Request too large');parts.push(chunk);}return JSON.parse(Buffer.concat(parts).toString());}
const server=http.createServer(async(req,res)=>{res.setHeader('Cache-Control','no-store');res.setHeader('X-Robots-Tag','noindex, nofollow');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
 const host=runtime.hostFor(server.address().port);
 try{
 const path=new URL(req.url,'http://localhost').pathname;
 if(req.method==='GET'&&path==='/healthz'&&runtime.privateMode&&(req.headers.host==='healthcheck.railway.app'||isAllowedRequest(req.headers,host))){try{await stores.ping();return json(res,200,{status:'ready'});}catch{return json(res,503,{status:'unavailable'});}}
 if(!isAllowedRequest(req.headers,host))return json(res,403,{error:'Private access only'});
const session=sessionRole(req);
 if(req.method==='GET'&&['/','/admin','/admin/login'].includes(path)){
  if(session){res.writeHead(302,{Location:'/admin/products','Cache-Control':'no-store'});return res.end();}
  res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});return res.end(await readFile(new URL('./admin/login.html',import.meta.url)));
 }
 if(path==='/api/admin/session'&&req.method==='POST'){
  const authenticated=adminRole(req.headers.authorization,runtime);
  if(!authenticated||!isAllowedRequest(req.headers,host))return json(res,401,{error:'Authentication required'});
  return createSession(res,req,authenticated);
 }
 const screen=adminRoute(path);
 const asset=path==='/login.js'?['login.js','text/javascript']:path==='/login.css'?['login.css','text/css']:
 path==='/routes.mjs'?['routes.mjs','text/javascript']:path==='/product-presets.js'?['product-presets.js','text/javascript']:path==='/seo-dashboard.js'?['seo-dashboard.js','text/javascript']:path==='/product-metadata.mjs'?['product-metadata.mjs','text/javascript']:path==='/price-rules.mjs'?['price-rules.mjs','text/javascript']:path==='/variant-rules.mjs'?['variant-rules.mjs','text/javascript']:path==='/product-editor.js'?['product-editor.js','text/javascript']:path==='/product-rules.mjs'?['product-rules.mjs','text/javascript']:path==='/products.js'?['products.js','text/javascript']:path==='/payment-operations.js'?['payment-operations.js','text/javascript']:screen?['index.html','text/html; charset=utf-8']:path==='/customers.js'?['customers.js','text/javascript']:Object.hasOwn({'/admin.js':1,'/admin.css':1},path)?{'/admin.js':['admin.js','text/javascript'],'/admin.css':['admin.css','text/css']}[path]:null;
 if(req.method==='GET'&&(screen||asset)&&!session&&path!=='/login.js'&&path!=='/login.css'){
  res.writeHead(302,{Location:'/admin/login','Cache-Control':'no-store'});return res.end();
 }
 if(req.method==='GET'&&asset){res.writeHead(200,{'Content-Type':asset[1],'Cache-Control':'no-store'});return res.end(await readFile(new URL('./admin/'+asset[0],import.meta.url)));}
 if(path==='/api/internal/catalog'&&req.method==='GET'&&process.env.DRAFT_CATALOG_READ_ENABLED==='true'){if(!session)return json(res,401,{error:'Authentication required'});return json(res,200,projectDraftCatalog(await db.list()));}
 if(path==='/api/internal/editorial'&&req.method==='GET'&&process.env.DRAFT_CATALOG_READ_ENABLED==='true'){if(!session)return json(res,401,{error:'Authentication required'});
  const [pages,media,cms]=await Promise.all([
   editorial.list(),editorial.media.latest(),readPayloadEditorial({timeout:1500}).catch(()=>[])
  ]);
  return json(res,200,projectEditorial(pages,media,cms));
 }
 if(path==='/api/internal/product-preview'&&req.method==='GET'){
  if(!stores.published||!privateProductRequest(req.headers))return json(res,401,{error:'Private access required'});
  try{
   const result=await stores.published(new URL(req.url,'http://localhost').searchParams.get('path')||'');
   return json(res,result?200:404,result||{error:'Unavailable'});
  }catch{return json(res,503,{error:'Private preview unavailable'});}
 }
 const role=adminRole(req.headers.authorization,runtime)||session;
 if(!role)return json(res,401,{error:'Admin token required'});
 if(!canAccess(role,req.method,path))return json(res,403,{error:'Read-only session'});
 if(path.startsWith('/api/admin/payments')){
  try{checkPaymentIP(process.env,req.socket.remoteAddress);}
  catch{return json(res,403,{error:'Payment access denied'});}
 }
 const product=/^\/api\/admin\/products\/([A-Za-z0-9_-]{1,96})(\/cover|\/assets|\/release|\/adjust|\/reports)?$/.exec(path);
 if(product||path==='/api/admin/products'){
  if(!stores.products)return json(res,503,{error:'PostgreSQL required'});
  try{
   const actor=productActor(req.headers['x-product-staff'],role);
   if(product?.[1]==='category'&&req.method==='POST')return json(res,200,await stores.products.category(actor,await body(req)));
   if(product?.[1]==='presets'&&['GET','POST'].includes(req.method))return json(res,200,await stores.products.presets(actor,req.method==='POST'?await body(req):null));
   if(product?.[1]==='seo'&&req.method==='GET')return json(res,200,await stores.products.seo(actor));
   if(product?.[1]==='batch'&&req.method==='POST')return json(res,200,await stores.products.batch(actor,await body(req,2100000)));
   if(product?.[2]==='/cover'&&req.method==='GET')return json(res,200,await stores.products.cover(product[1],actor));
   if(product?.[2]==='/adjust'&&req.method==='POST')return json(res,200,await stores.products.adjust(product[1],actor,await body(req)));
   if(product?.[2]==='/reports'&&req.method==='GET')return json(res,200,await stores.products.reports(product[1],actor));
   if(product?.[2]==='/release'&&req.method==='POST')return json(res,200,await stores.products.releases.transition(product[1],actor,await body(req)));
   if(product?.[2]){
    if(req.method!=='POST'||!actor.can('media'))return json(res,403,{error:'Media access required'});
    return json(res,200,await stores.products.assets(product[1],actor,await body(req,2900000)));
   }
   if(!product&&req.method==='POST')return json(res,200,await stores.products.create(actor,await body(req)));
   if(!product&&req.method==='GET')return json(res,200,await stores.products.list(actor,new URL(req.url,'http://localhost').searchParams));
   if(!product)return json(res,405,{error:'Unsupported method'});
   if(req.method==='GET')return json(res,200,await stores.products.read(product[1],actor));
   if(req.method==='PATCH')return json(res,200,await stores.products.save(product[1],actor,await body(req)));
   return json(res,405,{error:'Unsupported method'});
  }catch(e){
   if(e instanceof ProductError)return json(res,e.status,{error:e.message});
   return json(res,400,{error:'Product request failed'});
  }
 }
 if(process.env.PRODUCT_STAFF && req.method!=='GET' && /^\/api\/admin\/(variants|editorial|media)\//.test(path)){
  const actor=(()=>{try{return productActor(req.headers['x-product-staff'],role);}catch{return null;}})();
  if(!actor?.can('administrator')||actor.scope)return json(res,403,{error:'Product administrator required'});
 }
 const guard=(grant,target,fn)=>stores.guard(req.headers,req.socket.remoteAddress,grant,target,fn);
 if(path==='/api/admin/payments/operations'&&req.method==='POST'){
  if(!stores.operations||role!=='editor')return json(res,403,{error:'Payment access required'});
  try{return json(res,200,await stores.operations(await body(req),req.headers,req.socket.remoteAddress));}
  catch{return json(res,403,{error:'Check staff access, the current revision and provider status before retrying.'});}
 }
 const refundRoute=path.match(/^\/api\/admin\/payments\/refunds\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/);
 if(refundRoute){
  if(role!=='editor')return json(res,403,{error:'Refund permissions required'});
  if(!stores.refunds)return json(res,503,{error:'PostgreSQL required'});
  try{
   if(req.method==='GET')return json(res,200,await stores.refunds.overview(refundRoute[1]));
   if(req.method==='POST')return json(res,200,await guard('refund',refundRoute[1],async actor=>stores.refunds.change(refundRoute[1],await body(req),actor)));
  }catch{return json(res,409,{error:'Refund not confirmed. Review the current request and permissions before retrying.'});}
 }
 if(path.startsWith('/api/admin/payments/transactions/')){
  const tx=stores.transactions,editor=role==='editor';
  if(!tx)return json(res,503,{error:'PostgreSQL required'});
  const match=path.match(/^\/api\/admin\/payments\/transactions\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})(\/verify|\/replay)?$/);
  try{
   if(req.method==='POST'&&path.endsWith('/transactions/search'))return json(res,200,await tx.list(await body(req),editor));
   if(req.method==='POST'&&path.endsWith('/transactions/export')){
    if(!editor||process.env.PAYMENT_EXPORT_ENABLED!=='true')return json(res,403,{error:'Export disabled'});
    const csv=await guard('export',null,async()=>tx.exportPage(await body(req)));
    res.writeHead(200,{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="sandbox-payments.csv"'});
    return res.end(csv);
   }
   if(match&&req.method==='GET'&&!match[2]){
    const detail=await tx.detail(match[1],editor);
    return detail?json(res,200,detail):json(res,404,{error:'Payment not found'});
   }
   if(editor&&match?.[2]==='/replay'&&req.method==='POST')return json(res,200,await guard('replay',match[1],async()=>tx.replay(match[1],(await body(req)).sequence)));
   if(editor&&match?.[2]==='/verify'&&req.method==='POST')return json(res,200,await guard('verify',match[1],()=>tx.verify(match[1])));
   return json(res,404,{error:'Unknown transaction route'});
  }catch(error){
   if(error.message==='Invalid transaction filters')return json(res,422,{error:'Invalid filters'});
   return json(res,503,{error:'Transaction operation unavailable. Refresh before retrying.'});
  }
 }
 if(req.method==='GET'&&path==='/api/admin/payments/transactions'){
  try{return json(res,200,stores.providerReport?await stores.providerReport():null);}
  catch{return json(res,503,{error:'Provider transaction history unavailable'});}
 }
 if(req.method==='GET'&&path==='/api/admin/payments/ledger'){
  try{return json(res,200,stores.sandboxReport?await stores.sandboxReport():null);}
  catch{return json(res,503,{error:'Sandbox ledger unavailable'});}
 }
 if(path.startsWith('/api/admin/customers')){
  if(!stores.customers||process.env.ADMIN_CUSTOMERS_ENABLED!=='true')return json(res,503,{error:'Customer management unavailable'});
  try{
   const root='/api/admin/customers';
   const match=path.match(/^\/api\/admin\/customers\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})$/);
   if(match&&req.method==='GET')return json(res,200,await stores.customers.get(match[1]));
   const search=path===root+'/search'&&req.method==='POST';
   const create=path===root&&req.method==='POST';
   if(search||create||(match&&req.method==='PATCH')){
    if(!search&&process.env.CATALOG_WRITES_PAUSED==='true')return json(res,503,{error:'Maintenance: customer edits paused'});
    let input;
    try{input=await body(req);}catch{return json(res,400,{error:'Invalid customer request'});}
    if(!input||typeof input!=='object'||Array.isArray(input))return json(res,422,{error:'Invalid customer form'});
    if(search)return json(res,200,await stores.customers.list(input));
    return json(res,create?201:200,await stores.customers.save(match?.[1],input));
   }
   return json(res,404,{error:'Unknown customer route'});
  }catch(e){
   if(e instanceof CustomerError)return json(res,e.status,{error:e.message});
   return json(res,503,{error:'Customer storage unavailable'});
  }
 }
 if(path==='/api/admin/payments/manual'){
  if(!stores.manual||process.env.PAYMENT_SETTINGS_SOURCE!=='admin')return json(res,503,{error:'Managed payments required'});
  try{
   if(req.method==='GET')return json(res,200,await stores.manual.overview());
   if(req.method==='POST')return json(res,200,await guard('configure','manual.save',async()=>stores.manual.save(await body(req))));
  }catch(error){return error.message==='Revision conflict'?json(res,409,{error:'Refresh to see updated methods.'}):json(res,422,{error:'Check titles, instructions and manual settings.'});}
 }
 if(path==='/api/admin/payments/settings'&&req.method==='POST'){
  if(!stores.payments)return json(res,503,{error:'PostgreSQL required'});
  try{return json(res,200,await guard('configure','payments.settings',async()=>stores.payments.settings(await body(req))));}
  catch(error){return error.message==='Revision conflict'?json(res,409,{error:'Configuration or credentials changed. Refresh and review before saving.'}):json(res,422,{error:'Check gateway readiness, sandbox keys and display settings.'});}
 }
 if(path==='/api/admin/payments'){
  if(req.method==='GET')return json(res,200,stores.payments?await stores.payments.status():{enabled:false,providers:[],history:[]});
  if(req.method==='POST'){
   if(!stores.payments)return json(res,503,{error:'PostgreSQL required'});
   try{return json(res,200,await guard('configure','payments.change',async()=>stores.payments.change(await body(req))));}
   catch(e){if(e.message==='Unresolved gateway payments')return json(res,409,{error:'Disable new checkout instead. Existing payments still need this connection.'});return e.message==='Revision conflict'?json(res,409,{error:'Refresh before retrying'}):json(res,400,{error:'Sandbox change failed. Check credentials, account identity and vault configuration.'});}
  }
 }
 if(req.method==='GET'&&path==='/api/admin/features')return json(res,200,{customers:role==='editor'&&!!stores.customers&&process.env.ADMIN_CUSTOMERS_ENABLED==='true'});
 if(req.method==='GET'&&path==='/api/admin/session')return json(res,200,{role});
 if(process.env.CATALOG_WRITES_PAUSED==='true'&&req.method==='PATCH')return json(res,503,{error:'Catalog maintenance: edits paused'});
 if(req.method==='GET'&&path==='/api/admin/workspace'){const workspace=workspaceStatus(await db.list(),await editorial.list());const providers=await providerStatus();workspace.integrations=workspace.integrations.map(i=>providers.find(p=>p.name===i.name)??(i.name==='PostgreSQL'&&usePostgres?{name:i.name,status:'connected_read_only'}:i));return json(res,200,{...workspace,storage_backend:usePostgres?'postgresql':'sqlite'});}
 if(req.method==='GET'&&path==='/api/admin/editorial/sync-preview'){try{return json(res,200,planEditorialSync(await editorial.list(),await readPayloadEditorial()));}catch{return json(res,503,{error:'Private CMS snapshot unavailable'});}}
 if(req.method==='POST'&&path==='/api/admin/editorial/sync-preview'){const input=await body(req);return json(res,200,planEditorialSync(await editorial.list(),input.cms_snapshot));}
 if(req.method==='GET'&&path==='/api/admin/editorial')return json(res,200,await editorial.list());
 const mediaMatch=/^\/api\/admin\/media\/([a-z-]+)$/.exec(path);
 if(mediaMatch&&req.method==='GET')return json(res,200,await editorial.media.history(mediaMatch[1]));
 if(mediaMatch&&req.method==='PATCH')return json(res,200,await editorial.media.update(mediaMatch[1],await body(req)));
 const pageMatch=/^\/api\/admin\/editorial\/([a-z-]+)$/.exec(path);if(req.method==='PATCH'&&pageMatch)return json(res,200,await editorial.update(pageMatch[1],await body(req)));
 if(req.method==='GET'&&path==='/api/admin/seo/readiness')return json(res,200,seoReadiness(await db.list(),await editorial.list()));
 if(req.method==='GET'&&path==='/api/admin/seo/structured-data')return json(res,200,{mode:'preview-only',publish_enabled:false,data:structuredDataPreview()});
 if(req.method==='GET'&&path==='/api/admin/orders')return json(res,200,await orderMonitor());
 if(req.method==='GET'&&path==='/api/admin/catalog'){
  const catalog=await db.overview();
  if(role==='reader'||process.env.PRODUCT_STAFF){
   delete catalog.cost_entered;
   for(const row of catalog.rows)delete row.supplier_cost_cents;
  }
  return json(res,200,catalog);
 }
 if(req.method==='GET'&&path==='/api/admin/inventory'){
  try{return json(res,200,await reconcileInventory(await db.list()));}
  catch{return json(res,503,{error:'Inventory snapshot unavailable'});}
 }
 if(req.method==='GET'&&path==='/api/admin/audit'){
  const [variants,content]=await Promise.all([db.audit(),editorial.audit()]);
  const events=[...variants.map(row=>({...row,kind:'variant'})),...content];
  return json(res,200,events.sort((a,b)=>b.created_at.localeCompare(a.created_at)||b.new_revision-a.new_revision).slice(0,100));
 }
 if(req.method==='POST'&&path==='/api/admin/contribution')return json(res,200,contribution(await body(req)));
 const match=/^\/api\/admin\/variants\/([A-Z0-9-]+)$/.exec(path);if(req.method==='PATCH'&&match)return json(res,200,await db.update(match[1],await body(req)));
 return json(res,404,{error:'Not found'});
 }catch(e){const known=/^(Expected revision|Unknown or immutable field|No changes|Invalid |Source note|Unknown SKU|Unknown page|Revision conflict|Record the source|GTIN already assigned|Request too large|Provide nonnegative)/.test(e.message);if(runtime.privateMode&&!known){console.error('Private admin request failed');return json(res,500,{error:'Request failed'});}return json(res,e.message.startsWith('Revision conflict')?409:400,{error:e.message});}});
server.requestTimeout=20000;server.headersTimeout=10000;
const bind=process.env.CI==='true'&&process.env.STACK_CI_TEST==='true'?'127.0.0.1':runtime.bind;
server.listen(port,bind,()=>{
 const boundPort=server.address().port;
 if(runtime.privateMode){
  console.log('Private admin ready on port '+boundPort);
  return;
 }
 const origin='http://127.0.0.1:'+boundPort;
 console.log('Private admin: '+origin+'\nSession token: '+runtime.token);
 if(!openLocal)return;
 const url=origin+'/admin/products';
 console.log('Open rogercms: '+url+'\nKeep this window open. Press Ctrl+C to stop this instance.');
 // Never pass the session token to the browser, shell or URL.
 if(process.platform==='win32'&&process.env.SystemRoot&&process.env.CI!=='true'){
  const browser=spawn(join(process.env.SystemRoot,'explorer.exe'),[url],{stdio:'ignore',windowsHide:true});
  browser.on('error',()=>console.warn('Open the rogercms link above in your browser.'));
  browser.unref();
 }
});
for(const signal of ['SIGTERM','SIGINT'])process.once(signal,()=>{server.close(async()=>{try{if(stores.close)await stores.close();else{editorial.close();db.close();}}finally{process.exit(0);}});setTimeout(()=>process.exit(1),8000).unref();});
