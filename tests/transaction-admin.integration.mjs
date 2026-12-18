import assert from 'node:assert/strict';
import test from 'node:test';
import pg from 'pg';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {initializeDraftSchema} from '../src/postgres-drafts.mjs';
import {transactionAdmin} from '../src/transaction-admin.mjs';

test('transaction search, paging, role projection, full history, sanitized export and diagnostics',async()=>{
 const url=new URL(process.env.GATEWAY_TEST_URL);
 assert.equal(url.hostname,'127.0.0.1');assert.equal(url.pathname,'/wearable_gateway_ci');
 const pool=new pg.Pool({connectionString:url.href});
 try{
  await initializeDraftSchema(pool);
  await pool.query(await readFile(new URL('../db/provider-payments.sql',import.meta.url),'utf8'));
  const id=randomUUID(),reference='pi_'+id;
  await pool.query(`INSERT INTO sandbox_payments(id,customer_id,amount,expires_at,provider,remote_id,state)
   VALUES($1,'customer-private',1234,now(),'stripe',$2,'pending')`,[id,reference]);
  await pool.query(`INSERT INTO sandbox_payments(id,customer_id,amount,expires_at,provider,state)
   SELECT gen_random_uuid(),'other-private',55,now(),'paypal','pending' FROM generate_series(1,26)`);
  await pool.query(`INSERT INTO sandbox_payment_events(payment_id,kind) SELECT $1,'pending' FROM generate_series(1,14)`,[id]);
  const env={PAYMENT_SETTINGS_SOURCE:'admin',PAYMENT_EXPORT_ENABLED:'true'};
  const tx=transactionAdmin(pool,env);
  const first=await tx.list({provider:'paypal',state:'pending',page:1},true);
  const second=await tx.list({provider:'paypal',state:'pending',page:2},true);
  assert.equal(first.rows.length,25);
  assert.ok(second.rows.length);assert.equal(new Set([...first.rows,...second.rows].map(r=>r.id)).size,25+second.rows.length);
  assert.equal((await tx.list({query:reference},false)).count,0);
  assert.equal((await tx.list({query:reference},true)).count,1);
  assert.equal((await tx.list({query:id},false)).canExport,false);
  const read=await tx.detail(id,false);
  assert.equal(read.history.length,14);
  assert.equal(read.reference,null);
  assert.equal((await tx.detail(id,true)).reference,reference);
  await assert.rejects(tx.verify(id));
  const failed=await tx.detail(id,true);
  assert.equal(failed.operations[0].outcome,'failed');
  assert.equal(failed.state,'pending');
  const {snapshot}=await tx.list({query:id},true);
  await assert.rejects(tx.exportPage({query:id,snapshot:'old'}),/Page changed/);
  const data=await tx.exportPage({query:id,snapshot});
  assert.ok(data.includes('1234,"USD"')||data.includes('"1234","USD"'));
  assert.ok(!data.includes(reference)&&!data.includes('customer-private'));
  await assert.rejects(transactionAdmin(pool,{}).exportPage({}));
  await assert.rejects(tx.list({page:-1},true));
 }finally{await pool.end();}
});
