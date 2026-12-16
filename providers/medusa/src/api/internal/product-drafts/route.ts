import type { MedusaRequest, MedusaResponse } from '@medusajs/framework/http'
import { ContainerRegistrationKeys } from '@medusajs/framework/utils'
import { createProductsWorkflow,updateProductsWorkflow,createProductVariantsWorkflow,createPriceListsWorkflow,setProductProductOptionsWorkflow } from '@medusajs/medusa/core-flows'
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
  const {operation,title,variants=[],release,revision,extend,promotion}= (req.body || {}) as Record<string,unknown>
  if(typeof title!=='string'||!title.trim()||title.length>160||/[<>\x00-\x1f]/.test(title)||
    typeof operation!=='string'||!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(operation))
    return res.status(422).json({error:'Invalid proposal'})
  if(promotion!==undefined){
    const {product,variant,start,end,amount}=promotion as {product:string,variant:string,start:string,end:string,amount:number}
    if(!/^prod_[a-zA-Z0-9]+$/.test(product)||!/^variant_[a-zA-Z0-9]+$/.test(variant)||
      !Number.isSafeInteger(amount)||amount<1||amount>1000000000||!(Date.parse(end)>Date.parse(start)))
      return res.status(422).json({error:'Invalid price window'})
    try{
      const query=req.scope.resolve(ContainerRegistrationKeys.QUERY)
      const {data:[item]}=await query.graph({entity:'product_variant',fields:['id','product.status'],filters:{id:variant,product_id:product}})
      if(!item||item.product?.status!=='draft')throw Error()
      const key='Private '+operation
      const {data:[prior]}=await query.graph({entity:'price_list',fields:['id','description'],filters:{title:key}})
      const description=JSON.stringify({product,variant,start,end,amount})
      if(prior){
        if(prior.description!==description)throw Error()
        return res.json({list:prior.id})
      }
      const {result}=await createPriceListsWorkflow(req.scope).run({input:{price_lists_data:[{
        title:key,description,starts_at:start,ends_at:end,
        prices:[{variant_id:variant,amount:amount/100,currency_code:'usd'}]
      }]}})
      return res.json({list:result[0].id})
    }catch{return res.status(503).json({error:'Reconcile price window'})}
  }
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
    if(extend!==undefined){
      if(typeof extend!=='string'||!/^prod_[A-Za-z0-9]+$/.test(extend)||!matrix.length)throw Error()
      const {data:[product]}=await query.graph({entity:'product',fields:['id','status','variants.id','variants.sku','variants.metadata','options.id','options.title','options.values.value'],filters:{id:extend}})
      if(product?.status!=='draft')throw Error()
      const existing=product.variants?.filter((v:{metadata?:Record<string,unknown>})=>v?.metadata?.proposal===operation)||[]
      if(existing.length)return res.json({id:extend,variants:existing.map((v:{id:string,sku:string})=>({id:v?.id,sku:v?.sku}))})
      const axes=product.options as Array<{id:string,title:string,values:Array<{value:string}>}>
      if(axes?.length!==options.length||options.some(o=>!axes.some(v=>v.title===o.title)))throw Error()
      for(const option of options){
        const axis=axes.find(v=>v?.title===option.title)
        if(!axis)throw Error()
        const previous=(axis.values||[]).map(v=>v!.value)
        const add=option.values.filter(value=>!previous.includes(value)).map(value=>({value}))
        if(add.length)await setProductProductOptionsWorkflow(req.scope).run({input:{
          product_id:extend,update:[{product_option_id:axis.id,add}]
        }})
      }
      const {result}=await createProductVariantsWorkflow(req.scope).run({input:{product_variants:matrix.map(v=>({
        product_id:extend,title:Object.values(v.options).join(' / '),sku:v.sku,options:v.options,
        metadata:{proposal:operation},manage_inventory:true,allow_backorder:false
      }))}})
      return res.json({id:extend,variants:result.map(v=>({id:v.id,sku:v.sku}))})
    }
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
