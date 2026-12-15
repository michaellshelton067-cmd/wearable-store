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
  const gateway={methods:['stripe'],start:async()=>({remote:'pi_'+run}),inspect:async()=>({state:'paid',capture:'ch_'+run})}
  const [one,two]=await Promise.all([bindOrder(pool,customer.id,fixture,gateway),bindOrder(pool,customer.id,fixture,gateway)])
  assert.equal(one.id,two.id)
  await beginPayment(pool,gateway,{id:one.id,customerId:customer.id,provider:'stripe'})
  const apply=applyReceipt(container)
  await assert.rejects(syncCapture(pool,gateway,one.id,apply),/eligible/)
  await reconcile(pool,gateway,one.id)
  await assert.rejects(syncCapture(pool,{...gateway,inspect:async()=>({state:'pending'})},one.id,apply),/mismatch/)
  await assert.rejects(syncCapture(pool,gateway,one.id,async(receipt:Parameters<typeof apply>[0])=>{
   await apply(receipt)
   throw Error('Synthetic lost acknowledgement')
  }),/lost acknowledgement/)
  const outcomes=await Promise.all([syncCapture(pool,gateway,one.id,apply),syncCapture(pool,gateway,one.id,apply)])
  assert.deepEqual(outcomes.sort(),['duplicate','synchronized'])
  console.log('Verified single native Medusa capture and no fulfillment after synthetic provider evidence, lost acknowledgement and replay')
 }finally{await pool.end()}
}
