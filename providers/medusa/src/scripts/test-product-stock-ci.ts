import type {ExecArgs} from '@medusajs/framework/types'
import {ContainerRegistrationKeys} from '@medusajs/framework/utils'
import {updateInventoryLevelsWorkflow,createReservationsWorkflow,deleteReservationsWorkflow} from '@medusajs/medusa/core-flows'
import assert from 'node:assert/strict'

export default async function({container}:ExecArgs){
  const db=new URL(process.env.DATABASE_URL||'')
  assert.ok(process.env.CI==='true'&&process.env.STACK_CI_TEST==='true'&&!process.env.RAILWAY_ENVIRONMENT_ID)
  assert.ok(db.hostname==='127.0.0.1'&&db.pathname==='/wearable_medusa'&&db.username==='ci')
  const query=container.resolve(ContainerRegistrationKeys.QUERY)
  const {data:items}=await query.graph({entity:'inventory_item',fields:['id'],filters:{sku:'OR5-GOLD-6'}})
  assert.equal(items.length,1)
  const inventory_item_id=items[0].id
  const read=async()=>{
    const {data}=await query.graph({entity:'inventory_level',fields:['id','location_id','stocked_quantity','reserved_quantity'],filters:{inventory_item_id}})
    assert.equal(data.length,1)
    return data[0]
  }
  const {id,location_id,stocked_quantity,reserved_quantity}=await read()
  assert.equal(Number(stocked_quantity),0)
  assert.equal(Number(reserved_quantity),0)
  const edit=(stocked_quantity:number)=>updateInventoryLevelsWorkflow(container).run({
    input:{updates:[{id,inventory_item_id,location_id,stocked_quantity}]}})
  await edit(2)
  try{
    const [reserve,change]=await Promise.allSettled([
      createReservationsWorkflow(container).run({input:{reservations:[{inventory_item_id,location_id,quantity:1}]}}),
      edit(3)
    ])
    if(reserve.status==='rejected')throw reserve.reason
    const ids=reserve.value.result.map(r=>r.id)
    try{
      assert.equal(change.status,'fulfilled')
      const snapshot=await read()
      assert.equal(Number(snapshot.stocked_quantity),3)
      assert.equal(Number(snapshot.reserved_quantity),1)
    } finally {
      await deleteReservationsWorkflow(container).run({input:{ids}})
    }
    assert.equal(Number((await read()).reserved_quantity),0)
    await deleteReservationsWorkflow(container).run({input:{ids}}).catch(()=>{})
    const final=await read()
    assert.equal(Number(final.stocked_quantity),3)
    assert.equal(Number(final.reserved_quantity),0)
  }finally{if(Number((await read()).reserved_quantity)===0)await edit(0)}
  assert.equal(Number((await read()).stocked_quantity),0)
  console.log('Verified native reservation race, cancellation replay and restoration')
}
