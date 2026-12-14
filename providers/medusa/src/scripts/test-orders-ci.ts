import type { ExecArgs } from '@medusajs/framework/types'
import { ContainerRegistrationKeys } from '@medusajs/framework/utils'
import { createOrderWorkflow, cancelOrderWorkflow, createReservationsWorkflow, updateProductsWorkflow } from '@medusajs/medusa/core-flows'
import assert from 'node:assert/strict'

export default async function ({container}:ExecArgs) {
 const db=new URL(process.env.DATABASE_URL||'')
 if(process.env.ORDER_CI_TEST!=='true'||process.env.CI!=='true'||db.hostname!=='127.0.0.1'||db.username!=='ci'||db.pathname!=='/wearable_medusa'||process.env.RAILWAY_ENVIRONMENT_ID)throw Error('Disposable CI database required')
 const query=container.resolve(ContainerRegistrationKeys.QUERY)
 const {data:variants}=await query.graph({entity:'product_variant',fields:['id','sku','product_id'],filters:{sku:'OR5-GOLD-6'}})
 assert.equal(variants.length,1)
 const variant=variants[0]
 const {data:regions}=await query.graph({entity:'region',fields:['id'],filters:{name:'Disposable CI region'}})
 const {data:channels}=await query.graph({entity:'sales_channel',fields:['id'],filters:{name:'Disposable CI channel'}})
 const {data:locations}=await query.graph({entity:'stock_location',fields:['id'],filters:{name:'Disposable CI stock location'}})
 const {data:items}=await query.graph({entity:'inventory_item',fields:['id'],filters:{sku:variant.sku}})
 assert.equal(regions.length,1);assert.equal(channels.length,1);assert.equal(locations.length,1);assert.equal(items.length,1)
 const location=locations[0].id,item=items[0].id
 const levels=async()=> (await query.graph({entity:'inventory_level',fields:['id','stocked_quantity','reserved_quantity'],filters:{inventory_item_id:item,location_id:location}})).data
 const before=await levels()
 assert.equal(before.length,1);assert.equal(Number(before[0].stocked_quantity),3);assert.equal(Number(before[0].reserved_quantity),0)
 // This product is made visible only inside the disposable test database.
 await updateProductsWorkflow(container).run({input:{selector:{id:variant.product_id},update:{status:'published'}}})
 try {
  const {result:order}=await createOrderWorkflow(container).run({input:{region_id:regions[0].id,sales_channel_id:channels[0].id,currency_code:'usd',status:'pending',items:[{variant_id:variant.id,quantity:1,title:'Disposable order fixture',unit_price:12.34}],metadata:{fixture:true}}})
  const read=async()=> (await query.graph({entity:'order',fields:['id','status','currency_code','items.id','items.quantity','items.unit_price','items.variant_id'],filters:{id:order.id}})).data
  const saved=await read()
  assert.equal(saved.length,1)
  const persisted=saved[0] as unknown as {status:string,currency_code:string,items:{id:string,quantity:number,unit_price:number,variant_id:string}[]}
  assert.equal(persisted.status,'pending');assert.equal(persisted.currency_code,'usd')
  assert.equal(persisted.items.length,1);assert.equal(Number(persisted.items[0].quantity),1);assert.equal(Number(persisted.items[0].unit_price),12.34);assert.equal(persisted.items[0].variant_id,variant.id)
  await createReservationsWorkflow(container).run({input:{reservations:[{inventory_item_id:item,location_id:location,quantity:1,line_item_id:persisted.items[0].id}]}})
  const reserved=await levels()
  assert.equal(Number(reserved[0].reserved_quantity),1)
  assert.equal(Number(reserved[0].stocked_quantity),3)
  await cancelOrderWorkflow(container).run({input:{order_id:order.id}})
  assert.equal((await read())[0].status,'canceled')
  const released=await levels()
  assert.equal(Number(released[0].reserved_quantity),0)
  assert.equal(Number(released[0].stocked_quantity),3)
  await assert.rejects(()=>cancelOrderWorkflow(container).run({input:{order_id:order.id}}))
  console.log('Verified native order creation, persisted USD line, inventory reservation, cancellation, release and repeated cancellation rejection')
 } finally {
  await updateProductsWorkflow(container).run({input:{selector:{id:variant.product_id},update:{status:'draft'}}})
 }
}
