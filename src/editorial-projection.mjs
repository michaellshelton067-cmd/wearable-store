import {products} from './catalog-intelligence.mjs';
export function projectEditorial(rows,media=[],cms=[]){
 if(!Array.isArray(rows)||rows.length!==products.length)throw Error('Incomplete editorial source');
 const map=new Map(rows.map(r=>[r.page_id,r]));
 if(map.size!==products.length)throw Error('Duplicate editorial record');
 const pages=products.map(p=>{
  const r=map.get(p.id);
  if(!r||!Number.isSafeInteger(r.revision)||r.revision<0)throw Error('Invalid editorial record');
  for(const [k,max] of Object.entries({title:120,description:320,review_note:1000}))if(typeof r[k]!=='string'||r[k].length>max)throw Error('Invalid editorial field');
  const reviewed=!!(r.title.trim()&&r.description.trim()&&r.review_note.trim());
  const image=media.find(m=>m.page_id===p.id);
  const artwork=image?{view:image.view,alt:image.alt,caption:image.caption,revision:image.revision}:null;
  const page=cms.find(entry=>entry.pageId===p.id);
  const cmsReviewed=page?.reviewNote?.trim()&&page.title.trim()&&page.description.trim();
  // Preserve a reviewed local preview on disagreement. The sync plan reports conflicts to editors.
  const useCms=cmsReviewed&&(!reviewed||
   (page.title.trim()===r.title.trim()&&page.description.trim()===r.description.trim()));
  const content=useCms?page:reviewed?r:null;
  return {id:p.id,artwork,revision:r.revision,source:useCms?'payload':reviewed?'draft':null,
   title:content?.title.trim()??null,description:content?.description.trim()??null};
 });
 return {schema_version:1,mode:'private-draft',indexing_enabled:false,pages};
}
