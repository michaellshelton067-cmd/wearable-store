import {createHash} from 'node:crypto';
export function reportMapping(env=process.env){
  if(env.PRODUCT_EXTERNAL_READS!=='enabled'||!env.PRODUCT_REPORT_TARGETS||!env.PRODUCT_SEARCH_READ_TOKEN)return null;
  return createHash('sha256').update(JSON.stringify([env.PRODUCT_VERIFIED_HOST,env.PRODUCT_REPORT_TARGETS])).digest('hex');
}
const number=n=>typeof n==='number'&&Number.isFinite(n)&&n>=0?n:null;
const record=data=>data.rows?.[0];
export function comparison(now,previous){
  if(!now||!previous||now.days!==previous.days||!now.days)return null;
  return {clickChange:now.clicks===null||previous.clicks===null?null:now.clicks-previous.clicks,
    ctrChange:now.ctr===null||previous.ctr===null?null:now.ctr-previous.ctr};
}
export async function externalReports(id,{env=process.env,send=fetch,clock=new Date()}={}){
  const result={source:send===fetch?'authorized provider read':'test fixture',search:null,indexing:null,field:null,merchant:null};
  if(env.PRODUCT_EXTERNAL_READS!=='enabled'||!env.PRODUCT_REPORT_TARGETS)return {...result,source:'disabled'};
  const target=JSON.parse(env.PRODUCT_REPORT_TARGETS)[id];
  if(!target)return {...result,source:'unmapped'};
  const url=new URL(target.url);
  if(url.protocol!=='https:'||url.host!==env.PRODUCT_VERIFIED_HOST||url.username||url.password||url.search||url.hash||
    url.port||url.hostname.endsWith('.internal')||url.hostname.endsWith('.invalid'))throw Error('Unapproved reporting target');
  async function request(endpoint,body,headers){
    const response=await send('https://'+endpoint,{method:'POST',redirect:'error',cache:'no-store',
      headers:{'Content-Type':'application/json',...headers},signal:AbortSignal.timeout(8000),body:JSON.stringify(body)});
    if(!response.ok)throw Error('Provider unavailable');
    return response.json();
  }
  const date=days=>new Date(clock.getTime()-days*86400000).toISOString().slice(0,10);
  const tasks=[];
  if(env.PRODUCT_SEARCH_READ_TOKEN){
    const auth={Authorization:'Bearer '+env.PRODUCT_SEARCH_READ_TOKEN},site=url.origin+'/';
    const period=async offset=>{
      const startDate=date(offset+27),endDate=date(offset);
      const row=record(await request('www.googleapis.com/webmasters/v3/sites/'+encodeURIComponent(site)+'/searchAnalytics/query',
        {startDate,endDate,dimensionFilterGroups:[{filters:[{dimension:'page',operator:'equals',expression:url.href}]}]},auth));
      return row?{startDate,endDate,days:28,clicks:number(row.clicks),impressions:number(row.impressions),
        ctr:number(row.ctr),position:number(row.position)}:null;
    };
    tasks.push(Promise.all([period(4),period(32)]).then(([current,previous])=>{
      result.search={current,previous,comparison:comparison(current,previous)};
    }));
    tasks.push(request('searchconsole.googleapis.com/v1/urlInspection/index:inspect',
      {inspectionUrl:url.href,siteUrl:site},auth).then(data=>{
      result.indexing=data.inspectionResult?.indexStatusResult?.verdict??null;
    }));
  }
  if(env.PRODUCT_CRUX_KEY)tasks.push(request('chromeuxreport.googleapis.com/v1/records:queryRecord',
    {url:url.href,metrics:['largest_contentful_paint','interaction_to_next_paint','cumulative_layout_shift']},
    {'X-Goog-Api-Key':env.PRODUCT_CRUX_KEY}).then(data=>{
      const metrics=data.record?.metrics;
      const p75=key=>{
        const value=metrics?.[key]?.percentiles?.p75;
        return number(typeof value==='string'&&/^\d+(\.\d+)?$/.test(value)?Number(value):value);
      };
      if(metrics)result.field={lcpMs:p75('largest_contentful_paint'),inpMs:p75('interaction_to_next_paint'),cls:p75('cumulative_layout_shift')};
    }));
  if(env.PRODUCT_MERCHANT_TOKEN&&/^\d+$/.test(env.PRODUCT_MERCHANT_ACCOUNT||'')&&/^[a-zA-Z0-9_.-]{1,100}$/.test(target.offer||'')){
    tasks.push(request('merchantapi.googleapis.com/reports/v1/accounts/'+env.PRODUCT_MERCHANT_ACCOUNT+'/reports:search',
      {query:"SELECT offer_id, aggregated_reporting_context_status FROM product_view WHERE offer_id = '"+target.offer+"'"},
      {Authorization:'Bearer '+env.PRODUCT_MERCHANT_TOKEN}).then(data=>{
        result.merchant=data.results?.[0]?.productView?.aggregatedReportingContextStatus??null;
      }));
  }
  if(!tasks.length)return {...result,source:'disabled'};
  const responses=await Promise.allSettled(tasks);
  result.unavailable=responses.filter(r=>r.status==='rejected').length;
  return result;
}
