import products from '../catalog/products.json' with {type:'json'};
export {products};
export const findProduct=id=>products.find(p=>p.id===id);
export const variantCount=products.reduce((n,p)=>n+p.sizes.length,0);
export const priceLabel=cents=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(cents/100);
export function quote(items){
 if(!Array.isArray(items)||!items.length||items.length>variantCount)throw Error('Invalid draft cart');
 const grouped=new Map();
 for(const line of items){
  if(!line||typeof line.id!=='string'||!Number.isInteger(line.size)||!Number.isInteger(line.qty)||line.qty<1||line.qty>9)throw Error('Invalid item');
  const p=findProduct(line.id);if(!p||!p.sizes.includes(line.size))throw Error('Unknown variant');
  const key=p.id+':'+line.size,qty=(grouped.get(key)?.qty||0)+line.qty;
  if(qty>9)throw Error('Quantity limit exceeded');
  grouped.set(key,{id:p.id,finish:p.name,size:line.size,qty,reference_unit_cents:p.price*100,reference_total_cents:p.price*100*qty});
 }
 const lines=[...grouped.values()];
 return {lines,reference_subtotal_cents:lines.reduce((n,x)=>n+x.reference_total_cents,0),currency:'USD',inventory_verified:false,checkout_available:false,tax_cents:null,shipping_cents:null};
}
