import {createHash} from 'node:crypto';
import {normalized,resolveMetadata} from '../admin/product-metadata.mjs';

function fingerprints(fields){
  const {title,description}=resolveMetadata(fields);
  const content=['intro','description','features','specs','compatibility','faq'].map(k=>normalized(fields[k])).filter(Boolean).join('\n');
  return {title:normalized(title),meta:normalized(description),topic:normalized(fields.topic),
    description:content?createHash('sha256').update(content).digest('hex'):null};
}
export function overlap(fields,peers){
  const values=fingerprints(fields),issues=[];
  for(const other of peers){
    const comparison=fingerprints(other);
    for(const [field,value] of Object.entries(values)){
      if(!value||comparison[field]!==value||issues.some(issue=>issue.field===field))continue;
      issues.push({version:1,severity:'warning',owner:field==='description'?'content':'seo',field,
        reason:field==='topic'?'Topic overlap':'Duplicate '+({meta:'resolved description',description:'content',title:'resolved title'})[field],
        evidence:createHash('sha256').update(value).digest('hex'),remedy:'Review similar pages for distinct user needs'});
    }
  }
  return issues;
}
export async function metadataChecks(c,row){
  const {rows}=await c.query(`SELECT fields - 'cost' - 'prices' AS fields FROM wearable_draft.product_proposal
    WHERE id<>$1 AND status<>'archived'`,[row.id]);
  const results={en:overlap(row.fields,rows.map(r=>r.fields))};
  for(const [locale,v] of Object.entries(row.fields.translations||{})){
    results[locale]=overlap(v.content,rows.map(r=>r.fields.translations?.[locale]?.content).filter(Boolean));
  }
  return results;
}
const escape=text=>text.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
export function renderedMetadata(fields){
  const m=resolveMetadata(fields);
  return '<title>'+escape(m.title)+'</title>'+
    '<meta name="description" content="'+escape(m.description)+'">'+
    '<meta property="og:title" content="'+escape(m.socialTitle)+'">'+
    '<meta property="og:description" content="'+escape(m.socialDescription)+'">'+
    '<meta name="robots" content="noindex,nofollow,noarchive">';
}
