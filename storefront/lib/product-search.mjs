import {products} from './catalog.mjs';
export function filterProducts({q='',size='',sort='featured'}={}){
 if(typeof q!=='string'||q.length>120||typeof size!=='string'||!['featured','price-asc','price-desc','name'].includes(sort))throw Error('Invalid filters');
 const n=size===''?null:Number(size);if(n!==null&&(!/^\d+$/.test(size)||!Number.isInteger(n)||n<6||n>13))throw Error('Invalid size');
 const words=q.trim().toLowerCase().split(/\s+/).filter(Boolean);
 const results=products.filter(p=>(n===null||p.sizes.includes(n))&&words.every(w=>(p.name+' '+p.description+' '+p.id).toLowerCase().includes(w)));
 if(sort==='price-asc')results.sort((a,b)=>a.price-b.price||a.name.localeCompare(b.name));
 if(sort==='price-desc')results.sort((a,b)=>b.price-a.price||a.name.localeCompare(b.name));
 if(sort==='name')results.sort((a,b)=>a.name.localeCompare(b.name));
 return results;
}
