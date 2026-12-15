// Build candidates from current paths only. No network fetches or user-selected origins.
export function discovery(row,origin=process.env.PRIVATE_PRODUCT_ORIGIN,approved=[]){
  const {fields}=row;
  let host=null;
  if(origin){
    try{
      const url=new URL(origin);
      if(url.protocol==='https:'&&url.origin===origin&&url.hostname.endsWith('.internal'))host=url.origin;
    }catch{}
  }
  const current=(row.routes||[]).filter(r=>!r.redirect);
  const pages=[],issues=[];
  const fail=(field,reason)=>issues.push({field,reason,severity:'blocker',owner:'seo',version:1,
    evidence:row.revision,remedy:'Choose a current private route with verified content'});
  if(!current.length)fail('slug','Missing product route');
  if(!host)fail('canonical','Private HTTPS origin unavailable');
  const languages=Object.fromEntries(current.map(r=>[r.locale,r.path]));
  if(Object.keys(languages).length!==current.length)fail('slug','Multiple canonical candidates');
  for(const r of current){
    const self=host?host+r.path:null;
    let canonical=self;
    if(r.locale==='en'&&fields.canonical){
      const target=approved.find(p=>p.status==='active'&&!p.redirect&&host&&host+p.path===fields.canonical);
      if(fields.canonical===self)canonical=self;
      else if(!target||target.override||target.locale!==r.locale){
        fail('canonical','Unverified canonical target');canonical=null;
      }else canonical=fields.canonical;
    }
    const policy={index:fields.indexing==='index',follow:fields.follow!=='nofollow',
      snippet:fields.snippet||'allow',image:fields.imagePreview||'standard'};
    pages.push({path:r.path,locale:r.locale,canonical,alternates:languages,intended:policy,
      observed:null,robots:'noindex, nofollow, noarchive',query:'strip'});
    if(fields.variantPolicy==='separate'){
      for(const variant of fields.variants||[]){
        if(variant.retired)continue;
        const suffix='/variant/'+encodeURIComponent(variant.id);
        pages.push({path:r.path+suffix,locale:r.locale,variant:variant.id,
          canonical:self?self+suffix:null,alternates:Object.fromEntries(Object.entries(languages).map(([k,p])=>[k,p+suffix])),
          intended:policy,observed:null,robots:'noindex, nofollow, noarchive',query:'strip'});
      }
    }
  }
  return {pages,issues};
}
