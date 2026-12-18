import {localCartEnabled} from './cart-config.mjs';
import {privateProductAccess,readProductProjection} from './private-product-client.mjs';
import {readBrand} from './brand.mjs';
import {shopTheme} from './private-shop-theme.mjs';
import {mediaIndex} from '../../src/product-gallery.mjs';
export const esc=s=>String(s??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const internalPath=path=>typeof path==='string'&&path.startsWith('/')&&!path.startsWith('//')&&!/[\\\u0000-\u001f]/.test(path)?path:null;
const link=({path,name})=>internalPath(path)?'<a href="'+esc(path)+'">'+esc(name)+'</a>':'';
export const headers={'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow, noarchive',
  'Content-Security-Policy':"default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'"};
export const html=(lang,title,metadata,body,brand,collection=false,cart=false,status=200)=>new Response('<!doctype html><html lang="'+esc(lang)+'"><head>'+
  '<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'+
  (cart?'<meta name="referrer" content="same-origin">':'')+
  '<meta name="robots" content="noindex,nofollow,noarchive"><title>'+esc(title)+'</title>'+metadata+
  '<style>'+shopTheme+'</style></head><body><header class="shop-header"><span class="shop-brand">'+esc(brand.name)+'</span><nav aria-label="Main">'+
  '<a href="/collection"'+(collection?' aria-current="page"':'')+'>Collection</a><a href="/browse">Search</a><a href="/">Home</a><a href="/account">Account</a>'+(cart?'<a href="/cart">Cart</a>':'')+'</nav><span class="preview">Private preview</span></header>'+body+
  '<footer class="shop-footer"><strong>'+esc(brand.name)+'</strong><p>Private product review. Purchases are disabled.</p></footer></body></html>',
  {status,headers:{...headers,...(cart?{'Referrer-Policy':'same-origin'}:{}),'Content-Type':'text/html; charset=utf-8'}});
export const usd=n=>'USD '+(n/100).toFixed(2);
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
function render(data,url,brand,selection,env){
  const cart=localCartEnabled(env);
  if(data.list){
    const pageLink=(n,name)=>{const p=new URLSearchParams(url.searchParams);p.set('page',n);return link({path:url.pathname+'?'+p.toString(),name});};
    const form=data.filters?searchForm(data):'<p><a class="button" href="/browse">Search & filter</a></p>';
    return html('en',data.heading,data.intro?'<meta name="description" content="'+esc(data.intro)+'">':'',
      '<main class="shop-main"><div class="intro"><div><h1>'+esc(data.heading)+'</h1>'+(data.intro?'<p>'+esc(data.intro)+'</p>':'<p>Browse approved product previews and current recorded prices.</p>')+'</div></div>'+form+
      (data.filters?'<div class="filter-summary"><span>'+esc(data.total)+' products</span><a href="/browse">Clear filters</a></div>':'')+
      (data.list.length?'<div class="catalog-grid">'+data.list.map(card).join('')+'</div>':'<div class="empty"><h2>No products found</h2><p>Try another search or return to the full collection.</p><a href="/collection">View collection</a></div>')+
      '<nav class="pagination" aria-label="Pagination">'+(data.page>1?pageLink(data.page-1,'Previous'):'')+'<span>Page '+esc(data.page)+' of '+esc(data.count)+'</span>'+(data.page<data.count?pageLink(data.page+1,'Next'):'')+'</nav></main>',brand,true,cart);
  }
  const {page,policy,prices,image,links,variants}=data;
  const {metadata,locale}=page;
  const canonical=new URL(policy.canonical);
  const webp=derivatives(image);
  const side=parseInt(webp.at(-1));
  const hasImage=Number.isSafeInteger(side)&&side>0;
  const meta='<meta name="description" content="'+esc(metadata.description)+'"><link rel="canonical" href="'+esc(canonical.href)+'">'+
    Object.entries(policy.alternates).map(([lang,path])=>'<link rel="alternate" hreflang="'+esc(lang)+'" href="'+esc(new URL(path,canonical).href)+'">').join('')+
    '<meta property="og:title" content="'+esc(metadata.socialTitle)+'"><meta property="og:description" content="'+esc(metadata.socialDescription)+'">'+
    '<meta property="og:type" content="product"><meta property="og:url" content="'+esc(canonical.href)+'">'+
    '<meta property="og:locale" content="'+esc(locale)+'">'+
    (hasImage?'<meta property="og:image" content="'+esc(new URL(page.path,canonical).href)+'/image"><meta property="og:image:alt" content="'+esc(image.alt)+'">':'')+
    '<script type="application/ld+json">'+JSON.stringify(page.schema).replaceAll('<','\\u003c')+'</script>';
  const selectedImage=selection?selection.image:image;
  const selectedWebp=derivatives(selectedImage),selectedAvif=derivatives(selectedImage,'avif');
  const selectedSide=parseInt(selectedWebp.at(-1));
  const mediaQuery=selection?.media!=null?'&amp;media='+selection.media+'&amp;revision='+data.revision:'';
  const srcset=(files,format)=>files.map((file,i)=>esc(page.path)+'/image?format='+format+(i===0&&files.length>1?'&amp;size=small':'')+mediaQuery+' '+parseInt(file)+'w').join(', ');
  const picture=!Number.isSafeInteger(selectedSide)||selectedSide<=0?'<p>Product image unavailable</p>':'<picture>'+
    (selectedAvif.length?'<source type="image/avif" srcset="'+srcset(selectedAvif,'avif')+'" sizes="(max-width:650px) 100vw, 55vw">':'')+
    '<img width="'+selectedSide+'" height="'+selectedSide+'" alt="'+esc(selectedImage.alt)+'" src="'+esc(page.path)+'/image'+(mediaQuery?'?'+mediaQuery.slice(5):'')+'" srcset="'+srcset(selectedWebp,'webp')+'" sizes="(max-width:650px) 100vw, 55vw"></picture>';
  const variant=selection?.variant??page.variants[0];
  const selectedPrice=prices[variant.productID];
  const canAdd=cart&&env.MEDUSA_CART_VARIANT_IDS.split(',').includes(variant.productID)&&selectedPrice.available>0;
  const add=canAdd?'<form method="post" action="/cart"><input type="hidden" name="variant" value="'+esc(variant.productID)+'">'+
    '<button class="button" name="action" value="add" type="submit">Add to test cart</button></form>':'';
  const variantHref=(id,media)=>{const q=new URLSearchParams({variant:id});if(media!=null)q.set('media',media);return esc(page.path+'?'+q);};
  const gallery=selection?.gallery??[];
  const controls=gallery.length>1?'<nav class="gallery-choices" aria-label="Product images">'+gallery.map((g,i)=>
    '<a href="'+variantHref(variant.productID,g.index)+'"'+(g.index===selection.media?' aria-current="true"':'')+'>'+esc(g.alt||'Decorative view '+(i+1))+'</a>').join('')+'</nav>':'';
  return html(locale,metadata.title,meta,'<main class="shop-main" data-revision="'+esc(data.revision)+'"><nav class="breadcrumbs" aria-label="Breadcrumb"><a href="/collection">Products</a><span>/</span><span>'+esc(page.name)+'</span></nav>'+
    '<div class="detail"><div class="product-visual">'+picture+controls+'</div><section><h1>'+esc(page.name)+'</h1><p>'+esc(metadata.description)+'</p><div class="selected-variant"><strong>'+esc(variant.name)+'</strong><p class="price">'+usd(selectedPrice.amount)+'</p><p>'+ (selectedPrice.available>0?esc(selectedPrice.available)+' available':'Out of stock')+'</p></div><h2 class="variant-heading">Choose variant</h2><ul class="variant-list">'+
    page.variants.map(v=>{
      const price=prices[v.productID];
      return '<li><a href="'+variantHref(v.productID)+'"'+(v.productID===variant.productID?' aria-current="true"':'')+'>'+esc(v.name)+'<small>'+esc(v.sku)+'</small></a><span class="price">'+usd(price.amount)+'<small>'+
        (price.available?esc(price.available)+' available':'Out of stock')+'</small></span></li>';
    }).join('')+'</ul>'+(variants.length?'<nav class="links" aria-label="Variants">'+variants.map(link).join('')+'</nav>':'')+
    add+'<p class="notice">Private preview. Checkout disabled.</p>'+
    (page.sections||[]).map(({label,text})=>'<section><h2>'+esc(label)+'</h2>'+
      text.split(/\r?\n/).filter(Boolean).map(line=>line.startsWith('## ')?'<h3>'+esc(line.slice(3))+'</h3>':'<p>'+esc(line)+'</p>').join('')+
      '</section>').join('')+
    (links.length?'<section class="related"><h2>Related products</h2><nav class="links" aria-label="Related products">'+links.map(link).join('')+'</nav></section>':'')+'</section></div></main>',brand,false,cart);
}
function detailSelection(data,params){
  if(!Array.isArray(data.page?.variants)||!data.page.variants.length||!Number.isSafeInteger(data.revision)||data.revision<1)throw Error('Variant data unavailable');
  const requested=params.get('variant');
  const variant=requested===null?data.page.variants[0]:data.page.variants.find(v=>v.productID===requested);
  if(!variant||params.getAll('variant').length>1||params.getAll('media').length>1)return null;
  for(const v of data.page.variants){
    const price=data.prices[v.productID];
    if(!Number.isSafeInteger(price?.amount)||price.amount<0||!Number.isSafeInteger(price?.available)||price.available<0)throw Error('Invalid prices');
  }
  const assignments=data.gallery??[];
  if(!Array.isArray(assignments)||assignments.length>20||new Set(assignments.map(g=>g?.index)).size!==assignments.length||
    assignments.some(g=>!g||mediaIndex(String(g.index))!==g.index||!['primary','detail','decorative'].includes(g.role)||typeof g.alt!=='string'||
      (g.variant&&!data.page.variants.some(v=>v.productID===g.variant))))throw Error('Invalid gallery');
  const gallery=assignments.filter(g=>!g.variant||g.variant===variant.productID);
  const raw=params.get('media');
  const media=raw===null?(gallery.find(g=>g.variant===variant.productID&&g.role!=='decorative')??gallery.find(g=>g.role==='primary')??gallery[0])?.index??null:mediaIndex(raw);
  if(raw!==null&&(media===null||!gallery.some(g=>g.index===media)))return null;
  return {variant,gallery,media,image:media===null&&data.gallery?null:data.image};
}
export async function productPage(request,{env=process.env,fetchImpl=fetch}={}){
  if(!privateProductAccess(request.headers.get('authorization'),env))
    return new Response('Private preview',{status:401,headers:{...headers,'WWW-Authenticate':'Basic realm="Private product review"'}});
  try{
    const url=new URL(request.url),image=url.pathname.endsWith('/image');
    let path=image?url.pathname.slice(0,-6):['/collection','/browse'].includes(url.pathname)?url.pathname+url.search:url.pathname;
    if(image){
      const keys=[...url.searchParams.keys()],media=url.searchParams.get('media'),revision=url.searchParams.get('revision');
      if(new Set(keys).size!==keys.length||keys.some(k=>!['size','format','media','revision'].includes(k))||
        !['webp','avif'].includes(url.searchParams.get('format')??'webp')||!['small','large'].includes(url.searchParams.get('size')??'large')||
        ((media!==null||revision!==null)&&(mediaIndex(media)===null||!revision||!/^[1-9][0-9]*$/.test(revision)||!Number.isSafeInteger(Number(revision)))))
        return new Response('Invalid image request',{status:404,headers});
      if(media!==null)path+='?media='+media+'&revision='+revision;
    }
    const res=await readProductProjection(path,env,fetchImpl);
    if(res.status===404)return new Response('Not found',{status:404,headers});
    if(!res.ok)throw Error();
    const data=await res.json();
    if(data.gone)return new Response('Archived',{status:410,headers});
    if(data.redirect){if(image&&url.searchParams.has('media'))return new Response('Not found',{status:404,headers});if(!internalPath(data.redirect))throw Error();return new Response(null,{status:308,headers:{...headers,Location:data.redirect+(image?'/image':'')}});}
    if(image){
      if(!data.image)return new Response('Image unavailable',{status:503,headers});
      const format=url.searchParams.get('format')??'webp',size=url.searchParams.get('size')??'large';
      if(url.searchParams.has('media')&&(data.selectedMedia!==Number(url.searchParams.get('media'))||data.revision!==Number(url.searchParams.get('revision'))))throw Error('Image revision mismatch');
      const names=derivatives(data.image,format),name=size==='small'?names[0]:names.at(-1);
      if(!name)return new Response('Image unavailable',{status:503,headers});
      return new Response(Buffer.from(data.image.files[name],'base64'),{headers:{...headers,'Content-Type':'image/'+format}});
    }
    let selection=null;
    if(!data.list){
      selection=detailSelection(data,url.searchParams);
      if(!selection)return new Response('Not found',{status:404,headers});
      if(selection.media!==null&&selection.media!==data.selectedMedia){
        const selected=await readProductProjection(path+'?media='+selection.media+'&revision='+data.revision,env,fetchImpl);
        if(!selected.ok)throw Error('Image unavailable');
        const projection=await selected.json();
        if(projection.gone||projection.redirect||projection.revision!==data.revision||projection.selectedMedia!==selection.media)throw Error('Image revision mismatch');
        selection.image=projection.image;
      }
    }
    const brand=await readBrand({...env,STOREFRONT_BRAND_PROFILE:'default'},fetchImpl);
    return render(data,url,brand,selection,env);
  }catch{return new Response('Preview unavailable',{status:503,headers});}
}
