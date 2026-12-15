import type { MedusaRequest,MedusaResponse } from '@medusajs/framework/http'
import { ContainerRegistrationKeys } from '@medusajs/framework/utils'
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
