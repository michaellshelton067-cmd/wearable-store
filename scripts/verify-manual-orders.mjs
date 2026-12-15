import {spawn} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
import {openPostgresDrafts,transaction} from '../src/postgres-drafts.mjs';
import {paymentAdmin} from '../src/payment-admin.mjs';
import pg from 'pg';
import {verifyCustomerAccounts} from './verify-customer-accounts.mjs';

const url=new URL(process.env.CUSTOMER_DATABASE_URL);
assert.equal(process.env.CI,'true');
assert.equal(process.env.STACK_CI_TEST,'true');
assert.ok(!process.env.RAILWAY_ENVIRONMENT_ID);
assert.equal(url.hostname,'127.0.0.1');
assert.equal(url.username,'ci');
assert.equal(url.pathname,'/wearable_catalog');
assert.equal(url.search,'');
const customerDatabase=url.href;
url.pathname='/wearable_medusa';
const redisPort=Number(process.env.STACK_CI_REDIS_PORT||6379);
assert.ok(Number.isSafeInteger(redisPort)&&redisPort>0&&redisPort<65536);
const medusaEnv={DATABASE_URL:url.href,REDIS_URL:'redis://127.0.0.1:'+redisPort,
 JWT_SECRET:randomBytes(32).toString('hex'),COOKIE_SECRET:randomBytes(32).toString('hex'),
 STORE_CORS:'http://127.0.0.1:3181',ADMIN_CORS:'http://127.0.0.1:8080',AUTH_CORS:'http://127.0.0.1:3181',
 MEDUSA_INTERNAL_READ_TOKEN:randomBytes(32).toString('hex'),PORT:'9000',NODE_ENV:'production'};
const stores=await openPostgresDrafts(customerDatabase);
const pool=new pg.Pool({connectionString:customerDatabase});
const key=()=>randomBytes(32).toString('hex');
const orderKey=key();
const vault=paymentAdmin(pool,transaction,key(),async()=>({id:'acct_test',chargesEnabled:true}),
 {PAYMENT_SETTINGS_SOURCE:'admin',PAYMENT_SANDBOX_RUNTIME_KEY:orderKey});
let child,prior,saved,connected;
try{
 const initial=await vault.status();
 assert.ok(!initial.providers.some(p=>p.account_id),'Use a disposable database without installed providers');
 const stripe=initial.providers.find(p=>p.provider==='stripe');
 await vault.change({action:'connect',provider:'stripe',revision:stripe.revision,secret:'sk_test_'+key(),publicKey:'pk_test_'+key(),webhook:'whsec_'+key()});
 connected=stripe.revision+1;
 const {settings}=await vault.status();
 await vault.settings({revision:settings.revision,configuration:settings.configuration.map(p=>({...p,enabled:p.provider==='stripe'}))});
 prior=await stores.manual.overview();
 const methods=prior.methods.map(m=>({...m,enabled:m.id!=='check',title:m.id==='bank'?'Test transfer':m.title,instructions:'Synthetic transfer instructions'}));
 saved=await stores.manual.save({methods,revision:prior.revision});
 child=spawn(process.execPath,['../../node_modules/@medusajs/cli/cli.js','start','--host','127.0.0.1'],{
  cwd:'providers/medusa/.medusa/server',env:{...process.env,...medusaEnv},stdio:'inherit'});
 for(let i=0;i<150;i++){
  if(child.exitCode!==null)throw Error('Medusa stopped');
  if(await fetch('http://127.0.0.1:9000/health',{signal:AbortSignal.timeout(2000)}).then(r=>r.ok,()=>false))break;
  await delay(1000);
 }
 assert.equal(child.exitCode,null);
 await verifyCustomerAccounts({medusaEnv,customerDatabase,manualRevision:saved.revision,orderKey});
 const overview=await stores.manual.overview();
 assert.equal(overview.choices.filter(c=>c.revision===saved.revision).length,1);
}finally{
 child?.kill();
 try{if(saved)await stores.manual.save({revision:saved.revision,methods:prior.methods});}
 finally{
  try{if(connected)await vault.change({provider:'stripe',revision:connected,action:'disconnect'});}
  finally{await pool.end();await stores.close();}
 }
}
