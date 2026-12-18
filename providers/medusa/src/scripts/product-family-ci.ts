import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {resolve} from 'node:path'
import type {ExecArgs} from '@medusajs/framework/types'
import {ContainerRegistrationKeys} from '@medusajs/framework/utils'
import {createProductsWorkflow,createInventoryLevelsWorkflow} from '@medusajs/medusa/core-flows'

export default async function({container}:ExecArgs){
  const url=new URL(process.env.DATABASE_URL||'')
  assert.ok(process.env.CI==='true'&&process.env.STACK_CI_TEST==='true'&&!process.env.RAILWAY_ENVIRONMENT_ID)
  assert.ok(url.hostname==='127.0.0.1'&&url.username==='ci'&&url.pathname==='/wearable_medusa'&&!url.search)
  url.pathname='/wearable_product_ci'
  const {Client}=createRequire(resolve(process.cwd(),'../../package.json'))('pg')
  const db=new Client({connectionString:url.href})
  await db.connect()
  try{
    assert.equal((await db.query("SELECT 1 FROM pg_database WHERE datname='wearable_medusa_preprod05'")).rowCount,1)
    const query=container.resolve(ContainerRegistrationKeys.QUERY)
    const handle='private-ci-mountain-tea'
    const weights=['50g','100g']
    const variants=weights.map((Weight,i)=>({sku:'LEAF-'+Weight,title:Weight,options:{Weight},
      manage_inventory:true,allow_backorder:false,prices:[{currency_code:'usd',amount:8+i*4}]}))
    const find=async()=> (await query.graph({entity:'product',fields:['id','status','variants.id','variants.sku'],filters:{handle}})).data[0]
    let p=await find()
    if(!p){
      await createProductsWorkflow(container).run({input:{products:[{title:'Mountain tea',handle,status:'draft',
        options:[{title:'Weight',values:weights}],variants,sales_channels:[]}]}})
      p=await find()
    }
    assert.equal(p.status,'draft')
    const {data:[location]}=await query.graph({entity:'stock_location',fields:['id'],filters:{name:'Disposable CI stock location'}})
    await db.query('BEGIN')
    await db.query('INSERT INTO wearable_draft.product_identity(product_id,legacy_key) VALUES($1,$2) ON CONFLICT DO NOTHING',[p.id,handle])
    for(const v of variants){
      const variant=p.variants?.find((r:{sku?:string|null}|null)=>r?.sku===v.sku)
      assert.ok(variant?.id)
      const {data:[item]}=await query.graph({entity:'inventory_item',fields:['id'],filters:{sku:v.sku}})
      const {data:levels}=await query.graph({entity:'inventory_level',fields:['id'],filters:{inventory_item_id:item.id}})
      if(!levels.length)await createInventoryLevelsWorkflow(container).run({input:{inventory_levels:[
        {inventory_item_id:item.id,location_id:location.id,stocked_quantity:4}]}})
      await db.query('INSERT INTO wearable_draft.variant_identity(variant_id,product_id,sku) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
        [variant.id,p.id,v.sku])
    }
    await db.query('COMMIT')
    console.log('Mapped private tea family, native prices and levels')
  }finally{await db.end()}
}
