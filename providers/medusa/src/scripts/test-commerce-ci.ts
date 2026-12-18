import type { ExecArgs } from '@medusajs/framework/types'
import { ContainerRegistrationKeys } from '@medusajs/framework/utils'
import { updateProductVariantsWorkflow, createRegionsWorkflow, createSalesChannelsWorkflow, createCartWorkflow, addToCartWorkflow, updateInventoryLevelsWorkflow, linkSalesChannelsToStockLocationWorkflow, linkProductsToSalesChannelWorkflow, updateProductsWorkflow } from '@medusajs/medusa/core-flows'
import assert from 'node:assert/strict'
export default async function ({container}:ExecArgs) {
 const db=new URL(process.env.DATABASE_URL||'')
 if(process.env.COMMERCE_CI_TEST!=='true'||process.env.CI!=='true'||db.hostname!=='127.0.0.1'||db.username!=='ci'||db.pathname!=='/wearable_medusa'||process.env.RAILWAY_ENVIRONMENT_ID)throw Error('Disposable CI database required')
 const query=container.resolve(ContainerRegistrationKeys.QUERY)
 const {data}=await query.graph({entity:'product_variant',fields:['id','sku','product_id']})
 const variants=data as {id:string,sku:string,product_id:string}[]
 assert.equal(variants.length,48)
 assert.equal(new Set(variants.map(v=>v.sku)).size,48)
 const v=variants.find(v=>v.sku==='OR5-GOLD-6')!
 assert.ok(v)
 await updateProductVariantsWorkflow(container).run({input:{product_variants:variants.map(v=>({id:v.id,prices:[{currency_code:'usd',amount:12.34}]}))}})
 const {result:regions}=await createRegionsWorkflow(container).run({input:{regions:[{name:'Disposable CI region',currency_code:'usd',countries:['us']}]}})
 const {result:channels}=await createSalesChannelsWorkflow(container).run({input:{salesChannelsData:[{name:'Disposable CI channel'}]}})
 const region=regions[0].id,channel=channels[0].id
 const {data:locations}=await query.graph({entity:'stock_location',fields:['id','name'],filters:{name:'Disposable CI stock location'}})
 assert.equal(locations.length,1)
 const location=locations[0].id
 const {data:items}=await query.graph({entity:'inventory_item',fields:['id','sku'],filters:{sku:v.sku}})
 assert.equal(items.length,1)
 const {data:levels}=await query.graph({entity:'inventory_level',fields:['id','inventory_item_id','location_id'],filters:{inventory_item_id:items[0].id,location_id:location}})
 assert.equal(levels.length,1)
 await linkSalesChannelsToStockLocationWorkflow(container).run({input:{id:location,add:[channel]}})
 await linkProductsToSalesChannelWorkflow(container).run({input:{id:channel,add:[v.product_id]}})
 // The temporary fixture is published only inside the disposable database.
 await updateProductsWorkflow(container).run({input:{selector:{id:v.product_id},update:{status:'published'}}})
 try {
  await updateInventoryLevelsWorkflow(container).run({input:{updates:[{id:levels[0].id,inventory_item_id:items[0].id,location_id:location,stocked_quantity:3}]}})
  const {result:cart}=await createCartWorkflow(container).run({input:{region_id:region,sales_channel_id:channel}})
  await addToCartWorkflow(container).run({input:{cart_id:cart.id,items:[{variant_id:v.id,quantity:2}]}})
  const {data:carts}=await query.graph({entity:'cart',fields:['id','items.quantity','items.unit_price'],filters:{id:cart.id}})
  const persisted=carts[0] as unknown as {items:{quantity:number,unit_price:number}[]}
  assert.equal(persisted.items.length,1)
  assert.equal(Number(persisted.items[0].quantity),2)
  assert.equal(Number(persisted.items[0].unit_price),12.34)
  await assert.rejects(()=>addToCartWorkflow(container).run({input:{cart_id:cart.id,items:[{variant_id:v.id,quantity:2}]}}))
 } finally {
  await updateProductsWorkflow(container).run({input:{selector:{id:v.product_id},update:{status:'draft'}}})
 }
 console.log('Verified native Medusa prices, persisted cart, quantity guard and restored draft status in disposable CI')
}
