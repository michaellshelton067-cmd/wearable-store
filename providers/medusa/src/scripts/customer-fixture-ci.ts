import type {ExecArgs} from '@medusajs/framework/types'
import {ContainerRegistrationKeys} from '@medusajs/framework/utils'
import {
  createApiKeysWorkflow, createSalesChannelsWorkflow, linkSalesChannelsToApiKeyWorkflow,
  createRegionsWorkflow, createOrderWorkflow
} from '@medusajs/medusa/core-flows'
import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

export default async function ({container}:ExecArgs) {
  const db=new URL(process.env.DATABASE_URL||'')
  if(process.env.CI!=='true'||process.env.STACK_CI_TEST!=='true'||db.hostname!=='127.0.0.1'||
    db.username!=='ci'||db.pathname!=='/wearable_medusa'||process.env.RAILWAY_ENVIRONMENT_ID)
    throw Error('Disposable CI database required')
  const run=process.env.ACCOUNT_FIXTURE_ID
  if(!run||!/^ci[a-f0-9]{16}$/.test(run))throw Error('Invalid fixture identifier')
  const query=container.resolve(ContainerRegistrationKeys.QUERY)
  if(process.env.ACCOUNT_FIXTURE_PHASE==='setup'){
    const {result:[channel]}=await createSalesChannelsWorkflow(container).run({input:{salesChannelsData:[{name:run}]}})
    const {result:[key]}=await createApiKeysWorkflow(container).run({input:{api_keys:[{type:'publishable',title:run,created_by:'ci'}]}})
    await linkSalesChannelsToApiKeyWorkflow(container).run({input:{id:key.id,add:[channel.id]}})
    writeFileSync(join(tmpdir(),run+'.key'),key.token,{mode:0o600,flag:'wx'})
    return
  }
  if(process.env.ACCOUNT_FIXTURE_PHASE!=='order')throw Error('Invalid fixture phase')
  const email=run+'@example.invalid'
  const {data:customers}=await query.graph({entity:'customer',fields:['id'],filters:{email}})
  const {data:channels}=await query.graph({entity:'sales_channel',fields:['id'],filters:{name:run}})
  assert.equal(customers.length,1)
  assert.equal(channels.length,1)
  const {result:[region]}=await createRegionsWorkflow(container).run({input:{regions:[{name:run,currency_code:'usd'}]}})
  await createOrderWorkflow(container).run({input:{
    region_id:region.id,sales_channel_id:channels[0].id,customer_id:customers[0].id,email,
    currency_code:'usd',status:'pending',items:[{title:'Disposable account fixture',quantity:1,unit_price:10}]
  }})
}
