import {timingSafeEqual} from 'node:crypto';
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const link=({path,name})=>'<a href="'+esc(path)+'">'+esc(name)+'</a>';
const headers={'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow, noarchive',
  'Content-Security-Policy':"default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'"};
const html=(lang,title,metadata,body)=>new Response('<!doctype html><html lang="'+esc(lang)+'"><head>'+
  '<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
  '<meta name="robots" content="noindex,nofollow,noarchive"><title>'+esc(title)+'</title>'+metadata+
  '<style>body{max-width:64rem;margin:auto;padding:1.5rem;font:1.1rem/1.5 system-ui;color:#17352f;overflow-wrap:anywhere}nav{display:flex;gap:1rem;flex-wrap:wrap}img{max-width:100%;height:auto}a{color:#175446}a:focus-visible{outline:3px solid #ab4a00}li{padding:.5rem}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,23rem),1fr));gap:2rem}</style></head><body>'+body+'</body></html>',
  {headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
function render(data,url){
  if(data.list){
    const pageLink=(n,name)=>{url.searchParams.set('page',n);return link({path:'/collection'+url.search,name});};
    return html('en',data.heading,data.intro?'<meta name="description" content="'+esc(data.intro)+'">':'',
      '<main><section><h1>'+esc(data.heading)+'</h1>'+(data.intro?'<p>'+esc(data.intro)+'</p>':'')+'<ul>'+data.list.map(p=>'<li>'+link(p)+'</li>').join('')+
      '</ul><nav aria-label="Pagination">'+(data.page>1?pageLink(data.page-1,'Previous'):'')+
      (data.page<data.count?pageLink(data.page+1,'Next'):'')+'</nav></section></main>');
  }
  const {page,policy,prices,image,links,variants}=data;
  const {metadata,locale}=page;
  const canonical=new URL(policy.canonical);
  const meta='<meta name="description" content="'+esc(metadata.description)+'"><link rel="canonical" href="'+esc(canonical.href)+'">'+
    Object.entries(policy.alternates).map(([lang,path])=>'<link rel="alternate" hreflang="'+esc(lang)+'" href="'+esc(new URL(path,canonical).href)+'">').join('')+
    '<meta property="og:title" content="'+esc(metadata.socialTitle)+'"><meta property="og:description" content="'+esc(metadata.socialDescription)+'">'+
    '<meta property="og:type" content="product"><meta property="og:url" content="'+esc(canonical.href)+'">'+
    '<meta property="og:locale" content="'+esc(locale)+'">'+
    (image?'<meta property="og:image" content="'+esc(new URL(page.path,canonical).href)+'/image"><meta property="og:image:alt" content="'+esc(image.alt)+'">':'')+
    '<script type="application/ld+json">'+JSON.stringify(page.schema).replaceAll('<','\\u003c')+'</script>';
  const files=Object.keys(image?.files||{}).filter(k=>k.endsWith('.webp')).sort((a,b)=>parseInt(b)-parseInt(a));
  const side=parseInt(files[0]);
  const picture=!image?'<p>Product image unavailable</p>':'<picture><source type="image/avif" srcset="'+files.map(file=>'data:image/avif;base64,'+
    image.files[file.replace('.webp','.avif')]+' '+parseInt(file)+'w').join(', ')+'"><img width="'+side+'" height="'+side+
    '" alt="'+esc(image.alt)+'" src="'+esc(page.path)+'/image"></picture>';
  return html(locale,metadata.title,meta,'<nav aria-label="Breadcrumb"><a href="/collection">Products</a><span>'+esc(page.name)+'</span></nav>'+
    '<main data-revision="'+data.revision+'">'+picture+'<section><h1>'+esc(page.name)+'</h1><p>'+esc(metadata.description)+'</p><ul>'+
    page.variants.map(v=>{
      const price=prices[v.productID];
      return '<li>'+esc(v.name)+' · '+esc(v.sku)+' · USD '+(price.amount/100).toFixed(2)+' · '+
        (price.available?price.available+' available':'Out of stock')+'</li>';
    }).join('')+'</ul><nav aria-label="Variants">'+variants.map(link).join('')+'</nav>'+
    (page.sections||[]).map(({label,text})=>'<section><h2>'+esc(label)+'</h2>'+
      text.split(/\r?\n/).filter(Boolean).map(line=>line.startsWith('## ')?'<h3>'+esc(line.slice(3))+'</h3>':'<p>'+esc(line)+'</p>').join('')+
      '</section>').join('')+
    '<nav aria-label="Related products">'+links.map(link).join('')+'</nav><p>Private preview. Checkout disabled.</p></section></main>');
}
export async function productPage(request){
  const token=process.env.PRIVATE_PREVIEW_PASSWORD,key=process.env.PRODUCT_READ_TOKEN;
  const supplied=Buffer.from(request.headers.get('authorization')||'');
  const expected=Buffer.from('Basic '+Buffer.from('preview:'+token).toString('base64'));
  if(!token||!key||key===token||![key,token].every(s=>/^[a-f0-9]{64}$/.test(s))||
    process.env.RAILWAY_PUBLIC_DOMAIN||process.env.RAILWAY_TCP_PROXY_DOMAIN||
    supplied.length!==expected.length||!timingSafeEqual(supplied,expected))
    return new Response('Private preview',{status:401,headers:{...headers,'WWW-Authenticate':'Basic realm="Private product review"'}});
  try{
    const url=new URL(request.url),image=url.pathname.endsWith('/image');
    const path=image?url.pathname.slice(0,-6):url.pathname==='/collection'?url.pathname+url.search:url.pathname;
    const source=new URL(process.env.PRODUCT_ADMIN_URL);
    if(source.protocol!=='http:'||source.username||source.password||!source.port||
       !(/^([a-z0-9-]+\.)+railway\.internal$/.test(source.hostname)||
         (process.env.STACK_CI_TEST==='true'&&source.hostname==='127.0.0.1')))throw Error();
    const target=new URL('/api/internal/product-preview',source);
    target.searchParams.set('path',path);
    const res=await fetch(target,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(15000),
      headers:{Authorization:'Bearer '+key}});
    if(res.status===404)return new Response('Not found',{status:404,headers});
    if(!res.ok)throw Error();
    const data=await res.json();
    if(data.gone)return new Response('Archived',{status:410,headers});
    if(data.redirect)return new Response(null,{status:308,headers:{...headers,Location:data.redirect+(image?'/image':'')}});
    if(image){
      if(!data.image)return new Response('Image unavailable',{status:503,headers});
      const files=data.image.files;
      const name=Object.keys(files).filter(k=>k.endsWith('.webp')).sort((a,b)=>parseInt(b)-parseInt(a))[0];
      return new Response(Buffer.from(files[name],'base64'),{headers:{...headers,'Content-Type':'image/webp'}});
    }
    return render(data,url);
  }catch{return new Response('Preview unavailable',{status:503,headers});}
}
