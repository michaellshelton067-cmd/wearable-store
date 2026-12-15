import type { MedusaRequest, MedusaResponse } from '@medusajs/framework/http'
import { ContainerRegistrationKeys } from '@medusajs/framework/utils'
import { createProductsWorkflow } from '@medusajs/medusa/core-flows'
import { timingSafeEqual } from 'node:crypto'

export async function POST(req: MedusaRequest, res: MedusaResponse) {
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Robots-Tag','noindex, nofollow')
  const secret=process.env.MEDUSA_PRODUCT_DRAFT_TOKEN
  const supplied=Buffer.from(req.headers.authorization || '')
  const expected=Buffer.from('Bearer '+secret)
  if(!secret || !/^[a-f0-9]{64}$/.test(secret) || secret===process.env.MEDUSA_INTERNAL_READ_TOKEN ||
     process.env.RAILWAY_PUBLIC_DOMAIN || process.env.RAILWAY_TCP_PROXY_DOMAIN ||
     supplied.length!==expected.length || !timingSafeEqual(supplied,expected))
    return res.status(403).json({error:'Forbidden'})
  const {operation,title}= (req.body || {}) as Record<string,unknown>
  if(typeof title!=='string'||!title.trim()||title.length>160||/[<>\x00-\x1f]/.test(title)||
    typeof operation!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(operation))
    return res.status(422).json({error:'Invalid proposal'})
  const handle='private-draft-'+operation
  try {
    const query=req.scope.resolve(ContainerRegistrationKeys.QUERY)
    const {data}=await query.graph({entity:'product',fields:['id','title','status','metadata'],filters:{handle}})
    if(data.length){
      const row=data[0]
      if(data.length!==1||row.status!=='draft'||row.metadata?.proposal!==operation||row.title!==title)
        return res.status(409).json({error:'Review conflicting draft'})
      return res.json({id:row.id})
    }
    const {result}=await createProductsWorkflow(req.scope).run({input:{products:[{
      handle,title,status:'draft',metadata:{proposal:operation},options:[{title:'Default',values:['Default']}],
      variants:[],sales_channels:[]
    }]}})
    return res.json({id:result[0].id})
  } catch {
    return res.status(503).json({error:'Reconcile with the same operation'})
  }
}
