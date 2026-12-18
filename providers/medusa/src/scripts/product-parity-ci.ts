import type {ExecArgs} from '@medusajs/framework/types'
import {ContainerRegistrationKeys} from '@medusajs/framework/utils'
import {updateProductVariantsWorkflow} from '@medusajs/medusa/core-flows'
import {createRequire} from 'node:module'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'

export default async function({container}:ExecArgs){
  const db=new URL(process.env.DATABASE_URL||'')
  assert.ok(process.env.CI==='true'&&process.env.STACK_CI_TEST==='true'&&!process.env.RAILWAY_ENVIRONMENT_ID)
  assert.ok(db.hostname==='127.0.0.1'&&db.pathname==='/wearable_medusa'&&db.username==='ci'&&!db.search)
  const {Client}=createRequire(resolve(process.cwd(),'../../package.json'))('pg')
  db.pathname='/wearable_product_ci'
  const client=new Client({connectionString:db.href})
  await client.connect()
  try{
    assert.equal((await client.query("SELECT 1 FROM pg_database WHERE datname='wearable_medusa_preprod05'")).rowCount,1)
    const {rows}=await client.query(`SELECT i.variant_id AS id,i.product_id,i.sku,
      coalesce(v.retail_price_cents,v.reference_price_cents) AS amount
      FROM wearable_draft.variant_identity i JOIN wearable_draft.variants v USING(sku)`)
    assert.equal(rows.length,48)
    const query=container.resolve(ContainerRegistrationKeys.QUERY)
    const read=async()=> (await query.graph({entity:'product_variant',fields:['id','product_id','sku','prices.amount','prices.currency_code'],
      filters:{id:rows.map((r:{id:string})=>r.id)}})).data
    const before=await read()
    for(const r of rows){
      const match=before.find(v=>v.id===r.id)
      assert.ok(match&&match.sku===r.sku&&match.product_id===r.product_id)
      assert.ok(Number.isSafeInteger(r.amount)&&r.amount>0)
    }
    await updateProductVariantsWorkflow(container).run({input:{product_variants:rows.map((r:{id:string,amount:number})=>
      ({id:r.id,prices:[{currency_code:'usd',amount:r.amount/100}]}))}})
    const after=await read()
    for(const r of rows){
      const prices=after.find(v=>v.id===r.id)?.prices
      assert.equal(prices?.length,1)
      assert.equal(Number(prices[0].amount),r.amount/100)
    }
    console.log('Verified all mapped native fixture prices')
  }finally{await client.end()}
}
