import { timingSafeEqual } from 'node:crypto'
export const expected = new Set(['deep-rose','gold','stealth','brushed-silver','silver','black'].flatMap(finish => Array.from({length:8},(_,i)=>'OR5-'+finish.toUpperCase()+'-'+(i+6))))
export function authorized(value: unknown) {
 if(process.env.RAILWAY_PUBLIC_DOMAIN||process.env.RAILWAY_TCP_PROXY_DOMAIN)return false
 const token=process.env.MEDUSA_INTERNAL_READ_TOKEN
 if(!token||token.length<32||typeof value!=='string')return false
 const a=Buffer.from(value),b=Buffer.from('Bearer '+token)
 return a.length===b.length&&timingSafeEqual(a,b)
}
