import type {ExecArgs} from '@medusajs/framework/types'
import {ContainerRegistrationKeys,Modules,PaymentCollectionStatus} from '@medusajs/framework/utils'
import {createOrderPaymentCollectionWorkflow,capturePaymentWorkflow,refundPaymentWorkflow} from '@medusajs/medusa/core-flows'
import {createRequire} from 'node:module'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'

type Receipt={phase:string,recoverCapture?:boolean,previous:number,refunded:number,orderId:string,customerId:string,number:number,amount:number,currency:string,marker:string}
type Collection={id:string,status:string,amount:number,currency_code:string,payment_sessions:{id:string,metadata?:{receipt?:string}}[],payments:{id:string,provider_id:string,payment_session_id:string,canceled_at?:string,refunds:{amount:number,idempotency_key:string}[],captures:{amount:number,created_by:string}[]}[]}
type Order={items:{id:string,total:number}[],id:string,display_id:number,customer_id:string,total:number,status:string,currency_code:string,
 payment_collections:Collection[],fulfillments:{id:string}[]}

export default async function ({container}:ExecArgs){
 const db=new URL(process.env.DATABASE_URL||'')
 const catalog=new URL(process.env.CUSTOMER_DATABASE_URL||'')
 assert.ok(process.env.CI==='true'&&process.env.STACK_CI_TEST==='true'&&!process.env.RAILWAY_ENVIRONMENT_ID)
 for(const url of [db,catalog])assert.ok(url.hostname==='127.0.0.1'&&url.username==='ci'&&!url.search)
 assert.ok(db.pathname==='/wearable_medusa'&&catalog.pathname==='/wearable_catalog'&&catalog.port===db.port)
 const id=process.env.SANDBOX_PAYMENT_ID
 assert.ok(process.env.SANDBOX_RECHECK_ORDERS==='true'?id===undefined:id&&/^[a-f0-9-]{36}$/.test(id))
 const root=createRequire(resolve(process.cwd(),'../../package.json'))
 const {runCaptureSync}=root('./scripts/sync-order-capture.mjs')
 const result=await runCaptureSync(id,applyReceipt(container))
 console.log('Sandbox capture sync:',result)
}

export function applyReceipt(container:ExecArgs['container']){
 const query=container.resolve(ContainerRegistrationKeys.QUERY)
 return async(receipt:Receipt)=>{
  let lines:{id:string,amount:number}[]=[]
  const read=async()=>{
   const {data}=await query.graph({entity:'order',fields:['id','display_id','customer_id','status','total','items.id','items.total','currency_code','fulfillments.id',
    'payment_collections.id','payment_collections.amount','payment_collections.status','payment_collections.currency_code',
    'payment_collections.payment_sessions.id','payment_collections.payment_sessions.metadata',
    'payment_collections.payments.id','payment_collections.payments.provider_id','payment_collections.payments.payment_session_id',
    'payment_collections.payments.canceled_at','payment_collections.payments.refunds.amount','payment_collections.payments.refunds.idempotency_key',
    'payment_collections.payments.captures.amount','payment_collections.payments.captures.created_by'],filters:{id:receipt.orderId}})
   const order=data[0] as unknown as Order
   assert.ok(data.length===1&&order.id===receipt.orderId&&order.customer_id===receipt.customerId&&order.display_id===receipt.number)
   assert.ok((order.status==='pending'||(receipt.phase==='refund'&&order.status==='completed'))&&(receipt.phase==='refund'||!order.fulfillments?.length)&&order.currency_code==='usd'&&receipt.currency==='usd')
   assert.ok(order.payment_collections.length<=1)
   const credited=receipt.phase==='refund'?order.payment_collections[0]?.payments[0]?.refunds.reduce(
    (sum,r)=>sum+Math.round(Number(r.amount)*100),0)??0:0
   assert.equal(Math.round(Number(order.total)*100)+credited,receipt.amount)
   lines=order.items.map(item=>({id:item.id,amount:Math.round(Number(item.total)*100)}))
    .filter(item=>typeof item.id==='string'&&Number.isSafeInteger(item.amount)&&item.amount>0)
   return order.payment_collections[0]
  }
  let collection=await read()
  const service=container.resolve(Modules.PAYMENT)
  const {phase,marker,amount,refunded,previous}=receipt
  const capture=phase==='capture'||(phase==='refund'&&receipt.recoverCapture)
  if(!collection){
   if(phase==='void')return
   assert.ok(capture||phase==='authorization')
   await createOrderPaymentCollectionWorkflow(container).run({input:{order_id:receipt.orderId,amount:amount/100}})
   collection=await read()
  }
  assert.ok(collection&&collection.currency_code==='usd'&&Number(collection.amount)===amount/100)
  const owned=(c:Collection)=>{
   assert.ok(c.payments.length===1)
   const p=c.payments[0]
   assert.equal(p.provider_id,'pp_system_default')
   assert.ok(c.payment_sessions.some(s=>s.id===p.payment_session_id&&s.metadata?.receipt===marker)||
    (p.captures.length===1&&p.captures[0].created_by===marker))
   return p
  }
  if(phase==='void'&&!collection.payments.length){
   assert.ok(!collection.payment_sessions.length||collection.payment_sessions.every(s=>s.metadata?.receipt===marker))
   if(collection.status!=='canceled')await service.updatePaymentCollections(collection.id,{status:PaymentCollectionStatus.CANCELED})
   assert.equal((await read()).status,'canceled')
   return
  }
  if(!collection.payments.length){
   assert.ok(phase==='authorization'||capture)
   assert.equal(collection.status,'not_paid')
   assert.ok(collection.payment_sessions.length<=1)
   const session=collection.payment_sessions[0]??await service.createPaymentSession(collection.id,{
    provider_id:'pp_system_default',currency_code:'usd',amount:amount/100,data:{},metadata:{receipt:marker}
   })
   assert.equal(session.metadata?.receipt,marker)
   await service.authorizePaymentSession(session.id,{})
   collection=await read()
  }
  let payment=owned(collection)
  if(phase==='void'){
   assert.equal(payment.captures.length,0)
   if(!payment.canceled_at)await service.cancelPayment(payment.id)
   if(collection.status!=='canceled')await service.updatePaymentCollections(collection.id,{status:PaymentCollectionStatus.CANCELED})
   collection=await read()
   assert.ok(collection.status==='canceled'&&owned(collection).canceled_at)
   return
  }
  assert.ok(!payment.canceled_at)
  if(phase==='authorization'){
   assert.ok(collection.status==='authorized'&&!payment.captures.length)
   return
  }
  if(!payment.captures.length&&capture){
   await capturePaymentWorkflow(container).run({input:{payment_id:payment.id,amount:amount/100,captured_by:marker}})
   collection=await read()
   payment=owned(collection)
  }
  assert.ok(payment.captures.length===1&&payment.captures[0].created_by===marker&&Number(payment.captures[0].amount)===amount/100)
  const total=()=>payment.refunds.reduce((sum,r)=>sum+Math.round(Number(r.amount)*100),0)
  if(phase==='capture'){
   assert.ok(collection.status==='completed'&&total()===0)
   return {lines}
  }
  assert.ok(phase==='refund'&&refunded>previous&&refunded<=amount)
  const key=marker+'_refund_'+refunded
  const matched=()=>payment.refunds.some(r=>r.idempotency_key===key&&Number(r.amount)===(refunded-previous)/100)
  if(!matched()){
   assert.equal(total(),previous)
   await refundPaymentWorkflow(container).run({input:{payment_id:payment.id,amount:(refunded-previous)/100,idempotency_key:key}})
   payment=owned(await read())
  }
  assert.ok(matched()&&total()===refunded)
 }
}
