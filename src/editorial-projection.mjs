import {products} from './catalog-intelligence.mjs';
export function projectEditorial(rows){
 if(!Array.isArray(rows)||rows.length!==products.length)throw Error('Incomplete editorial source');
 const map=new Map(rows.map(r=>[r.page_id,r]));
 if(map.size!==products.length)throw Error('Duplicate editorial record');
 const pages=products.map(p=>{
  const r=map.get(p.id);
  if(!r||!Number.isSafeInteger(r.revision)||r.revision<0)throw Error('Invalid editorial record');
  for(const [k,max] of Object.entries({title:120,description:320,review_note:1000}))if(typeof r[k]!=='string'||r[k].length>max)throw Error('Invalid editorial field');
  const reviewed=!!(r.title.trim()&&r.description.trim()&&r.review_note.trim());
  return {id:p.id,revision:r.revision,title:reviewed?r.title.trim():null,description:reviewed?r.description.trim():null};
 });
 return {schema_version:1,mode:'private-draft',indexing_enabled:false,pages};
}
