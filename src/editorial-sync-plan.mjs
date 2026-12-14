import {products} from './catalog-intelligence.mjs';
const ids=new Set(products.map(p=>p.id));
const limits={title:120,description:320,keyword:120,reviewNote:1000};
function validateFields(row){
 for(const [key,max] of Object.entries(limits))if(typeof row[key]!=='string'||row[key].length>max)throw Error('Invalid editorial '+key);
 return Object.fromEntries(Object.keys(limits).map(k=>[k,row[k].trim()]));
}
export function planEditorialSync(source,destination){
 if(!Array.isArray(source)||source.length!==ids.size||!Array.isArray(destination)||destination.length>ids.size)throw Error('Invalid editorial snapshot');
 const target=new Map(),seen=new Set(),creates=[],conflicts=[],blocked=[],unchanged=[];
 for(const row of destination){
  if(!row||!ids.has(row.pageId)||target.has(row.pageId))throw Error('Invalid CMS page ID');
  target.set(row.pageId,validateFields({...row,keyword:row.keyword??'',reviewNote:row.reviewNote??''}));
 }
 for(const row of source){
  if(!row||!ids.has(row.page_id)||seen.has(row.page_id)||!Number.isSafeInteger(row.revision)||row.revision<0)throw Error('Invalid source page');
  seen.add(row.page_id);
  const base={pageId:row.page_id,source_revision:row.revision};
  const content=validateFields({title:row.title,description:row.description,keyword:row.keyword,reviewNote:row.review_note});
  if(!content.title||!content.description||!content.reviewNote){blocked.push({...base,reason:'editorial_review_required'});continue;}
  const existing=target.get(row.page_id);
  if(!existing){creates.push({...base,content});continue;}
  if(Object.keys(limits).every(k=>existing[k]===content[k]))unchanged.push(base);
  else conflicts.push({...base,reason:'existing_cms_content_requires_manual_review'});
 }
 return {mode:'create_only_preview',indexing_enabled:false,creates,unchanged,conflicts,blocked};
}
