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

test('payout import is atomic, idempotent and detects duplicate, missing, mismatched and refunded rows',async t=>{
 const reference='po_'+randomUUID(),entry='txn_'+randomUUID();
 const gateway=sandboxGateway({STRIPE_TEST_SECRET_KEY:'sk_test_fixture',STRIPE_TEST_PUBLIC_KEY:'pk_test_fixture'},async url=>{
  if(url.endsWith('/payouts/'+reference))return Response.json({id:reference,livemode:false,automatic:true,status:'paid',currency:'usd',amount:1150,arrival_date:1767225600});
  assert.ok(url.includes('payout='+reference));
  return Response.json({has_more:false,data:[{id:entry,source:capture,currency:'usd',amount:1200,fee:50,net:1150}]});
 });
 const {run,pool,id,capture}=await fixture(t,['finance','settle','export'],gateway);
 await pool.query('UPDATE sandbox_payments SET order_number=99,medusa_order_id=$2 WHERE id=$1',[id,'order_'+id]);
 const imported=await Promise.all([run('payout',{reference}),run('payout',{reference})]);
 assert.equal(imported[0].rows[0].payout_id,imported[1].rows[0].payout_id);
 const payout=(await run('payouts')).rows.find(r=>r.reference===reference);
 assert.equal(payout.net,'1150');assert.equal(payout.fees,'50');assert.equal(payout.exceptions,'0');
 await assert.rejects(run('ledger',{id:payout.id}));
 const exporter=paymentOperations(pool,transaction,{...config(['export']),PAYMENT_EXPORT_ENABLED:'true'});
 assert.match((await exporter({action:'ledger',id:payout.id},headers,'127.0.0.1')).csv,/"1200","50","1150","matched"/);
 const statement={provider:'paypal',reference:'P'+randomUUID(),currency:'usd',paidOn:'2026-01-01',amount:75,
  entries:[{entry:'T'+randomUUID(),source:'C'+randomUUID(),gross:100,fee:25,net:75}]};
 const save=statement=>run('statement',{statement});
 await save(statement);
 await assert.rejects(save({...statement,amount:74}));
 await assert.rejects(save({...statement,reference:randomUUID(),entries:[{...statement.entries[0],fee:5}]}));
 const issue=async()=> (await run('exceptions')).rows.find(r=>r.reference===statement.reference)?.result;
 assert.equal(await issue(),'unmatched');
 await pool.query(`INSERT INTO sandbox_payments(id,provider,customer_id,amount,state,expires_at,capture_id,order_number)
  VALUES($1,'paypal','fixture',110,'paid',now(),$2,18)`,[randomUUID(),statement.entries[0].source]);
 assert.equal(await issue(),'gross mismatch');
 const refund='R'+randomUUID();
 await pool.query(`UPDATE sandbox_payments SET state='refunded',refund_id=$1 WHERE capture_id=$2`,[refund,statement.entries[0].source]);
 const debit={...statement,reference:'P'+randomUUID(),amount:-110,
  entries:[{entry:'T'+randomUUID(),source:refund,gross:-110,fee:0,net:-110}]};
 await save(debit);
 assert.equal((await run('payouts')).rows.find(r=>r.reference===debit.reference).exceptions,'0');
 await save({...statement,reference:'P'+randomUUID()});
 assert.equal(await issue(),'duplicate');
});

test('health reports measured queues, unknown samples and bounded provider failures',async t=>{
 const {run,pool}=await fixture(t,['health'],{});
 const health=(await run('health')).rows;
 assert.ok(health.some(row=>row.check==='Native sync pending'));
 assert.ok(health.some(row=>row.check.includes('verified probes')));
 const credential=(await pool.query("SELECT account_id FROM wearable_draft.payment_credentials WHERE provider='stripe'")).rows[0];
 if(!credential){await assert.rejects(run('probe',{provider:'stripe'}));return;}
 const check=paymentOperations(pool,transaction,config(['health']),async()=>({verification:{STRIPE_TEST_SECRET_KEY:'sk_test_'+random()}}),
  async()=>{throw Error('private fixture');});
 const rows=(await check({action:'probe',provider:'stripe'},headers,'127.0.0.1')).rows;
 assert.equal(rows.find(r=>r.check==='stripe / latest probe').value,'unavailable');
 assert.ok(!JSON.stringify(rows).includes('private fixture'));
});

test('transactional notices are acknowledged once per staff member',async t=>{
 const {pool,id,run}=await fixture(t,['notices'],{});
 await pool.query("INSERT INTO sandbox_payment_events(payment_id,kind) VALUES($1,'webhook.dead')",[id]);
 const item=(await run('notices')).rows.find(r=>r.payment===id);
 assert.match(item.message,/isolated/);
 await Promise.all([1,2].map(()=>run('acknowledge',{notice:item.notice})));
 assert.ok(!(await run('notices')).rows.some(r=>r.notice===item.notice));
 assert.equal((await pool.query("SELECT FROM wearable_draft.payment_staff_events WHERE target=$1 AND result='acknowledged'",[item.notice])).rowCount,1);
});

test('staff enforcement rejects missing proof, unauthorized tasks, IP spoofing and duplicate identity',async t=>{
 const {staffGuard}=await import('../src/payment-staff.mjs');
 const {pool,id}=await fixture(t,[],{});
 const env=config(['capture']);
 let calls=0;
 const guard=staffGuard(pool,env);
 const action=async actor=>{assert.equal(actor,'operator');calls++;};
 await assert.rejects(guard(headers,'127.0.0.1','configure',id,action));
 await assert.rejects(guard({...headers,'x-forwarded-for':'127.0.0.1'},'192.0.2.1','capture',id,action));
 await assert.rejects(guard({...headers,'x-payment-proof':token},'127.0.0.1','capture',id,action));
 await guard(headers,'::ffff:127.0.0.1','capture',id,action);
 env.PAYMENT_STAFF=JSON.stringify(Array(2).fill(JSON.parse(env.PAYMENT_STAFF)[0]));
 await assert.rejects(guard(headers,'127.0.0.1','capture',id,action));
 assert.equal(calls,1);
 const log=(await pool.query('SELECT actor,result FROM wearable_draft.payment_staff_events WHERE target=$1 ORDER BY id',[id])).rows;
 assert.deepEqual(log.map(e=>e.result),['requested','completed']);
 assert.ok(log.every(e=>e.actor==='operator'));
});

test('private writes require named staff and retention preserves recent payment data',async t=>{
 const {staffGuard}=await import('../src/payment-staff.mjs');
 const {pool,id,run}=await fixture(t,['retention'],{});
 await assert.rejects(staffGuard(pool,{ADMIN_MODE:'railway-private'})(headers,'127.0.0.1','configure',null,()=>assert.fail()));
 await pool.query("UPDATE sandbox_payments SET access_hash=$1,access_until=now()-interval '1 hour' WHERE id=$2",[random(),id]);
 await run('retain');
 const row=(await pool.query('SELECT access_hash,amount FROM sandbox_payments WHERE id=$1',[id])).rows[0];
 assert.deepEqual(row,{access_hash:null,amount:1200});
});

test('report counts an attempt once across duplicate events and later refunds',async t=>{
 const {pool,id,run}=await fixture(t,['reports'],{});
 await assert.rejects(run('report',{days:365}));
 const report=async()=> (await run('report',{days:7,provider:'stripe',state:'paid'})).rows;
 const count=(rows,key)=>rows.reduce((sum,row)=>sum+Number(row[key]),0);
 const before=await report();
 await pool.query("INSERT INTO sandbox_payment_events(payment_id,kind) SELECT $1,unnest(ARRAY['pending','pending','recovery.declined','access.redeemed','paid'])",[id]);
 await pool.query('UPDATE sandbox_payments SET refunded_minor=250 WHERE id=$1',[id]);
 const after=await report();
 for(const [key,value] of Object.entries({captured:1,attempts:1,recovered:1,collected:1200,refunded:250,declined_attempts:1}))
  assert.equal(count(after,key)-count(before,key),value);
 assert.deepEqual((await run('report',{currency:'eur'})).rows,[]);
});

test('PayPal dispute lookup rejects unrelated references, multi-capture ambiguity and unsupported currency',async()=>{
 const item={dispute_id:'PP-FIXTURE',status:'WAITING_FOR_SELLER_RESPONSE',dispute_amount:{value:'12.34',currency_code:'USD'},
  disputed_transactions:[{seller_transaction_id:'C1'}],seller_response_due_date:'2030-01-02T00:00:00Z'};
 const adapter=sandboxGateway({PAYPAL_SANDBOX_CLIENT_ID:'fixture',PAYPAL_SANDBOX_SECRET:'fixture'},async url=>{
  assert.ok(url.startsWith('https://api-m.sandbox.paypal.com/'));
  return Response.json(url.endsWith('/token')?{access_token:'fixture'}:item);
 });
 const lookup=()=>adapter.readDispute('paypal','PP-FIXTURE');
 assert.equal((await lookup()).amount,1234);
 await assert.rejects(adapter.readDispute('paypal','PP-DIFFERENT'));
 item.disputed_transactions.push({seller_transaction_id:'C2'});
 await assert.rejects(lookup());
 item.disputed_transactions.pop();
 item.dispute_amount.currency_code='EUR';
 await assert.rejects(lookup());
});
