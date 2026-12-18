import {readFileSync} from 'node:fs';
const products=JSON.parse(readFileSync(new URL('../catalog/products.json',import.meta.url),'utf8'));
export const catalog=products.flatMap(p=>p.sizes.map(size=>({id:p.id,size,sku:`OR5-${p.id.toUpperCase()}-${size}`,finish:p.name,unit_price_cents:p.price*100,currency:'USD',inventory_status:'unverified'})));
const lookup=new Map(catalog.map(v=>[`${v.id}:${v.size}`,v]));
export function quote(input){
 if(!input||!Array.isArray(input.items)||!input.items.length||input.items.length>catalog.length)throw Error('Invalid cart');
 const grouped=new Map();
 for(const x of input.items){
 if(!x||typeof x.id!=='string'||!Number.isInteger(x.size)||!Number.isInteger(x.qty)||x.qty<1||x.qty>99)throw Error('Invalid line');
 const key=`${x.id}:${x.size}`,v=lookup.get(key);if(!v)throw Error('Unknown variant');
 const qty=(grouped.get(key)?.qty||0)+x.qty;if(qty>99)throw Error('Quantity limit');
 grouped.set(key,{...v,qty,line_total_cents:v.unit_price_cents*qty});}
 const lines=[...grouped.values()];return {mode:'demo',currency:'USD',lines,subtotal_cents:lines.reduce((n,x)=>n+x.line_total_cents,0),tax_cents:null,shipping_cents:null,checkout_available:false,inventory_verified:false};}
