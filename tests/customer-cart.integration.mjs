import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import pg from 'pg';
import {customerCart,CartConflict} from '../src/customer-cart.mjs';

async function withCart(fn){
  const url=new URL(process.env.CART_TEST_URL);
  assert.equal(url.hostname,'127.0.0.1');assert.equal(url.pathname,'/wearable_cart_ci');
  assert.equal(url.search,'');assert.ok(!process.env.RAILWAY_ENVIRONMENT_ID);
  const schema='cart_'+randomUUID().replaceAll('-','');
  const pool=new pg.Pool({connectionString:url.href,options:'-c search_path='+schema});
  try{
    await pool.query('CREATE SCHEMA '+schema);
    const ddl=await readFile(new URL('../db/customer-carts.sql',import.meta.url),'utf8');
    await pool.query(ddl);await pool.query(ddl);
    const session={customerId:'cus_owner'},cart={id:'cart_test',items:[]};
    const native={
      offer:async()=>({available:4,amount:1234,name:'Test band'}),
      create:async()=>cart,read:async()=>cart,
      async setQuantity(session,id,variantId,quantity,intent){
        assert.equal(id,cart.id);
        const items=quantity?[{variantId,quantity,unitAmount:1234}]:[];
        await intent(items);cart.items=items;return cart;
      }
    };
    await fn({pool,session,native,cart,run:action=>customerCart(pool,session,native,action)});
  }finally{
    try{await pool.query('DROP SCHEMA IF EXISTS '+schema+' CASCADE');}finally{await pool.end();}
  }
}
const add={kind:'add',variantId:'variant_small'};
const set=(revision,quantity)=>({...add,kind:'set',revision,quantity});

test('Postgres cart survives sign-in, isolates customers and rejects stale forms',()=>withCart(async({pool,session,native,run})=>{
  assert.equal((await run()).items.length,0);
  await run(add);
  const first=await run();
  assert.equal(first.subtotal,1234);
  await run(set(first.revision,3));
  await run(add);
  const current=await customerCart(pool,{...session,accessToken:'fresh'},native);
  assert.equal(current.subtotal,3702);assert.equal(current.items[0].quantity,3);
  assert.deepEqual((await customerCart(pool,{customerId:'cus_other'},native)).items,[]);
  await assert.rejects(run(set(first.revision,0)),CartConflict);
  native.offer=async()=>null;
  const stale=await run();assert.equal(stale.subtotal,null);assert.equal(stale.items[0].valid,false);
  await run(set(stale.revision,0));assert.deepEqual((await run()).items,[]);
}));

test('concurrent requests cannot create two carts or hold a lock after a failure',()=>withCart(async({native,run})=>{
  const create=native.create;
  let begin,release;
  const entered=new Promise(r=>{begin=r;});
  const hold=new Promise(r=>{release=r;});
  native.create=async()=>{begin();await hold;return create();};
  const first=run(add);
  await entered;
  try{await assert.rejects(run(add),/Cart busy/);}finally{release();}
  await first;
  assert.equal((await run()).subtotal,1234);
}));

test('lost acknowledgements require verified readback and never repeat a mutation',()=>withCart(async({native,run})=>{
  let writes=0;
  const apply=native.setQuantity;
  native.setQuantity=async(...args)=>{writes++;await apply(...args);throw Error('Lost response');};
  await assert.rejects(run(add),/Lost response/);
  await assert.rejects(run(add),/Review recovered cart/);
  assert.equal((await run()).subtotal,1234);assert.equal(writes,1);
  native.setQuantity=async(...args)=>{await args[4]([]);throw Error('Timeout');};
  const current=await run();
  await assert.rejects(run(set(current.revision,0)),/Timeout/);
  await assert.rejects(run(),/Unconfirmed quantity change/);
  await assert.rejects(run(add),/Unconfirmed quantity change/);
}));

test('ambiguous creation fails closed without creating a second cart',()=>withCart(async({native,run})=>{
  let attempts=0;
  native.create=async()=>{attempts++;throw Error('Lost response');};
  await assert.rejects(run(add),/Lost response/);
  await assert.rejects(run(add),/Unconfirmed cart creation/);
  assert.equal(attempts,1);
}));
