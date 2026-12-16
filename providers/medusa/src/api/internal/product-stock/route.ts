import type { MedusaRequest,MedusaResponse } from '@medusajs/framework/http'
import { ContainerRegistrationKeys } from '@medusajs/framework/utils'
import {timingSafeEqual} from 'node:crypto'
import {updateInventoryLevelsWorkflow} from '@medusajs/medusa/core-flows'
import {authorized} from '../../../internal-read'

export async function GET(req:MedusaRequest,res:MedusaResponse){
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Robots-Tag','noindex, nofollow')
  if(!authorized(req.headers.authorization))return res.status(401).json({error:'Unauthorized'})
  const id=req.query.id
  if(typeof id!=='string'||!/^prod_[A-Za-z0-9]+$/.test(id))return res.status(400).json({error:'Invalid product'})
  try{
    const query=req.scope.resolve(ContainerRegistrationKeys.QUERY)
    const {data}=await query.graph({entity:'product_variant',fields:[
      'id','sku','allow_backorder','manage_inventory','inventory_items.inventory_item_id',
      'inventory_items.required_quantity'],filters:{product_id:id}})
    const ids=data.flatMap(v=>v.inventory_items?.map((i:{inventory_item_id?:string}|null)=>i?.inventory_item_id)||[]).filter((v):v is string=>!!v)
    const levels=ids.length?(await query.graph({entity:'inventory_level',fields:['id','updated_at','location_id',
      'inventory_item_id','stocked_quantity','reserved_quantity'],filters:{inventory_item_id:ids}})).data:[]
    return res.json({id,variants:data,levels})
  }catch{return res.status(503).json({error:'Inventory unavailable'})}
}

export async function POST(req:MedusaRequest,res:MedusaResponse){
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Robots-Tag','noindex, nofollow')
  const secret=process.env.MEDUSA_PRODUCT_DRAFT_TOKEN
  const supplied=Buffer.from(req.headers.authorization||'')
  const expected=Buffer.from('Bearer '+secret)
  if(!secret||!/^[a-f0-9]{64}$/.test(secret)||secret===process.env.MEDUSA_INTERNAL_READ_TOKEN||
    process.env.RAILWAY_PUBLIC_DOMAIN||process.env.RAILWAY_TCP_PROXY_DOMAIN||
    supplied.length!==expected.length||!timingSafeEqual(supplied,expected))return res.status(403).json({error:'Forbidden'})
  const {id,variant,location,before,after,reserved}=req.body as {
    id:string,variant:string,location:string,before:number,after:number,reserved:number
  }
  if(![id,variant,location].every(s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{1,96}$/.test(s))||
    ![before,after,reserved].every(v=>Number.isSafeInteger(v)&&v>=0&&v<=1000000000)||after<reserved)
    return res.status(422).json({error:'Invalid count'})
  try{
    const query=req.scope.resolve(ContainerRegistrationKeys.QUERY)
    const {data:[item]}=await query.graph({entity:'product_variant',
      fields:['id','product.status','inventory_items.inventory_item_id','manage_inventory'],filters:{id:variant,product_id:id}})
    if(!item?.manage_inventory||item.product?.status!=='draft'||item.inventory_items?.length!==1)throw Error()
    const inventory_item_id=item.inventory_items[0].inventory_item_id
    const read=async()=> (await query.graph({entity:'inventory_level',fields:['id','reserved_quantity','stocked_quantity'],
      filters:{inventory_item_id,location_id:location}})).data[0]
    const level=await read()
    if(!level||Number(level.reserved_quantity)!==reserved||Number(level.stocked_quantity)!==before)
      return res.status(409).json({error:'Inventory changed'})
    await updateInventoryLevelsWorkflow(req.scope).run({input:{updates:[
      {id:level.id,inventory_item_id,location_id:location,stocked_quantity:after}]}})
    const result=await read()
    if(Number(result.stocked_quantity)!==after||Number(result.reserved_quantity)>after)throw Error()
    return res.json({stocked:after,reserved:Number(result.reserved_quantity)})
  }catch{return res.status(503).json({error:'Recheck inventory'})}
}
