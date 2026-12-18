import type { ExecArgs } from '@medusajs/framework/types'
import { ContainerRegistrationKeys } from '@medusajs/framework/utils'
import { createStockLocationsWorkflow, createInventoryLevelsWorkflow, updateInventoryLevelsWorkflow } from '@medusajs/medusa/core-flows'
import assert from 'node:assert/strict'
export default async function ({container}:ExecArgs) {
 const db=new URL(process.env.DATABASE_URL||'')
 if(process.env.INVENTORY_CI_TEST!=='true'||process.env.CI!=='true'||db.hostname!=='127.0.0.1'||db.username!=='ci'||db.pathname!=='/wearable_medusa'||process.env.RAILWAY_ENVIRONMENT_ID)throw Error('Disposable CI database required')
 const query=container.resolve(ContainerRegistrationKeys.QUERY)
 const {data}=await query.graph({entity:'inventory_item',fields:['id','sku']})
 const items=data as {id:string,sku:string}[]
 const expected=new Set(['deep-rose','gold','stealth','brushed-silver','silver','black'].flatMap(f=>Array.from({length:8},(_,i)=>'OR5-'+f.toUpperCase()+'-'+(i+6))))
 assert.equal(items.length,48)
 assert.equal(new Set(items.map(i=>i.sku)).size,48)
 assert.ok(items.every(i=>expected.has(i.sku)))
 const {result:locations}=await createStockLocationsWorkflow(container).run({input:{locations:[{name:'Disposable CI stock location'}]}})
 assert.equal(locations.length,1)
 const location=locations[0].id
 const {result:levels}=await createInventoryLevelsWorkflow(container).run({input:{inventory_levels:items.map(i=>({inventory_item_id:i.id,location_id:location,stocked_quantity:0}))}})
 assert.equal(levels.length,48)
 assert.ok(levels.every(l=>Number(l.stocked_quantity)===0))
 const first=levels[0]
 const {result:updated}=await updateInventoryLevelsWorkflow(container).run({input:{updates:[{id:first.id,inventory_item_id:first.inventory_item_id,location_id:location,stocked_quantity:7}]}})
 assert.equal(Number(updated[0].stocked_quantity),7)
 const {result:reset}=await updateInventoryLevelsWorkflow(container).run({input:{updates:[{id:first.id,inventory_item_id:first.inventory_item_id,location_id:location,stocked_quantity:0}]}})
 assert.equal(Number(reset[0].stocked_quantity),0)
 console.log('Verified 48 inventory items, 48 zero-stock levels, native inventory update and reset in disposable CI')
}
