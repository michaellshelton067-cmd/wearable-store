import {createCipheriv,createDecipheriv,randomBytes} from 'node:crypto';
import {sandboxGateway} from './provider-gateway.mjs';

export const capabilities=Object.freeze({
 stripe:['hostedFields','expressCheckout','automaticMethods','inspect','fullRefund','signedWebhook'],
 paypal:['approvalRedirect','capture','inspect','fullRefund','verifiedWebhook']
});
const providers=Object.keys(capabilities);
const defaults=()=>providers.map(provider=>({provider,enabled:false,credential:0,
 title:provider==='stripe'?'Stripe test checkout':'PayPal sandbox',description:'',express:provider==='stripe'}));
export function sandboxKey(value){
 if(typeof value!=='string'||!/^[a-f0-9]{64}$/i.test(value))throw Error('Sandbox runtime key unavailable');
 return Buffer.from(value,'hex');
}
export function seal(key,context,value){
 const iv=randomBytes(12);
 const cipher=createCipheriv('aes-256-gcm',key,iv);
 cipher.setAAD(Buffer.from(context));
 const encrypted=Buffer.concat([cipher.update(JSON.stringify(value)),cipher.final()]);
 return Buffer.concat([iv,cipher.getAuthTag(),encrypted]);
}
export function open(key,context,bytes){
 const cipher=createDecipheriv('aes-256-gcm',key,bytes.subarray(0,12));
 cipher.setAAD(Buffer.from(context));
 cipher.setAuthTag(bytes.subarray(12,28));
 return JSON.parse(Buffer.concat([cipher.update(bytes.subarray(28)),cipher.final()]).toString());
}

async function latest(c){
 return (await c.query('SELECT revision,configuration FROM wearable_draft.gateway_revisions ORDER BY revision DESC LIMIT 1')).rows[0]||
  {revision:0,configuration:defaults()};
}
async function append(c,current,configuration,action){
 const revision=current.revision+1;
 await c.query("INSERT INTO wearable_draft.gateway_revisions(revision,configuration,actor,action) VALUES($1,$2,'editor',$3)",
  [revision,JSON.stringify(configuration),action]);
 return {revision,configuration};
}
export async function publishCredential(c,key,provider,revision,credentials,account,action){
 const current=await latest(c);
 const entry=current.configuration.find(x=>x.provider===provider);
 entry.credential=revision;
 if(!credentials){
  const installed=(await c.query("SELECT to_regclass('public.sandbox_payments') AS ledger")).rows[0].ledger;
  if(installed&&(await c.query("SELECT 1 FROM public.sandbox_payments WHERE provider=$1 AND state IN ('pending','authorized','paid','refunding') LIMIT 1",[provider])).rowCount)
   throw Error('Unresolved gateway payments');
  entry.enabled=false;
  await c.query('DELETE FROM wearable_draft.gateway_runtime WHERE provider=$1',[provider]);
 }else{
  const ready=provider==='stripe'?!!credentials.publicKey&&!!credentials.webhook&&account.chargesEnabled===true:!!credentials.webhook;
  if(!ready&&action==='rotate')throw Error('Incomplete rotation');
  // Keep the credential available for settlement even if new charges are suspended.
  if(!ready)entry.enabled=false;
  await c.query(`INSERT INTO wearable_draft.gateway_runtime(provider,revision,envelope,ready)
   VALUES($1,$2,$3,$4) ON CONFLICT(provider) DO UPDATE SET revision=excluded.revision,envelope=excluded.envelope,ready=excluded.ready`,
   [provider,revision,seal(key,'sandbox:'+provider+':'+revision,credentials),ready]);
 }
 await append(c,current,current.configuration,provider+' '+action);
}
export async function settingsStatus(pool){
 const history=(await pool.query('SELECT revision,configuration,actor,action,created_at FROM wearable_draft.gateway_revisions ORDER BY revision DESC LIMIT 30')).rows;
 const ready=(await pool.query('SELECT provider,revision FROM wearable_draft.gateway_runtime WHERE ready')).rows;
 const current=history[0]||{revision:0,configuration:defaults()};
 return {...current,capabilities,history,ready:ready.filter(r=>current.configuration.some(x=>x.provider===r.provider&&x.credential===r.revision)).map(r=>r.provider)};
}
function clean(value,limit){
 if(typeof value!=='string'||value.length>limit||/[\x00-\x1f<>]/.test(value)||/(?:sk|pk|rk)_(?:test|live)_|whsec_/.test(value))throw Error('Invalid display text');
 return value.trim();
}
export async function configure(c,{revision,configuration,restore}){
 await c.query('SELECT pg_advisory_xact_lock(784211002)');
 const current=await latest(c);
 if(current.revision!==revision)throw Error('Revision conflict');
 if(restore!==undefined){
  if(!Number.isSafeInteger(restore)||restore<1||restore>=revision)throw Error('Invalid revision');
  configuration=(await c.query('SELECT configuration FROM wearable_draft.gateway_revisions WHERE revision=$1',[restore])).rows[0]?.configuration;
 }
 if(!Array.isArray(configuration)||configuration.length!==providers.length||!providers.every(p=>configuration.some(x=>x.provider===p)))throw Error('Invalid gateways');
 const ready=(await c.query('SELECT provider,revision FROM wearable_draft.gateway_runtime WHERE ready')).rows;
 const validated=configuration.map(({provider,enabled,title,description,express,credential})=>{
  const existing=current.configuration.find(x=>x.provider===provider);
  if(credential!==existing.credential)throw Error('Revision conflict');
  if(typeof enabled!=='boolean'||typeof express!=='boolean'||(provider!=='stripe'&&express)||
   (enabled&&!ready.some(r=>r.provider===provider&&r.revision===credential)))throw Error('Gateway unavailable');
  title=clean(title,60);
  if(!title)throw Error('Missing title');
  return {provider,enabled,title,description:clean(description,240),express,credential};
 });
 return append(c,current,validated,restore?'restore '+restore:'settings');
}

// Server use only. Never return the environment or decrypted envelope to clients.
export async function checkoutGateway(pool,env=process.env,fetchImpl=fetch){
 if(env.PAYMENT_SETTINGS_SOURCE===undefined||env.PAYMENT_SETTINGS_SOURCE==='environment')
  return {gateway:sandboxGateway(env,fetchImpl),verification:env};
 if(env.PAYMENT_SETTINGS_SOURCE!=='admin')throw Error('Invalid settings source');
 const key=sandboxKey(env.PAYMENT_SANDBOX_RUNTIME_KEY);
 const {revision,configuration}=await latest(pool);
 const rows=(await pool.query('SELECT provider,revision,envelope,ready FROM wearable_draft.gateway_runtime')).rows;
 const secrets={},display={},available=[];
 for(const item of configuration){
  const {provider,credential,enabled,title,description,express}=item;
  const row=rows.find(r=>r.provider===provider&&r.revision===credential);
  if(!row?.ready&&enabled)throw Error('Gateway unavailable');
  if(!row)continue;
  const value=open(key,'sandbox:'+provider+':'+credential,row.envelope);
  if(!value.webhook||(provider==='stripe'&&!value.publicKey))continue;
  if(provider==='stripe')Object.assign(secrets,{STRIPE_TEST_SECRET_KEY:value.secret,STRIPE_TEST_PUBLIC_KEY:value.publicKey,STRIPE_TEST_WEBHOOK_SECRET:value.webhook});
  else Object.assign(secrets,{PAYPAL_SANDBOX_CLIENT_ID:value.clientId,PAYPAL_SANDBOX_SECRET:value.secret,PAYPAL_SANDBOX_WEBHOOK_ID:value.webhook});
  if(enabled){available.push(provider);display[provider]={title,description,express};}
 }
 const gateway=sandboxGateway(secrets,fetchImpl);
 if(!available.every(p=>gateway.methods.includes(p)))throw Error('Invalid credentials');
 // Disabled providers remain usable for inspection, callbacks and refunds only.
 gateway.manualCapture=env.ORDER_STRIPE_MANUAL_CAPTURE==='true';
 gateway.methods=available;
 gateway.display=display;
 gateway.revision=revision;
 gateway.assertCurrent=async c=>{
  await c.query('SELECT pg_advisory_xact_lock_shared(784211002)');
  if((await latest(c)).revision!==revision)throw Error('Configuration changed');
 };
 return {gateway,verification:secrets};
}
