import config from '@payload-config'
import {getPayload} from 'payload'
import {createHash,createHmac,timingSafeEqual} from 'node:crypto'
import sharp from 'sharp'

export const dynamic='force-dynamic'
const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}})
const denied=()=>reply({error:'Unavailable'},403)
const digest=(data:Buffer|string)=>createHash('sha256').update(data).digest('hex')

export async function POST(req:Request){
  const token=process.env.PRODUCT_ASSET_TOKEN,reader=process.env.PRODUCT_DERIVATIVE_TOKEN
  const header=Buffer.from(req.headers.get('authorization')||'')
  const matches=(secret?:string)=>{
    if(!secret||!/^[a-f0-9]{64}$/.test(secret))return false
    const expected=Buffer.from('Bearer '+secret)
    return header.length===expected.length&&timingSafeEqual(header,expected)
  }
  const readOnly=matches(reader)
  if((reader&&reader===token)||(!readOnly&&!matches(token))||
    process.env.RAILWAY_PUBLIC_DOMAIN||process.env.RAILWAY_TCP_PROXY_DOMAIN)return denied()
  if(!Number(req.headers.get('content-length'))||Number(req.headers.get('content-length'))>3000000)return denied()
  try{
    const {product:requestedProduct,action,filename,rights,bytes,x=50,y=50,asset,content,locale,operation}=await req.json()
    if(readOnly&&(action!=='derivative'||typeof asset!=='string'||!/^[a-f0-9]{64}$/.test(asset)))return denied()
    const secret=process.env.PRODUCT_ASSET_IDENTITY_SECRET
    const assertion=req.headers.get('x-product-identity')||''
    const [encoded,signature,...extra]=assertion.split('.')
    if(!secret||!/^[a-f0-9]{64}$/.test(secret)||!encoded||!signature||extra.length||
      !/^[a-f0-9]{64}$/.test(signature))return denied()
    const expected=createHmac('sha256',secret).update(encoded).digest()
    const supplied=Buffer.from(signature,'hex')
    if(expected.length!==supplied.length||!timingSafeEqual(expected,supplied))return denied()
    const staffIdentity=JSON.parse(Buffer.from(encoded,'base64url').toString('utf8'))
    const actor=staffIdentity.actor,product=staffIdentity.product
    if(!staffIdentity||!Number.isSafeInteger(staffIdentity.expires)||staffIdentity.expires<Date.now()||
      staffIdentity.expires>Date.now()+60000||staffIdentity.action!==action||
      typeof actor!=='string'||!/^[a-zA-Z0-9_-]{1,48}$/.test(actor)||
      typeof product!=='string'||product!==requestedProduct||!/^prod_[a-zA-Z0-9]+$/.test(product))return denied()
    if(action==='approve'&&!staffIdentity.permissions?.includes('media:approve'))return denied()
    const cms=await getPayload({config})
    const collection='product-records' as const
    const find=async(identity:string)=>(await cms.find({collection,where:{identity:{equals:identity}},
      limit:1,depth:0,overrideAccess:true})).docs[0]
    if(action==='activate'){
      if(typeof operation!=='string'||!/^[a-f0-9-]{36}$/.test(operation)||
        !content||!Array.isArray(content.gallery)||!content.gallery.length||content.gallery.length>20||
        typeof content.name!=='string'||/[<>]/.test(JSON.stringify(content)))return denied()
      const identity='private-'+digest(product+':'+operation)
      const fingerprint=digest(JSON.stringify(content))
      const prior=await find(identity)
      if(prior&&((prior.record as any).fingerprint!==fingerprint||prior.actor!==actor))return denied()
      for(const entry of content.gallery){
        const doc=await find(entry.asset)
        if(doc?.product!==product||doc.kind!=='asset'||!await find('approved-'+entry.asset))return denied()
      }
      const saved=prior||await cms.create({collection,overrideAccess:true,data:{identity,actor,product,
        kind:'private-revision',record:{fingerprint,content}}})
      return reply({identity,content:(saved.record as any).content})
    }
    if(action==='thumbnail'){
      const doc=await find(asset)
      if(doc?.product!==product||doc.kind!=='asset')return denied()
      const files=(doc.record as any).files
      const key=Object.keys(files).filter(k=>k.endsWith('.webp')).sort((a,b)=>parseInt(a)-parseInt(b))[0]
      if(!key||!files[key])return denied()
      return reply({thumbnail:files[key]})
    }
    if(action==='derivative'){
      const doc=await find(asset)
      if(doc?.product!==product||doc.kind!=='asset'||!await find('approved-'+asset))return denied()
      return reply({files:(doc.record as any).files})
    }
    if(action==='editorial'){
      if(typeof locale!=='string'||!/^[a-z]{2}(-[A-Z]{2})?$/.test(locale)||
        typeof operation!=='string'||!/^[a-f0-9-]{36}$/.test(operation)||
        !content||typeof content!=='object'||Array.isArray(content)||JSON.stringify(content).length>60000||
        /[<>]/.test(JSON.stringify(content)))return denied()
      const identity='editorial-'+digest(product+':'+locale+':'+operation)
      const fingerprint=digest(JSON.stringify(content))
      const previous=await find(identity)
      if(previous){
        if((previous.record as any).fingerprint!==fingerprint||previous.actor!==actor)return reply({error:'Conflict'},409)
        return reply({identity})
      }
      await cms.create({collection,overrideAccess:true,data:{identity,actor,product,kind:'editorial',
        record:{locale,content,fingerprint}}})
      return reply({identity})
    }
    if(action==='upload'){
      if(typeof filename!=='string'||!/^[a-zA-Z0-9_-]{1,90}\.(png|jpe?g|webp)$/i.test(filename)||
        typeof rights!=='string'||!rights.trim()||rights.length>300||typeof bytes!=='string'||
        ![x,y].every(n=>Number.isInteger(n)&&n>=0&&n<=100))return denied()
      const original=Buffer.from(bytes,'base64')
      if(!original.length||original.length>2000000||original.toString('base64')!==bytes)return denied()
      const image=sharp(original,{limitInputPixels:12000000,failOn:'warning'})
      const meta=await image.metadata()
      if(!['jpeg','png','webp'].includes(meta.format)||Number(meta.pages||1)!==1)return denied()
      const normalized=await image.rotate().png().toBuffer({resolveWithObject:true})
      const {width,height}=normalized.info
      const identity=digest(product+':'+digest(normalized.data)+':'+x+':'+y)
      if(await find(identity))return reply({asset:identity,duplicate:true})
      const side=Math.min(width,height)
      const crop={width:side,height:side,left:Math.round((width-side)*x/100),top:Math.round((height-side)*y/100)}
      const files:Record<string,string>={}
      for(const size of new Set([Math.min(side,400),Math.min(side,960)])){
        for(const format of ['webp','avif'] as const){
          files[size+'.'+format]=(await sharp(normalized.data).extract(crop).resize(size).toFormat(format).toBuffer()).toString('base64')
        }
      }
      await cms.create({collection,overrideAccess:true,data:{identity,product,actor,kind:'asset',
        record:{filename,rights,width,height,x,y,original:bytes,files}}})
      return reply({asset:identity,duplicate:false})
    }
    if(action==='list'){
      const results=await cms.find({collection,where:{and:[{product:{equals:product}},{kind:{equals:'asset'}}]},
        depth:0,limit:50,overrideAccess:true})
      const items=[]
      for(const doc of results.docs){
        const {filename,width,height,x,y,rights,files}=doc.record as any
        const approved=!!await find('approved-'+doc.identity)
        items.push({asset:doc.identity,filename,width,height,x,y,rights,approved,
          sizes:Object.keys(files)})
      }
      return reply({items})
    }
    if(typeof asset!=='string'||!/^[a-f0-9]{64}$/.test(asset))return denied()
    const source=await find(asset)
    if(!source||source.kind!=='asset'||source.product!==product)return denied()
    const identity='approved-'+asset
    if(action==='approve'&&source.actor!==actor){
      if(!await find(identity))await cms.create({collection,overrideAccess:true,data:{
        identity,actor,product,kind:'approval',record:{asset}}})
      return reply({approved:true})
    }
    if(action==='check')return reply({approved:!!await find(identity)})
    return denied()
  }catch{return reply({error:'Unable to process asset'},422)}
}
