import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import pg from 'pg';
import {initializeDraftSchema,transaction} from '../src/postgres-drafts.mjs';
import {chooseManual,manualOffers,manualSettings,saveManual} from '../src/manual-methods.mjs';

test('only one manual method wins and confirmed instructions survive later edits',async()=>{
 const url=new URL(process.env.GATEWAY_TEST_URL);
 assert.equal(url.hostname,'127.0.0.1');
 assert.equal(url.pathname,'/wearable_gateway_ci');
 const pool=new pg.Pool({connectionString:url.href});
 const order={id:'order_'+randomUUID(),number:73,status:'pending',payment:'not_paid',fulfillment:'not_fulfilled'};
 const save=input=>transaction(pool,c=>saveManual(c,input));
 try{
  await initializeDraftSchema(pool);
  const initial=await manualSettings(pool);
  const methods=initial.methods.map(item=>({...item,enabled:true,instructions:'First test instructions'}));
  const first=await save({revision:initial.revision,methods});
  await assert.rejects(save({revision:initial.revision,methods}),/Revision conflict/);
  const results=await Promise.allSettled(['cod','bank','check'].map(method=>chooseManual(pool,'owner',order,method,first.revision)));
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  const {selection}=results.find(r=>r.status==='fulfilled').value;
  await chooseManual(pool,'owner',order,selection.id,first.revision);
  const next=await save({revision:first.revision,methods:methods.map(m=>({...m,enabled:false,instructions:'Updated'}))});
  const [offer]=await manualOffers(pool,'owner',[order]);
  assert.equal(offer.selection.instructions,'First test instructions');
  assert.equal(offer.options.length,0);
  assert.equal((await manualOffers(pool,'other',[order]))[0].selection,undefined);
  await assert.rejects(chooseManual(pool,'owner',order,'bank',first.revision),/Method unavailable/);
  const restored=await save({revision:next.revision,restore:first.revision});
  assert.deepEqual(restored.methods,first.methods);
  await save({revision:restored.revision,methods:initial.methods});
 }finally{await pool.end();}
});
