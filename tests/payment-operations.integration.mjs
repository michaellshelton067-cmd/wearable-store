import assert from 'node:assert/strict';
import test from 'node:test';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import pg from 'pg';
import {initializeDraftSchema,transaction} from '../src/postgres-drafts.mjs';
import {paymentOperations} from '../src/payment-operations.mjs';
import {sandboxGateway} from '../src/provider-gateway.mjs';
import {paymentIdentity} from '../src/payment-staff.mjs';

const hash=s=>createHash('sha256').update(s).digest('hex');
const random=()=>randomBytes(32).toString('hex');
const token=random(),proof=random();
const headers={'x-payment-staff':token,'x-payment-proof':proof};
const config=(grants)=>({PAYMENT_SETTINGS_SOURCE:'admin',PAYMENT_ADMIN_IPS:'127.0.0.1',
 PAYMENT_STAFF:JSON.stringify([{id:'operator',digest:hash(token),step:hash(proof),grants}])});
async function fixture(t,grants,gateway){
 const url=new URL(process.env.GATEWAY_TEST_URL);
 assert.ok(url.hostname==='127.0.0.1'&&url.pathname==='/wearable_gateway_ci'&&!url.search);
 const pool=new pg.Pool({connectionString:url.href});
 t.after(()=>pool.end());
 await initializeDraftSchema(pool);
 await pool.query(await readFile(new URL('../db/provider-payments.sql',import.meta.url),'utf8'));
 const id=randomUUID(),capture='ch_'+id,remote='pi_'+id;
 await pool.query(`INSERT INTO sandbox_payments(id,customer_id,amount,expires_at,provider,remote_id,capture_id,state)
 VALUES($1,'fixture',1200,now(),'stripe',$2,$3,'paid')`,[id,remote,capture]);
 const ops=paymentOperations(pool,transaction,config(grants),async()=>({gateway}));
 const run=(action,data={},h=headers)=>ops({action,...data},h,'127.0.0.1');
 return {pool,id,capture,remote,run};
}

test('verified disputes, evidence reservation, deadline, stale edit, outcome and audit',async t=>{
 const reference='dp_'+randomUUID(),receipt='file_'+random();
 let state='needs_response',keys=[],amount=1300,deadline=Math.floor(Date.now()/1000)+600;
 const gateway=sandboxGateway({STRIPE_TEST_SECRET_KEY:'sk_test_fixture',STRIPE_TEST_PUBLIC_KEY:'pk_test_fixture'},async(url,opts)=>{
  if(url.endsWith('/files/'+receipt))return Response.json({id:receipt,purpose:'dispute_evidence',size:100,type:'pdf'});
  assert.ok(url.endsWith('/disputes/'+reference));
  if(opts.method==='POST'){
   keys.push(opts.headers['Idempotency-Key']);
   if(keys.length===1)throw Error('Lost acknowledgement');
   return Response.json({id:reference,livemode:false,evidence:{receipt},evidence_details:{submission_count:1}});
  }
  return Response.json({id:reference,status:state,charge:capture,amount,currency:'usd',reason:'fraudulent',livemode:false,evidence_details:{due_by:deadline}});
 });
 const {run,capture,pool}=await fixture(t,['disputes','evidence','submit'],gateway);
 const refresh=()=>run('refresh',{provider:'stripe',reference});
 await assert.rejects(refresh());
 amount=800;
 await Promise.all([refresh(),refresh()]);
 const get=async()=> (await run('cases')).rows.filter(row=>row.reference===reference);
 const cases=await get();
 assert.equal(cases.length,1);
 const {id,revision}=cases[0];
 assert.match(cases[0].alert,/72/);
 const input={id,revision,receipt};
 await assert.rejects(run('attach',input,{'x-payment-staff':token}));
 await assert.rejects(run('attach',{...input,receipt:'https://example.invalid'}));
 await run('attach',input);
 await assert.rejects(run('attach',input));
 const submit=revision=>run('submit',{id,revision,confirm:true});
 await assert.rejects(submit(revision+1));
 assert.equal((await get())[0].submission,'sending');
 await Promise.allSettled([submit(revision+2),submit(revision+2)]);
 assert.equal(keys.length,2);
 assert.equal(keys[0],keys[1]);
 assert.equal((await get())[0].submission,'confirmed');
 assert.ok(!JSON.stringify(await get()).includes(receipt));
 state='won';await refresh();
 state='needs_response';await assert.rejects(refresh());
 assert.equal((await get())[0].state,'won');
 await assert.rejects(pool.query("DELETE FROM wearable_draft.payment_staff_events WHERE target=$1",[id]),/Append only/);
 assert.throws(()=>paymentIdentity(config(['submit']),headers,'192.0.2.1','submit'));
 assert.throws(()=>paymentIdentity(config(['disputes']),headers,'127.0.0.1','submit'));
});
