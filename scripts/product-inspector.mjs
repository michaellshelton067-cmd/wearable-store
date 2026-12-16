import {releasedCommerce} from '../src/product-publication.mjs';
import {chromium} from '../storefront/node_modules/playwright-core/index.mjs';
import {pathToFileURL} from 'node:url';
import pg from 'pg';

export async function inspectRendered(pool,origin,password,id){
  const url=new URL(origin);
  if(url.origin!==origin||url.hostname!=='127.0.0.1'||url.protocol!=='http:'||!['3196','3180'].includes(url.port)||
     !password||!/^[a-f0-9]{64}$/.test(password))throw Error('Local review credentials required');
  const {rows:[release]}=await pool.query("SELECT revision,snapshot FROM wearable_draft.product_release WHERE id=$1 AND state='active'",[id]);
  if(!release)throw Error('No active revision');
  const current=await releasedCommerce(release.snapshot);
  const browser=await chromium.launch({channel:process.platform==='win32'?'msedge':'chrome'});
  const results=[];
  try{
    for(const page of release.snapshot.pages){
      if(!/^\/[a-z-]+\/products\/[a-z0-9-]+(\/variant\/variant_[a-z0-9]+)?$/i.test(page.path))throw Error('Invalid private path');
      const policy=release.snapshot.discovery.pages.find(p=>p.path===page.path);
      for(const width of [390,1280]){
        const tab=await browser.newPage({viewport:{width,height:840},httpCredentials:{username:'preview',password,origin},
          serviceWorkers:'block'});
        await tab.route('**/*',route=>{
          const request=new URL(route.request().url());
          return request.origin===origin&&[page.path,page.path+'/image'].includes(request.pathname)?route.continue():route.abort();
        });
        await tab.addInitScript(()=>{
          window.lab={lcp:null,cls:null};
          if(PerformanceObserver.supportedEntryTypes.includes('largest-contentful-paint'))
            new PerformanceObserver(list=>{for(const e of list.getEntries())window.lab.lcp=e.startTime;})
              .observe({type:'largest-contentful-paint',buffered:true});
          if(PerformanceObserver.supportedEntryTypes.includes('layout-shift')){
            window.lab.cls=0;
            let start=0,last=0,sum=0;
            new PerformanceObserver(list=>{for(const e of list.getEntries()){
              if(e.hadRecentInput)continue;
              if(e.startTime-last>1000||e.startTime-start>5000){sum=0;start=e.startTime;}
              last=e.startTime;sum+=e.value;window.lab.cls=Math.max(window.lab.cls,sum);
            }}).observe({type:'layout-shift',buffered:true});
          }
        });
        const response=await tab.goto(origin+page.path,{timeout:20000});
        const html=await response.text();
        await tab.waitForFunction(()=>window.lab.lcp!==null,null,{timeout:2500}).catch(()=>{});
        const view=await tab.evaluate(()=>{
          const scripts=[...document.scripts].filter(s=>s.type!=='application/ld+json');
          return {...window.lab,canonical:document.querySelector('link[rel=canonical]')?.href,
            robots:document.querySelector('meta[name=robots]')?.content,
            title:document.title,description:document.querySelector('meta[name=description]')?.content,
            h1:[...document.querySelectorAll('h1')].map(h=>h.textContent),
            images:[...document.images].every(i=>i.naturalWidth&&i.hasAttribute('width')&&i.hasAttribute('height')&&i.hasAttribute('alt')),
            links:[...document.links].map(a=>a.getAttribute('href')),
            fits:document.documentElement.scrollWidth<=innerWidth,
            schema:JSON.parse(document.querySelector('script[type="application/ld+json"]')?.textContent||'null'),
            jsBytes:scripts.reduce((n,s)=>n+(s.src?performance.getEntriesByName(s.src)[0]?.decodedBodySize||0:new TextEncoder().encode(s.textContent).length),0)};
        });
        const lines=await tab.locator('main li').allTextContents();
        const commerce=page.variants.length===lines.length&&page.variants.every((v,index)=>{
          const item=current[v.productID];
          return item&&lines[index].includes(v.sku)&&lines[index].includes('USD '+(item.amount/100).toFixed(2))&&
            lines[index].endsWith(item.available?item.available+' available':'Out of stock');
        });
        const checks={commerce,status:response.status()===200,canonical:view.canonical===policy.canonical,
          robots:view.robots?.includes('noindex')&&response.headers()['x-robots-tag']?.includes('noindex'),
          metadata:view.title===page.metadata.title&&view.description===page.metadata.description,
          schema:JSON.stringify(view.schema)===JSON.stringify(page.schema),
          h1:view.h1.length===1&&view.h1[0]===page.name,images:view.images,viewport:view.fits,
          ssr:html.includes('<h1>')&&html.includes('application/ld+json'),
          links:view.links.length>0&&view.links.every(p=>/^\/(?!\/)/.test(p)),
          fresh:html.includes('data-revision="'+release.revision+'"')&&response.headers()['cache-control'].includes('no-store'),
          jsBudget:view.jsBytes<=150000};
        results.push({width,path:page.path,status:response.status(),checks,links:view.links.length,
          lab:{lcpMs:view.lcp,cls:view.cls,jsBytes:view.jsBytes,jsBudgetBytes:150000},field:null});
        await tab.close();
      }
    }
  }finally{await browser.close();}
  await pool.query(`INSERT INTO wearable_draft.product_inspection(id,revision,results) VALUES($1,$2,$3)
    ON CONFLICT(id,revision) DO UPDATE SET results=excluded.results,checked_at=now()`,[id,release.revision,JSON.stringify(results)]);
  return results;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const pool=new pg.Pool({host:'127.0.0.1',database:'wearable_product_ci',user:'ci'});
  try{
    const rows=await inspectRendered(pool,process.env.PRODUCT_INSPECT_ORIGIN,process.env.PRIVATE_PREVIEW_PASSWORD,process.argv[2]);
    console.log(JSON.stringify(rows));
    if(rows.some(r=>Object.values(r.checks).some(v=>v!==true)))process.exitCode=1;
  }finally{await pool.end();}
}
