import {spawn,spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {createInterface} from 'node:readline';
import {randomBytes} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {readFile} from 'node:fs/promises';
import {Client} from 'pg';

const configs={
 medusa:{database:'wearable_medusa',role:'medusa_app',variable:'MEDUSA_DATABASE_URL',directory:'medusa',steps:[['npm','ci','--no-audit','--no-fund'],['npm','run','migrate'],['npm','run','seed:drafts'],['npm','run','seed:drafts']]},
 payload:{database:'wearable_payload',role:'payload_app',variable:'PAYLOAD_DATABASE_URL',directory:'payload',steps:[['npm','ci','--no-audit','--no-fund'],['npm','run','migrate']]}
};

// Provider output may include connection strings. Report only recognized phase markers,
// never arbitrary messages, SQL, stack traces or credentials.
function safeCode(error){
 const code=String(error?.code||'');
 return /^(?:[0-9A-Z]{5}|E[A-Z0-9_]{2,30}|MODULE_NOT_FOUND|ERR_[A-Z0-9_]{2,40})$/.test(code)?code:'unclassified';
}
function phaseMarker(line){
 const clean=line.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g,'');
 const rules=[
 [/Running migrations\.\.\./i,'schema migrations started'],
 [/Migrations completed/i,'schema migrations completed'],
 [/Syncing links|Sync links/i,'module link synchronization'],
 [/Links (?:synced|updated)|Link synchronization completed/i,'module links completed'],
 [/Migrating search indexes/i,'search index migration started'],
 [/Search indexes already up.to.date/i,'search indexes already up to date'],
 [/Search indexes migrated/i,'search indexes migrated'],
 [/Running migration scripts/i,'migration scripts started'],
 [/Migration scripts completed/i,'migration scripts completed'],
 [/Verified draft variants: 48/,'seed verified 48 draft variants'],
 [/JavaScript heap out of memory|Reached heap limit|Allocation failed/i,'JavaScript heap exhausted'],
 [/Executing script at/i,'seed script loading'],
 [/Finished executing script/i,'seed script completed'],
 [/Error running script/i,'seed script error'],
 [/Cannot find module|MODULE_NOT_FOUND/i,'module resolution error'],
 [/ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND|EAI_AGAIN/i,'network connection error'],
 [/certificate|SELF_SIGNED_CERT|UNABLE_TO_VERIFY/i,'TLS verification error'],
 [/password authentication failed|WRONGPASS|NOAUTH/i,'authentication error'],
 [/permission denied/i,'database permission error'],
 [/Select .* to (?:drop|delete)|\[y\/n\]/i,'interactive prompt detected']
 ];
 return rules.find(([rx])=>rx.test(clean))?.[1];
}
async function runPhase(label,args,env,dir,timeout){
 console.log('Medusa phase starting: '+label);
 const child=spawn('./node_modules/.bin/medusa',args,{cwd:dir,env,stdio:['ignore','pipe','pipe'],detached:true});
 const markers=new Set();
 for(const pipe of [child.stdout,child.stderr]){
  const reader=createInterface({input:pipe,crlfDelay:Infinity});
  reader.on('line',line=>{const m=phaseMarker(line);if(m&&!markers.has(m)){markers.add(m);console.log('Medusa '+label+': '+m);}});
 }
 const start=Date.now();
 const heartbeat=setInterval(()=>console.log('Medusa '+label+' still running: '+Math.round((Date.now()-start)/1000)+'s'),20000);
 let timedOut=false,killTimer;
 const terminate=()=>{timedOut=true;try{process.kill(-child.pid,'SIGTERM');}catch{}killTimer=setTimeout(()=>{try{process.kill(-child.pid,'SIGKILL');}catch{}},5000);};
 const timer=setTimeout(terminate,timeout);
 try{
  const result=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('close',(code,signal)=>resolve({code,signal}));});
  if(timedOut||result.code!==0){console.error('Medusa '+label+' failed; exit='+String(result.code)+' signal='+String(result.signal)+' timeout='+timedOut);throw Error('Provider phase failed');}
  console.log('Medusa phase passed: '+label);
 }finally{clearInterval(heartbeat);clearTimeout(timer);clearTimeout(killTimer);}
}

const name=process.argv[2];
const seedOnly=process.argv[3]==='--seed-verified';
const resume=seedOnly||process.argv[3]==='--resume-verified';
const phases=resume&&name==='medusa';
const c=configs[name];
if(!c||(resume?process.argv.length!==4||name!=='medusa':process.argv.length!==3)||process.env.PROVIDER_INIT_APPROVED!=='true')throw Error('Explicit provider initialization required');
if(process.env.RAILWAY_PUBLIC_DOMAIN||process.env.RAILWAY_TCP_PROXY_DOMAIN)throw Error('Private execution only');
const url=new URL(process.env[c.variable]||'');
if(!['postgres:','postgresql:'].includes(url.protocol)||!url.hostname.endsWith('.neon.tech')||url.hostname.includes('-pooler')||url.pathname!=='/'+c.database||url.username!==c.role||url.searchParams.get('sslmode')!=='verify-full')throw Error('Invalid isolated Neon connection');
const db=new Client({connectionString:url.toString(),connectionTimeoutMillis:15000,statement_timeout:30000});
const dir=fileURLToPath(new URL('../providers/'+c.directory+'/',import.meta.url));
let stage='preflight';
try{
 await db.connect();
 const lock=await db.query('SELECT pg_try_advisory_lock(784211023) AS acquired');
 if(!lock.rows[0].acquired)throw Error('Migration lock held');
 const check=await db.query("SELECT current_database() AS db, current_user AS role, (SELECT count(*)::int FROM information_schema.tables WHERE table_schema NOT IN ('pg_catalog','information_schema') AND table_type='BASE TABLE') AS tables");
 if(check.rows[0].db!==c.database||check.rows[0].role!==c.role||(!resume&&check.rows[0].tables!==0))throw Error('Target must be empty; manual review required');
 if(resume){
  const expected=JSON.parse(await readFile(new URL('../db/medusa-verified-migrations.json',import.meta.url),'utf8'));
  const actual=(await db.query('SELECT name FROM public.mikro_orm_migrations ORDER BY name')).rows.map(r=>r.name).sort();
  if(expected.length!==189||JSON.stringify(actual)!==JSON.stringify(expected))throw Error('Migration ledger differs from verified CI');
  const empty=(await db.query("SELECT (SELECT count(*)::int FROM public.product) AS products,(SELECT count(*)::int FROM public.product_variant) AS variants")).rows[0];
  if(empty.products!==0||empty.variants!==0)throw Error('Recovery requires empty product tables');
  if(seedOnly){
   const scripts=(await db.query("SELECT regexp_replace(script_name,'^.*[/\\\\]','') AS name, finished_at IS NOT NULL AS finished FROM public.script_migrations ORDER BY name")).rows;
   const expectedScripts=['backfill-refund-status.js','migrate-normalize-currency-codes-normalization.js','migrate-product-option-link-ids.js','migrate-product-shipping-profile.js','migrate-tax-region-provider.js','reconcile-inventory-reserved-quantity.js'];
   if(JSON.stringify(scripts.map(x=>x.name))!==JSON.stringify(expectedScripts)||scripts.some(x=>!x.finished))throw Error('Data migration ledger differs from successful CI');
   console.log('Verified completed data migrations; seed-only execution approved');
  }else console.log('Verified exact migration checkpoint; resuming standard Medusa migration');
 }
 // Child environment intentionally excludes catalog, admin and other provider credentials.
 const env={PATH:process.env.PATH,HOME:process.env.HOME,LANG:'C.UTF-8',NODE_ENV:'development',DATABASE_URL:url.toString(),NEXT_TELEMETRY_DISABLED:'1',CI:'true',MEDUSA_TELEMETRY_DISABLED:'true',JWT_SECRET:randomBytes(32).toString('hex'),COOKIE_SECRET:randomBytes(32).toString('hex'),PAYLOAD_SECRET:randomBytes(32).toString('hex'),STORE_CORS:'http://localhost:3000',ADMIN_CORS:'http://localhost:9000',AUTH_CORS:'http://localhost:9000',ALLOW_DRAFT_SEED:'true'};
 if(name==='medusa'){
  const redis=new URL(process.env.PROVIDER_REDIS_URL||'');
  if(!['redis:','rediss:'].includes(redis.protocol)||!redis.hostname.endsWith('.railway.internal'))throw Error('Private Redis required');
  env.REDIS_URL=redis.toString();
 }
 for(const [command,...args] of (phases?[c.steps[0]]:c.steps)){
  stage=args.join(' ');console.log('Provider '+name+' starting '+stage);
  const installing=args[0]==='ci';
  // Install dependencies without providing any database or service credentials.
  const childEnv=installing?{PATH:env.PATH,HOME:env.HOME,LANG:env.LANG,NODE_ENV:'development',npm_config_fetch_retries:'1',npm_config_fetch_timeout:'60000'}:env;
  const r=spawnSync(command,args,{cwd:dir,env:childEnv,encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:installing?360000:args[1]==='migrate'?600000:240000,maxBuffer:16*1024*1024});
  if(r.status!==0||r.error){
   const code=String(r.error?.code||'none').replace(/[^A-Z0-9_]/gi,'');
   console.error('Provider command status='+String(r.status)+' signal='+String(r.signal)+' execution_error='+code);
   // npm installation receives no database credentials. Only extract recognized npm error codes; never print raw subprocess logs.
   if(installing){
    const output=String(r.stderr||'')+'\n'+String(r.stdout||'');
    const codes=[...new Set([...output.matchAll(/\bnpm (?:ERR!|error) code ([A-Z0-9_]+)/g)].map(m=>m[1]))];
    console.error('npm error codes: '+(codes.join(', ')||'not reported'));
    for(const [pattern,label] of [[/Missing: .* from lock file/i,'missing locked dependency'],[/Invalid: lock file/i,'lockfile version mismatch'],[/ENOSPC|no space left/i,'disk space exhausted'],[/ENOMEM|out of memory|heap limit/i,'memory limit'],[/EAI_AGAIN|ENOTFOUND/i,'DNS failure'],[/ETIMEDOUT|ECONNRESET|ECONNREFUSED/i,'network failure'],[/EACCES|permission denied/i,'filesystem permission failure'],[/npm ci.*only install packages when/i,'package manifest and lockfile out of sync']])if(pattern.test(output))console.error('npm diagnostic: '+label);
   }
   throw Error('Provider command failed');
  }
  console.log('Provider '+name+' passed '+stage);
 }
 if(phases){
  stage='postgres-client-tls';
  // Neon terminates TLS at its proxy. pg_stat_ssl reports the backend hop,
  // not the application's TLS session. Check the actual node-postgres socket.
  const socket=db.connection.stream;
  console.log('PostgreSQL client encrypted='+String(socket?.encrypted===true)+' certificate_authorized='+String(socket?.authorized===true));
  if(socket?.encrypted!==true||socket?.authorized!==true)throw Error('Verified client TLS required');
  await db.query('SELECT 1');
  console.log('PostgreSQL verified client TLS and query passed');
  stage='redis-client-load';
  const require=createRequire(new URL('../providers/medusa/package.json',import.meta.url));
  const module=require('ioredis');
  const Redis=module.default||module.Redis||module;
  console.log('Redis client loaded');
  stage='redis-private-ping';
  const redis=new Redis(env.REDIS_URL,{lazyConnect:true,connectTimeout:5000,commandTimeout:5000,maxRetriesPerRequest:0,retryStrategy:()=>null});
  let category='unclassified';
  redis.on('error',error=>{category=phaseMarker(String(error?.message||''))||safeCode(error);});
  try{await redis.connect();if(await redis.ping()!=='PONG')throw Error('Redis ping failed');console.log('Private Redis authenticated PING verified');}catch(error){console.error('Redis PING failure category: '+(phaseMarker(String(error?.message||''))||category));throw error;}finally{redis.disconnect();}
  const jobs=[
   ['schema-and-links',['db:migrate','--skip-search','--skip-scripts','--execute-safe-links'],240000],
   ['search-indexes',['db:migrate:search','--execute-safe-search'],240000],
   ['data-scripts',['db:migrate:scripts'],240000],
   ['seed-drafts',['exec','./src/scripts/seed-drafts.ts'],240000],
   ['seed-repeat',['exec','./src/scripts/seed-drafts.ts'],240000]
  ];
  for(const [label,args,timeout] of (seedOnly?jobs.slice(3):jobs)){
   stage=label;
   const seedEnv=label.startsWith('seed-')?{...env,TS_NODE_TRANSPILE_ONLY:'true',NODE_OPTIONS:'--max-old-space-size=640'}:env;
   await runPhase(label,args,seedEnv,dir,timeout);
  }
 }
 stage='verify';
 if(name==='medusa'){
  const sql=await readFile(new URL('../db/medusa-reconciliation.sql',import.meta.url),'utf8');
  const {rows:[result]}=await db.query(sql);
  if(result.matched_variants!==48||result.matched_rows!==48||result.matched_products!==6||result.total_products!==6||result.missing_variants!==0||result.unexpected_variants!==0||result.non_draft_products!==0)throw Error('Exact catalog reconciliation failed');
  console.log('Medusa verified 48 unique draft variants');
 }else{
  const result=await db.query("SELECT to_regclass('public.seo_pages') IS NOT NULL AS ready");
  if(!result.rows[0].ready)throw Error('CMS schema missing');
  console.log('Payload SEO schema verified');
 }
}catch(error){console.error('Provider failure category: '+safeCode(error));console.error('Provider initialization stopped at '+stage+'; inspect target before retrying. No credentials printed.');process.exitCode=1;}
finally{await db.end().catch(()=>{});}
