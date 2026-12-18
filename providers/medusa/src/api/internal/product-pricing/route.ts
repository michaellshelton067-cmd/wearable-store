import type { MedusaRequest,MedusaResponse } from '@medusajs/framework/http'
import { ContainerRegistrationKeys } from '@medusajs/framework/utils'
import {authorized} from '../../../internal-read'

export async function GET(req:MedusaRequest,res:MedusaResponse){
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Robots-Tag','noindex, nofollow')
  if(!authorized(req.headers.authorization))return res.status(401).json({error:'Unauthorized'})
  const id=req.query.id
  if(typeof id!=='string'||!/^prod_[A-Za-z0-9]+$/.test(id))return res.status(400).json({error:'Invalid product'})
  try {
    const query=req.scope.resolve(ContainerRegistrationKeys.QUERY)
    const [products,regions,lists]=await Promise.all([
      query.graph({entity:'product',fields:['id','variants.id','variants.sku','variants.prices.id',
        'variants.prices.amount','variants.prices.currency_code','variants.prices.price_list_id',
        'variants.prices.rules','variants.prices.min_quantity','variants.prices.max_quantity'],filters:{id}}),
      query.graph({entity:'region',fields:['id','name','currency_code']}),
      query.graph({entity:'price_list',fields:['id','title','status','starts_at','ends_at']})
    ])
    if(products.data.length!==1)throw Error('Missing product')
    return res.json({id,variants:products.data[0].variants,regions:regions.data,lists:lists.data})
  }catch{return res.status(503).json({error:'Pricing unavailable'})}
}
