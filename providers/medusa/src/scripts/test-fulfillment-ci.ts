import type { ExecArgs } from '@medusajs/framework/types'
import { ContainerRegistrationKeys, Modules } from '@medusajs/framework/utils'
import { createShippingProfilesWorkflow, createLocationFulfillmentSetWorkflow, createServiceZonesWorkflow, createShippingOptionsWorkflow, updateProductsWorkflow, createOrderWorkflow, createReservationsWorkflow, createOrderFulfillmentWorkflow, createOrderShipmentWorkflow, markOrderFulfillmentAsDeliveredWorkflow, cancelOrderWorkflow } from '@medusajs/medusa/core-flows'
import assert from 'node:assert/strict'

export default async function ({container}:ExecArgs) {
 const db=new URL(process.env.DATABASE_URL||'')
 if(process.env.FULFILLMENT_CI_TEST!=='true'||process.env.CI!=='true'||db.hostname!=='127.0.0.1'||db.username!=='ci'||db.pathname!=='/wearable_medusa'||process.env.RAILWAY_ENVIRONMENT_ID)throw Error('Disposable CI database required')
 const query=container.resolve(ContainerRegistrationKeys.QUERY)
 const link=container.resolve(ContainerRegistrationKeys.LINK)
 const {data:variants}=await query.graph({entity:'product_variant',fields:['id','sku','product_id'],filters:{sku:'OR5-GOLD-6'}})
 const {data:locations}=await query.graph({entity:'stock_location',fields:['id'],filters:{name:'Disposable CI stock location'}})
 const {data:regions}=await query.graph({entity:'region',fields:['id'],filters:{name:'Disposable CI region'}})
 const {data:channels}=await query.graph({entity:'sales_channel',fields:['id'],filters:{name:'Disposable CI channel'}})
 const {data:items}=await query.graph({entity:'inventory_item',fields:['id'],filters:{sku:'OR5-GOLD-6'}})
 for(const rows of [variants,locations,regions,channels,items])assert.equal(rows.length,1)
 const variant=variants[0],location=locations[0].id,item=items[0].id
 const inventory=async()=> (await query.graph({entity:'inventory_level',fields:['stocked_quantity','reserved_quantity'],filters:{inventory_item_id:item,location_id:location}})).data
 const checkStock=async(stock:number,reserved:number)=>{const rows=await inventory();assert.equal(rows.length,1);assert.equal(Number(rows[0].stocked_quantity),stock);assert.equal(Number(rows[0].reserved_quantity),reserved)}
 await checkStock(3,0)
 await link.create({[Modules.STOCK_LOCATION]:{stock_location_id:location},[Modules.FULFILLMENT]:{fulfillment_provider_id:'manual_manual'}})
 const {result:profiles}=await createShippingProfilesWorkflow(container).run({input:{data:[{name:'Disposable CI shipping profile',type:'default'}]}})
 const profile=profiles[0].id
 await createLocationFulfillmentSetWorkflow(container).run({input:{location_id:location,fulfillment_set_data:{name:'Disposable CI fulfillment set',type:'shipping'}}})
 const {data:sets}=await query.graph({entity:'fulfillment_set',fields:['id'],filters:{name:'Disposable CI fulfillment set'}})
 assert.equal(sets.length,1)
 const {result:zones}=await createServiceZonesWorkflow(container).run({input:{data:[{name:'Disposable CI US zone',fulfillment_set_id:sets[0].id,geo_zones:[{type:'country',country_code:'us'}]}]}})
 const {result:options}=await createShippingOptionsWorkflow(container).run({input:[{name:'Disposable CI manual shipping',service_zone_id:zones[0].id,shipping_profile_id:profile,provider_id:'manual_manual',type:{label:'Fixture',description:'No real shipment',code:'fixture'},price_type:'flat',prices:[{amount:0,currency_code:'usd'}]}]})
 const shipping=options[0].id
 await updateProductsWorkflow(container).run({input:{selector:{id:variant.product_id},update:{status:'published',shipping_profile_id:profile}}})
 try {
  const {result:order}=await createOrderWorkflow(container).run({input:{region_id:regions[0].id,sales_channel_id:channels[0].id,currency_code:'usd',status:'pending',items:[{variant_id:variant.id,quantity:2,title:'Disposable split fulfillment fixture',unit_price:12.34}],shipping_address:{first_name:'Test',last_name:'Fixture',address_1:'1 Test Street',city:'Test City',country_code:'us',postal_code:'00000'},metadata:{fixture:true}}})
  const {data:orders}=await query.graph({entity:'order',fields:['id','items.id','items.quantity'],filters:{id:order.id}})
  const saved=orders[0] as unknown as {items:{id:string,quantity:number}[]}
  assert.equal(saved.items.length,1);assert.equal(Number(saved.items[0].quantity),2)
  const line=saved.items[0].id
  await createReservationsWorkflow(container).run({input:{reservations:[{inventory_item_id:item,location_id:location,quantity:2,line_item_id:line}]}})
  await checkStock(3,2)
  const fulfill=async(quantity:number)=>createOrderFulfillmentWorkflow(container).run({input:{order_id:order.id,location_id:location,shipping_option_id:shipping,items:[{id:line,quantity}],no_notification:true}})
  const {result:first}=await fulfill(1)
  await checkStock(2,1)
  await assert.rejects(()=>fulfill(2))
  await checkStock(2,1)
  await assert.rejects(()=>cancelOrderWorkflow(container).run({input:{order_id:order.id}}))
  const {result:second}=await fulfill(1)
  assert.notEqual(first.id,second.id)
  await checkStock(1,0)
  for(const [i,id] of [first.id,second.id].entries()){
   const tracking='CI-FIXTURE-'+(i+1)
   await createOrderShipmentWorkflow(container).run({input:{order_id:order.id,fulfillment_id:id,items:[{id:line,quantity:1}],labels:[{tracking_number:tracking,tracking_url:'https://example.invalid/track/'+tracking,label_url:'https://example.invalid/label/'+tracking}],no_notification:true}})
   const read=async()=> (await query.graph({entity:'fulfillment',fields:['id','shipped_at','delivered_at','labels.tracking_number'],filters:{id}})).data
   const shipped=await read()
   assert.equal(shipped.length,1);assert.ok(shipped[0].shipped_at)
   const record=shipped[0] as unknown as {labels:{tracking_number:string}[]}
   assert.equal(record.labels[0].tracking_number,tracking)
   await markOrderFulfillmentAsDeliveredWorkflow(container).run({input:{orderId:order.id,fulfillmentId:id,no_notification:true}})
   assert.ok((await read())[0].delivered_at)
  }
  await checkStock(1,0)
  console.log('Verified split fulfillment, stock deduction, excessive quantity rejection, cancellation guard, fixture tracking and delivery')
 } finally {
  await updateProductsWorkflow(container).run({input:{selector:{id:variant.product_id},update:{status:'draft'}}})
 }
}
