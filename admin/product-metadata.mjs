export function resolveMetadata(fields){
  const inheritedTitle=fields.name||'';
  const inheritedDescription=fields.summary||fields.description||'';
  const title=fields.title||inheritedTitle,description=fields.meta||inheritedDescription;
  return {title,description,inheritedTitle,inheritedDescription,
    socialTitle:fields.socialTitle||title,socialDescription:fields.socialDescription||description};
}
export function normalized(value){
  return String(value||'').normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ');
}
export function searchPreview(fields,width){
  const data=resolveMetadata(fields);
  const clip=(text,n)=>[...text].length<=n?text:[...text].slice(0,n-1).join('')+'…';
  return {title:clip(data.title,width==='mobile'?48:60),description:clip(data.description,width==='mobile'?120:160)};
}
