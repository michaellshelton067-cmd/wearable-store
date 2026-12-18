import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {resolve} from 'node:path'
import {randomUUID} from 'node:crypto'
import type {ExecArgs} from '@medusajs/framework/types'
import {createCustomersWorkflow,createRegionsWorkflow,createSalesChannelsWorkflow,createOrderWorkflow} from '@medusajs/medusa/core-flows'
import {applyReceipt} from './sync-sandbox-capture'

export default async function({container}:ExecArgs){
 const db=new URL(process.env.DATABASE_URL||'')
 const catalog=new URL(process.env.CUSTOMER_DATABASE_URL||'')
 assert.ok(process.env.CI==='true'&&process.env.STACK_CI_TEST==='true'&&!process.env.RAILWAY_ENVIRONMENT_ID)
 for(const url of [db,catalog])assert.ok(url.hostname==='127.0.0.1'&&url.username==='ci'&&!url.search)
 assert.ok(db.pathname==='/wearable_medusa'&&catalog.pathname==='/wearable_catalog'&&catalog.port===db.port)
 const root=createRequire(resolve(process.cwd(),'../../package.json'))
 const {Pool}=root('pg')
 const {bindOrder,syncCapture}=root('./src/order-payment.mjs')
 const {beginPayment,reconcile}=root('./src/provider-payments.mjs')
 const pool=new Pool({connectionString:catalog.href})
 try{
  const run='test-'+randomUUID()
  const {result:[customer]}=await createCustomersWorkflow(container).run({input:{customersData:[{email:run+'@example.invalid'}]}})
  const {result:[channel]}=await createSalesChannelsWorkflow(container).run({input:{salesChannelsData:[{name:run}]}})
  const {result:[region]}=await createRegionsWorkflow(container).run({input:{regions:[{name:run,currency_code:'usd'}]}})
  const {result:order}=await createOrderWorkflow(container).run({input:{
   region_id:region.id,sales_channel_id:channel.id,customer_id:customer.id,currency_code:'usd',status:'pending',
   items:[{title:'Synthetic settlement fixture',quantity:1,unit_price:12.34}]
  }})
  const fixture={id:order.id,number:order.display_id,currency:'usd',total:12.34,status:'pending',payment:'not_paid',fulfillment:'not_fulfilled'}
  let observed:{state:string,capture?:string,refunded?:number}={state:'authorized'}
  const gateway={methods:['stripe'],manualCapture:true,start:async()=>({remote:'pi_'+run}),inspect:async()=>observed}
  const [one,two]=await Promise.all([bindOrder(pool,customer.id,fixture,gateway),bindOrder(pool,customer.id,fixture,gateway)])
  assert.equal(one.id,two.id)
  await beginPayment(pool,gateway,{id:one.id,customerId:customer.id,provider:'stripe'})
  const apply=applyReceipt(container)
  await assert.rejects(syncCapture(pool,gateway,one.id,apply),/eligible/)
  const receipt={orderId:order.id,customerId:customer.id,number:order.display_id,amount:1234,currency:'usd',marker:'sandbox_'+one.id,phase:'authorization',previous:0,refunded:0}
  await reconcile(pool,gateway,one.id)
  await syncCapture(pool,gateway,one.id,apply)
  await apply(receipt)
  observed={state:'paid',capture:'ch_'+run}
  await reconcile(pool,gateway,one.id)
  await assert.rejects(syncCapture(pool,{...gateway,inspect:async()=>({state:'pending'})},one.id,apply),/mismatch/)
  await assert.rejects(syncCapture(pool,gateway,one.id,async(receipt:Parameters<typeof apply>[0])=>{
   await apply(receipt)
   throw Error('Synthetic lost acknowledgement')
  }),/lost acknowledgement/)
  const outcomes=await Promise.all([syncCapture(pool,gateway,one.id,apply),syncCapture(pool,gateway,one.id,apply)])
  assert.deepEqual(outcomes.sort(),['duplicate','synchronized'])
  for(const [previous,refunded] of [[0,234],[234,1234]]){
   const refund={...receipt,phase:'refund',previous,refunded}
   observed={...observed,state:refunded===1234?'refunded':'paid',refunded}
   await reconcile(pool,gateway,one.id)
   await assert.rejects(syncCapture(pool,gateway,one.id,async(value:typeof refund)=>{
    await apply(value)
    throw Error('Synthetic lost refund acknowledgement')
   }),/lost refund acknowledgement/)
   assert.equal(await syncCapture(pool,gateway,one.id,apply),'synchronized')
   await apply(refund)
  }
  const {result:voidOrders}=await createOrderWorkflow(container).run({input:{
   region_id:region.id,sales_channel_id:channel.id,customer_id:customer.id,currency_code:'usd',status:'pending',
   items:[{title:'Synthetic void fixture',quantity:1,unit_price:12.34}]
  }})
  const second={...receipt,orderId:voidOrders.id,number:voidOrders.display_id,marker:'sandbox_'+randomUUID()}
  await apply(second)
  await apply({...second,phase:'void'})
  await apply({...second,phase:'void'})
  await assert.rejects(apply({...second,phase:'capture'}))
  const {result:late}=await createOrderWorkflow(container).run({input:{
   region_id:region.id,sales_channel_id:channel.id,customer_id:customer.id,currency_code:'usd',status:'pending',
   items:[{title:'Late refund fixture',quantity:1,unit_price:12.34}]
  }})
  const lateGateway={...gateway,start:async()=>({remote:'pi_late_'+run}),
   inspect:async()=>({state:'refunded',capture:'ch_late_'+run,refunded:1234})}
  const latePayment=await bindOrder(pool,customer.id,{...fixture,id:late.id,number:late.display_id},lateGateway)
  await beginPayment(pool,lateGateway,{id:latePayment.id,customerId:customer.id,provider:'stripe'})
  await reconcile(pool,lateGateway,latePayment.id)
  assert.equal(await syncCapture(pool,lateGateway,latePayment.id,apply),'synchronized')
  assert.equal(await syncCapture(pool,lateGateway,latePayment.id,apply),'duplicate')
  console.log('Verified refund arriving before capture notification')
  const credits=await pool.query('SELECT amount FROM sandbox_credit_notes WHERE payment_id=$1 ORDER BY cumulative',[one.id])
  assert.deepEqual(credits.rows.map((r:{amount:number})=>r.amount),[234,1000])
  const snapshot=await pool.query('SELECT captured_lines FROM sandbox_payments WHERE id=$1',[one.id])
  assert.equal(snapshot.rows[0].captured_lines[0].amount,1234)
  const {transaction,initializeDraftSchema}=root('./src/postgres-drafts.mjs')
  await initializeDraftSchema(pool)
  const {manualSettings,saveManual,chooseManual}=root('./src/manual-methods.mjs')
  const {manualReceipts,syncManualReceipt}=root('./src/manual-receipts.mjs')
  const {result:manual}=await createOrderWorkflow(container).run({input:{
   region_id:region.id,sales_channel_id:channel.id,customer_id:customer.id,currency_code:'usd',status:'pending',
   items:[{title:'Receipt fixture',quantity:1,unit_price:12.34}]
  }})
  const initial=await manualSettings(pool)
  const settings=await transaction(pool,(c:unknown)=>saveManual(c,{revision:initial.revision,
   methods:initial.methods.map((m:{id:string})=>m.id==='bank'?{...m,enabled:true,instructions:'Synthetic only'}:m)}))
  try{
   await chooseManual(pool,customer.id,{...fixture,id:manual.id,number:manual.display_id},'bank',settings.revision)
   const data={action:'receipt',order:manual.display_id,amount:1234,reference:'test_'+randomUUID()}
   const [{id}]=await manualReceipts(pool,transaction,'maker',data)
   const record=()=>syncManualReceipt(pool,transaction,id,apply)
   await assert.rejects(record())
   const review={...data,action:'approveReceipt',confirm:true,id}
   await assert.rejects(manualReceipts(pool,transaction,'maker',review))
   await assert.rejects(manualReceipts(pool,transaction,'reviewer',{...review,amount:1200}))
   await manualReceipts(pool,transaction,'reviewer',review)
   assert.deepEqual((await Promise.all([record(),record()])).sort(),['duplicate','recorded'])
   console.log('Verified independent manual receipt approval and one native capture')
  }finally{
   await transaction(pool,(c:unknown)=>saveManual(c,{revision:settings.revision,methods:initial.methods}))
  }
  console.log('Verified authorization, partial and full refunds, void and replay')
  console.log('Verified single native Medusa capture and no fulfillment after synthetic provider evidence, lost acknowledgement and replay')
 }finally{await pool.end()}
}
