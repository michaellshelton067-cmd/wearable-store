import {products,productPath} from './catalog-intelligence.mjs';
import {pathToFileURL} from 'node:url';
import {writeFileSync} from 'node:fs';

export function buildSeoDrafts(){
 const records=products.map(p=>({
  pageId:p.id,
  path:productPath(p.id),
  title:'Oura Ring 5 '+p.name+' | Size and finish guide',
  description:'Explore the '+p.name+' finish in our Oura Ring 5 catalog preview. Review size options and product details. Availability, pricing and purchase options are not verified.',
  keyword:'Oura Ring 5 '+p.name,
  reviewNote:'Internal draft only. Verify manufacturer model, finish and size range, image rights, seller authorization, product claims, price, stock and shipping before publication.',
  robots:{index:false,follow:false}
 }));
 if(records.length!==6||new Set(records.map(r=>r.pageId)).size!==6||records.some(r=>r.title.length>120||r.description.length>320||r.keyword.length>120||r.reviewNote.length>1000))throw Error('Invalid draft editorial package');
 return {schema_version:1,mode:'review-only',publication_enabled:false,external_sync:false,records};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const target=process.argv[2];
 if(!target||process.argv.length!==3)throw Error('Usage: node src/seo-draft-package.mjs output.json');
 writeFileSync(target,JSON.stringify(buildSeoDrafts(),null,2)+'\n',{flag:'wx',mode:0o600});
 console.log('Generated six review-only editorial drafts; no CMS writes or publication.');
}
