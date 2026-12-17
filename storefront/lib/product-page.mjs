import {privateProductAccess,readProductProjection} from './private-product-client.mjs';
import {readBrand} from './brand.mjs';
import {shopTheme} from './private-shop-theme.mjs';
const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const internalPath=path=>typeof path==='string'&&path.startsWith('/')&&!path.startsWith('//')&&!/[\\\u0000-\u001f]/.test(path)?path:null;
const link=({path,name})=>internalPath(path)?'<a href="'+esc(path)+'">'+esc(name)+'</a>':'';
const headers={'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow, noarchive',
  'Content-Security-Policy':"default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"};
const html=(lang,title,metadata,body,brand,collection=false)=>new Response('<!doctype html><html lang="'+esc(lang)+'"><head>'+
  '<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
  '<meta name="robots" content="noindex,nofollow,noarchive"><title>'+esc(title)+'</title>'+metadata+
  '<style>'+shopTheme+'</style></head><body><header class="shop-header"><span class="shop-brand">'+esc(brand.name)+'</span><nav aria-label="Main">'+
  '<a href="/collection"'+(collection?' aria-current="page"':'')+'>Collection</a><a href="/browse">Search</a><a href="/">Home</a><a href="/account">Account</a></nav><span class="preview">Private preview</span></header>'+body+
  '<footer class="shop-footer"><strong>'+esc(brand.name)+'</strong><p>Private product review. Purchases are disabled.</p></footer></body></html>',
  {headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
const usd=n=>'USD '+(n/100).toFixed(2);
const derivatives=(image,format='webp')=>Object.keys(image?.files||{}).filter(k=>new RegExp('^\\d+\\.'+format+'$').test(k)&&typeof image.files[k]==='string'&&image.files[k]).sort((a,b)=>parseInt(a)-parseInt(b));
const option=(value,name,selected)=>'<option value="'+esc(value)+'"'+(value===selected?' selected':'')+'>'+esc(name)+'</option>';
function searchForm(data){
  const f=data.filters??{q:'',category:'',sort:'name',stock:''};
  return '<form class="filters" action="/browse" method="get" role="search" aria-label="Browse products">'+
    '<label>Search products<input type="search" name="q" maxlength="100" value="'+esc(f.q)+'" placeholder="Name or category"></label>'+
    '<label>Category<select name="category">'+option('','All categories',f.category)+
    (data.categories??[]).map(c=>option(c,c,f.category)).join('')+'</select></label>'+
    '<label>Sort by<select name="sort">'+option('name','Name A–Z',f.sort)+option('price-asc','Price: low to high',f.sort)+option('price-desc','Price: high to low',f.sort)+'</select></label>'+
    '<label>Availability<select name="stock">'+option('','All products',f.stock)+option('available','In stock',f.stock)+'</select></label><button class="button" type="submit">Search</button></form>';
}
function card(p){
  if(!internalPath(p.path)||!Number.isSafeInteger(p.minAmount)||p.minAmount<0||!Number.isSafeInteger(p.maxAmount)||p.maxAmount<p.minAmount||!Number.isSafeInteger(p.available)||p.available<0)throw Error('Catalog unavailable');
  const price=p.minAmount===p.maxAmount?usd(p.minAmount):usd(p.minAmount)+' – '+usd(p.maxAmount);
  return '<article class="catalog-card"><a href="'+esc(p.path)+'"><div class="catalog-image">'+
    (p.image?'<img loading="lazy" width="480" height="480" src="'+esc(p.path)+'/image?size=small" alt="">':'<span>Product image unavailable</span>')+
    '</div><div class="card-info">'+(p.category?'<span class="category">'+esc(p.category)+'</span>':'')+'<h2>'+esc(p.name)+'</h2><p class="price">'+esc(price)+'</p><p class="'+(p.available>0?'stock':'soldout')+'">'+(p.available>0?'In stock':'Out of stock')+'</p><p>'+esc(p.description)+'</p></div></a></article>';
}
function render(data,url,brand){
  if(data.list){
    const pageLink=(n,name)=>{const p=new URLSearchParams(url.searchParams);p.set('page',n);return link({path:url.pathname+'?'+p.toString(),name});};
    const form=data.filters?searchForm(data):'<p><a class="button" href="/browse">Search & filter</a></p>';
    return html('en',data.heading,data.intro?'<meta name="description" content="'+esc(data.intro)+'">':'',
      '<main class="shop-main"><div class="intro"><div><h1>'+esc(data.heading)+'</h1>'+(data.intro?'<p>'+esc(data.intro)+'</p>':'<p>Browse approved product previews and current recorded prices.</p>')+'</div></div>'+form+
      (data.filters?'<div class="filter-summary"><span>'+esc(data.total)+' products</span><a href="/browse">Clear filters</a></div>':'')+
      (data.list.length?'<div class="catalog-grid">'+data.list.map(card).join('')+'</div>':'<div class="empty"><h2>No products found</h2><p>Try another search or return to the full collection.</p><a href="/collection">View collection</a></div>')+
      '<nav class="pagination" aria-label="Pagination">'+(data.page>1?pageLink(data.page-1,'Previous'):'')+'<span>Page '+esc(data.page)+' of '+esc(data.count)+'</span>'+(data.page<data.count?pageLink(data.page+1,'Next'):'')+'</nav></main>',brand,true);
  }
  const {page,policy,prices,image,links,variants}=data;
  const {metadata,locale}=page;
  const canonical=new URL(policy.canonical);
  const webp=derivatives(image),avif=derivatives(image,'avif');
  const side=parseInt(webp.at(-1));
  const hasImage=Number.isSafeInteger(side)&&side>0;
  const meta='<meta name="description" content="'+esc(metadata.description)+'"><link rel="canonical" href="'+esc(canonical.href)+'">'+
    Object.entries(policy.alternates).map(([lang,path])=>'<link rel="alternate" hreflang="'+esc(lang)+'" href="'+esc(new URL(path,canonical).href)+'">').join('')+
    '<meta property="og:title" content="'+esc(metadata.socialTitle)+'"><meta property="og:description" content="'+esc(metadata.socialDescription)+'">'+
    '<meta property="og:type" content="product"><meta property="og:url" content="'+esc(canonical.href)+'">'+
    '<meta property="og:locale" content="'+esc(locale)+'">'+
    (hasImage?'<meta property="og:image" content="'+esc(new URL(page.path,canonical).href)+'/image"><meta property="og:image:alt" content="'+esc(image.alt)+'">':'')+
    '<script type="application/ld+json">'+JSON.stringify(page.schema).replaceAll('<','\\u003c')+'</script>';
  const srcset=(files,format)=>files.map((file,i)=>esc(page.path)+'/image?format='+format+(i===0&&files.length>1?'&amp;size=small':'')+' '+parseInt(file)+'w').join(', ');
  const picture=!hasImage?'<p>Product image unavailable</p>':'<picture>'+
    (avif.length?'<source type="image/avif" srcset="'+srcset(avif,'avif')+'" sizes="(max-width:650px) 100vw, 55vw">':'')+
    '<img width="'+side+'" height="'+side+'" alt="'+esc(image.alt)+'" src="'+esc(page.path)+'/image" srcset="'+srcset(webp,'webp')+'" sizes="(max-width:650px) 100vw, 55vw"></picture>';
  return html(locale,metadata.title,meta,'<main class="shop-main" data-revision="'+esc(data.revision)+'"><nav class="breadcrumbs" aria-label="Breadcrumb"><a href="/collection">Products</a><span>/</span><span>'+esc(page.name)+'</span></nav>'+
    '<div class="detail"><div class="product-visual">'+picture+'</div><section><h1>'+esc(page.name)+'</h1><p>'+esc(metadata.description)+'</p><ul class="variant-list">'+
    page.variants.map(v=>{
      const price=prices[v.productID];
      return '<li><span>'+esc(v.name)+'<small>'+esc(v.sku)+'</small></span><span class="price">'+usd(price.amount)+'<small>'+
        (price.available?esc(price.available)+' available':'Out of stock')+'</small></span></li>';
    }).join('')+'</ul>'+(variants.length?'<nav class="links" aria-label="Variants">'+variants.map(link).join('')+'</nav>':'')+
    '<p class="notice">Private preview. Checkout disabled.</p>'+
    (page.sections||[]).map(({label,text})=>'<section><h2>'+esc(label)+'</h2>'+
      text.split(/\r?\n/).filter(Boolean).map(line=>line.startsWith('## ')?'<h3>'+esc(line.slice(3))+'</h3>':'<p>'+esc(line)+'</p>').join('')+
      '</section>').join('')+
    (links.length?'<section class="related"><h2>Related products</h2><nav class="links" aria-label="Related products">'+links.map(link).join('')+'</nav></section>':'')+'</section></div></main>',brand);
}
export async function productPage(request,{env=process.env,fetchImpl=fetch}={}){
  if(!privateProductAccess(request.headers.get('authorization'),env))
    return new Response('Private preview',{status:401,headers:{...headers,'WWW-Authenticate':'Basic realm="Private product review"'}});
  try{
    const url=new URL(request.url),image=url.pathname.endsWith('/image');
    const path=image?url.pathname.slice(0,-6):['/collection','/browse'].includes(url.pathname)?url.pathname+url.search:url.pathname;
    const res=await readProductProjection(path,env,fetchImpl);
    if(res.status===404)return new Response('Not found',{status:404,headers});
    if(!res.ok)throw Error();
    const data=await res.json();
    if(data.gone)return new Response('Archived',{status:410,headers});
    if(data.redirect){if(!internalPath(data.redirect))throw Error();return new Response(null,{status:308,headers:{...headers,Location:data.redirect+(image?'/image':'')}});}
    if(image){
      if(!data.image)return new Response('Image unavailable',{status:503,headers});
      const keys=[...url.searchParams.keys()],format=url.searchParams.get('format')??'webp',size=url.searchParams.get('size')??'large';
      if(new Set(keys).size!==keys.length||keys.some(k=>!['size','format'].includes(k))||!['webp','avif'].includes(format)||!['small','large'].includes(size))return new Response('Invalid image request',{status:404,headers});
      const names=derivatives(data.image,format),name=size==='small'?names[0]:names.at(-1);
      if(!name)return new Response('Image unavailable',{status:503,headers});
      return new Response(Buffer.from(data.image.files[name],'base64'),{headers:{...headers,'Content-Type':'image/'+format}});
    }
    const brand=await readBrand({...env,STOREFRONT_BRAND_PROFILE:'default'},fetchImpl);
    return render(data,url,brand);
  }catch{return new Response('Preview unavailable',{status:503,headers});}
}
