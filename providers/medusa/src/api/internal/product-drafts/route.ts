import type { MedusaRequest, MedusaResponse } from '@medusajs/framework/http'
import { ContainerRegistrationKeys } from '@medusajs/framework/utils'
import { createProductsWorkflow,updateProductsWorkflow } from '@medusajs/medusa/core-flows'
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
  const {operation,title,variants=[],release,revision}= (req.body || {}) as Record<string,unknown>
  if(typeof title!=='string'||!title.trim()||title.length>160||/[<>\x00-\x1f]/.test(title)||
    typeof operation!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(operation))
    return res.status(422).json({error:'Invalid proposal'})
  if(release!==undefined){
    if(typeof release!=='string'||!/^prod_[A-Za-z0-9]+$/.test(release)||typeof revision!=='number'||
       !Number.isSafeInteger(revision)||revision<1)return res.status(422).json({error:'Invalid revision'})
    try{
      const query=req.scope.resolve(ContainerRegistrationKeys.QUERY)
      const read=async()=> (await query.graph({entity:'product',fields:['id','status','title','metadata'],
        filters:{id:release}})).data[0]
      const row=await read()
      if(!row||row.status!=='draft')return res.status(409).json({error:'Private drafts only'})
      if(row.metadata?.private_operation!==operation){
        if(Number(row.metadata?.private_revision||0)>=revision)return res.status(409).json({error:'Newer revision'})
        await updateProductsWorkflow(req.scope).run({input:{selector:{id:release},update:{
          title,metadata:{...row.metadata,private_operation:operation,private_revision:revision}
        }}})
      }
      const result=await read()
      if(result.title!==title||result.metadata?.private_operation!==operation||
         result.metadata?.private_revision!==revision||result.status!=='draft')throw Error()
      return res.json({id:release,revision,operation})
    }catch{return res.status(503).json({error:'Reconcile draft revision'})}
  }
  type Variant={sku:string, options:Record<string,string>}
  if(!Array.isArray(variants)||variants.length>100||variants.some(v=>!v||
    typeof v.sku!=='string'||!/^[A-Za-z0-9._-]{1,80}$/.test(v.sku)||
    !v.options||Array.isArray(v.options)||typeof v.options!=='object'||
    Object.entries(v.options).some(([k,value])=>Object.hasOwn(Object.prototype,k)||typeof value!=='string'||
      !/^[^<>\\\x00-\x1f]{1,80}$/.test(k)||!/^[^<>\x00-\x1f]{1,80}$/.test(value))))
    return res.status(422).json({error:'Invalid variants'})
  const matrix:Variant[]=variants
  const options=matrix.length?Object.keys(matrix[0].options).map(key=>({
    title:key,values:Array.from(new Set(matrix.map(v=>v.options[key])))
  })):[{title:'Default',values:['Default']}]
  const handle='private-draft-'+operation
  try {
    const query=req.scope.resolve(ContainerRegistrationKeys.QUERY)
    const read=()=>query.graph({entity:'product',fields:['id','title','status','metadata','variants.id','variants.sku'],filters:{handle}})
    const {data}=await read()
    if(data.length){
      const row=data[0]
      if(data.length!==1||row.status!=='draft'||row.metadata?.proposal!==operation||row.title!==title)
        return res.status(409).json({error:'Review conflicting draft'})
      return res.json({id:row.id,variants:row.variants})
    }
    const {result}=await createProductsWorkflow(req.scope).run({input:{products:[{
      handle,title,status:'draft',metadata:{proposal:operation},options,
      variants:matrix.map(v=>({title:Object.values(v.options).join(' / '),sku:v.sku,options:v.options,
        manage_inventory:true,allow_backorder:false})),sales_channels:[]
    }]}})
    const created=await read()
    return res.json({id:result[0].id,variants:created.data[0].variants})
  } catch {
    return res.status(503).json({error:'Reconcile with the same operation'})
  }
}
