import type {ExecArgs} from '@medusajs/framework/types'
import {ContainerRegistrationKeys} from '@medusajs/framework/utils'
import {createOrderPaymentCollectionWorkflow,markPaymentCollectionAsPaid} from '@medusajs/medusa/core-flows'
import {createRequire} from 'node:module'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'

type Receipt={orderId:string,customerId:string,number:number,amount:number,currency:string,marker:string}
type Collection={id:string,status:string,amount:number,currency_code:string,payments:{captures:{amount:number,created_by:string}[]}[]}
type Order={id:string,display_id:number,customer_id:string,total:number,status:string,currency_code:string,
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
  const read=async()=>{
   const {data}=await query.graph({entity:'order',fields:['id','display_id','customer_id','status','total','currency_code','fulfillments.id',
    'payment_collections.id','payment_collections.amount','payment_collections.status','payment_collections.currency_code',
    'payment_collections.payments.captures.amount','payment_collections.payments.captures.created_by'],filters:{id:receipt.orderId}})
   const order=data[0] as unknown as Order
   assert.ok(data.length===1&&order.id===receipt.orderId&&order.customer_id===receipt.customerId&&order.display_id===receipt.number)
   assert.ok(order.status==='pending'&&!order.fulfillments?.length&&order.currency_code==='usd'&&receipt.currency==='usd')
   assert.ok(Number(order.total)===receipt.amount/100&&order.payment_collections.length<=1)
   return order.payment_collections[0]
  }
  let collection=await read()
  if(!collection){
   await createOrderPaymentCollectionWorkflow(container).run({input:{order_id:receipt.orderId,amount:receipt.amount/100}})
   collection=await read()
  }
  assert.ok(collection&&collection.currency_code==='usd'&&Number(collection.amount)===receipt.amount/100)
  if(collection.status==='not_paid'&&!collection.payments.length){
   await markPaymentCollectionAsPaid(container).run({input:{order_id:receipt.orderId,payment_collection_id:collection.id,captured_by:receipt.marker}})
   collection=await read()
  }
  const captures=collection.payments.flatMap(payment=>payment.captures)
  assert.ok(collection.status==='completed'&&captures.length===1&&captures[0].created_by===receipt.marker&&Number(captures[0].amount)===receipt.amount/100)
 }
}
