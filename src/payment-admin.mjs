import {seal,open,sandboxKey,publishCredential,configure,settingsStatus} from './gateway-config.mjs';

export async function verifySandbox(provider,{secret,clientId},request=fetch){
 const stripe=provider==='stripe';
 if(!stripe&&provider!=='paypal')throw Error('Invalid provider');
 if(typeof secret!=='string'||!(stripe?/^sk_test_[a-zA-Z0-9]{16,200}$/:/^[A-Za-z0-9_-]{16,256}$/).test(secret)
    ||(!stripe&&(typeof clientId!=='string'||!/^[A-Za-z0-9_-]{16,256}$/.test(clientId))))throw Error('Invalid sandbox credentials');
 const options={redirect:'error',signal:AbortSignal.timeout(8000)};
 const response=stripe
  ?await request('https://api.stripe.com/v1/account',{...options,headers:{Authorization:'Bearer '+secret}})
  :await request('https://api-m.sandbox.paypal.com/v1/oauth2/token',{...options,method:'POST',
    headers:{Authorization:'Basic '+Buffer.from(clientId+':'+secret).toString('base64'),'Content-Type':'application/x-www-form-urlencoded'},
    body:'grant_type=client_credentials'});
 if(!response.ok)throw Error('Verification failed');
 const data=await response.json();
 if(stripe&&data.object==='account'&&typeof data.id==='string'&&/^acct_[A-Za-z0-9]+$/.test(data.id))
  return {id:data.id,chargesEnabled:data.charges_enabled===true};
 if(!stripe&&data.access_token&&typeof data.app_id==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(data.app_id))
  return {id:data.app_id};
 throw Error('Verification failed');
}

export function paymentAdmin(pool,transaction,hex=process.env.PAYMENT_VAULT_KEY,verify=verifySandbox,env=process.env){
 const key=typeof hex==='string'&&/^[a-f0-9]{64}$/i.test(hex)?Buffer.from(hex,'hex'):null;
 const managed=env.PAYMENT_SETTINGS_SOURCE==='admin';
 function runtimeKey(){
  const runtime=sandboxKey(env.PAYMENT_SANDBOX_RUNTIME_KEY);
  if(!key||key.equals(runtime))throw Error('Independent sandbox keys required');
  return runtime;
 }
 async function settings(input){
  if(!managed)throw Error('Admin settings disabled');
  runtimeKey();
  return transaction(pool,c=>configure(c,input));
 }
 async function status(){
  const providers=await pool.query(`SELECT p.provider, coalesce(h.revision,0) AS revision,
    CASE WHEN c.account_id IS NOT NULL THEN '****'||right(c.account_id,4) END AS account_id,c.suffix,c.checked_at FROM (VALUES ('stripe'),('paypal')) p(provider)
    LEFT JOIN wearable_draft.payment_credentials c USING(provider)
    LEFT JOIN (SELECT provider,max(revision) revision FROM wearable_draft.payment_history GROUP BY provider) h USING(provider)
    ORDER BY p.provider DESC`);
  const history=await pool.query('SELECT provider,revision,action,actor,created_at FROM wearable_draft.payment_history ORDER BY id DESC LIMIT 30');
  let enabled=!!key;
  if(managed)try{runtimeKey();}catch{enabled=false;}
  return {enabled,providers:providers.rows,history:history.rows,settings:managed?await settingsStatus(pool):null};
 }
 async function change({provider,revision,action,secret,clientId,publicKey,webhook}){
  if(!key||!['stripe','paypal'].includes(provider)||!Number.isSafeInteger(revision)||revision<0||
     !['connect','rotate','verify','disconnect'].includes(action))throw Error('Invalid payment request');
  if(managed)runtimeKey();
  if(publicKey!==undefined&&(provider!=='stripe'||typeof publicKey!=='string'||!/^pk_test_[A-Za-z0-9]{12,200}$/.test(publicKey)))throw Error('Invalid test public key');
  if(webhook!==undefined&&(typeof webhook!=='string'||!(provider==='stripe'?/^whsec_[a-zA-Z0-9_]{12,200}$/:/^[A-Za-z0-9_-]{5,128}$/).test(webhook)))throw Error('Invalid webhook configuration');
  const current=(await pool.query('SELECT * FROM wearable_draft.payment_credentials WHERE provider=$1',[provider])).rows[0];
  if((action==='connect')===!!current||current&&current.revision!==revision)throw Error('Revision conflict');
  const next=revision+1;
  const context=id=>provider+':'+id;
  let account,credentials;
  if(action!=='disconnect'){
   credentials=action==='verify'?open(key,context(revision),current.sealed):{secret,clientId:provider==='paypal'?clientId:undefined,publicKey,webhook};
   account=await verify(provider,credentials);
   if(managed&&action==='rotate'&&(!webhook||(provider==='stripe'&&!publicKey)))throw Error('Incomplete rotation');
   if(current&&account.id!==current.account_id)throw Error('Account mismatch');
  }
  await transaction(pool,async c=>{
   await c.query('SELECT pg_advisory_xact_lock(784211002)');
   const last=await c.query('SELECT max(revision) AS revision FROM wearable_draft.payment_history WHERE provider=$1',[provider]);
   if((last.rows[0].revision??0)!==revision)throw Error('Revision conflict');
   if(managed)await publishCredential(c,runtimeKey(),provider,next,credentials,account,action);
   if(!account)await c.query('DELETE FROM wearable_draft.payment_credentials WHERE provider=$1',[provider]);
   else await c.query(`INSERT INTO wearable_draft.payment_credentials(provider,revision,sealed,suffix,account_id)
     VALUES($1,$2,$3,$4,$5) ON CONFLICT(provider) DO UPDATE SET revision=excluded.revision,
     sealed=excluded.sealed,suffix=excluded.suffix,account_id=excluded.account_id,checked_at=now()`,
    [provider,next,seal(key,context(next),credentials),credentials.secret.slice(-4),account.id]);
   await c.query("INSERT INTO wearable_draft.payment_history(provider,revision,action,actor) VALUES($1,$2,$3,'editor')",[provider,next,action]);
  });
  return {action,chargesEnabled:account?.chargesEnabled};
 }
 return {status,change,settings};
}
