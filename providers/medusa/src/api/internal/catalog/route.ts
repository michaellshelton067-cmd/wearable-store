import type { MedusaRequest, MedusaResponse } from '@medusajs/framework/http'
import { ContainerRegistrationKeys } from '@medusajs/framework/utils'
import { authorized, expected } from '../../../internal-read'
export async function GET(req: MedusaRequest,res: MedusaResponse) {
 res.setHeader('Cache-Control','no-store')
 res.setHeader('X-Robots-Tag','noindex, nofollow')
 if(!authorized(req.headers.authorization))return res.status(401).json({error:'Unauthorized'})
 try {
  const query=req.scope.resolve(ContainerRegistrationKeys.QUERY)
  const {data}=await query.graph({entity:'product',fields:['id','handle','status','variants.sku'],filters:{status:'draft'}})
  const skus=data.filter(p=>p.handle?.startsWith('draft-or5-')).flatMap(p=>(p.variants??[]).map((v:{sku?:unknown}|null)=>v?.sku).filter((sku:unknown):sku is string=>typeof sku==='string'))
  const distinct=new Set(skus)
  const matched=[...distinct].filter(s=>expected.has(s)).length
  return res.json({status:'ready',matched_variants:matched,expected_variants:expected.size,duplicate_variants:skus.length-distinct.size,unexpected_variants:[...distinct].filter(s=>!expected.has(s)).length,product_groups:data.filter(p=>p.handle?.startsWith('draft-or5-')).length,checkout_available:false})
 } catch {return res.status(503).json({error:'Catalog unavailable'})}
}
