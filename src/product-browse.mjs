// Private browse queries never become indexable curated facet routes.
const sorts = new Set(['name','price-asc','price-desc']);
const compact = value => typeof value === 'string' ? value.trim() : '';
export function collectionItem(snapshot,page,live){
  const values=Object.values(live),amounts=values.map(v=>v.amount),available=values.reduce((n,v)=>n+v.available,0);
  if(!amounts.length||amounts.some(v=>!Number.isSafeInteger(v)||v<0))throw Error('Unverified catalog price');
  if(values.some(v=>!Number.isSafeInteger(v.available)||v.available<0)||!Number.isSafeInteger(available))throw Error('Unverified catalog stock');
  const primary=snapshot.fields.gallery?.find(g=>g.role==='primary');
  return {name:page.name,path:page.path,description:page.metadata.description,
    category:compact(snapshot.fields.category),available,
    minAmount:Math.min(...amounts),maxAmount:Math.max(...amounts),image:!!primary};
}
export function browseQuery(path){
  if(typeof path!=='string'||path.length>512||!(path==='/browse'||path.startsWith('/browse?')))return null;
  const url=new URL(path,'https://store.internal'),p=url.searchParams;
  const keys=[...p.keys()];
  if(new Set(keys).size!==keys.length||keys.some(k=>!['q','category','sort','stock','page'].includes(k)))return null;
  const q=compact(p.get('q')),category=compact(p.get('category')),sort=p.get('sort')??'name',stock=p.get('stock')??'',page=p.get('page')??'1';
  if(q.length>100||category.length>120||!sorts.has(sort)||!['','available'].includes(stock)||! /^[1-9]\d?$/.test(page))return null;
  return {q,category,sort,stock,page:Number(page)};
}
export async function browseProducts(rows,path,readCommerce){
  const filters=browseQuery(path);if(!filters)return null;
  const candidates=rows.flatMap(({snapshot:s})=>{
    const page=s.pages.find(p=>p.locale==='en'&&!p.path.includes('/variant/'));
    return page?[{s,page,category:compact(s.fields.category)}]:[];
  });
  const categories=[...new Set(candidates.map(p=>p.category).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'en'));
  const query=filters.q.toLowerCase();
  const chosen=candidates.filter(({page,category})=>(!filters.category||category===filters.category)&&
    (!query||[page.name,page.metadata.description,category].some(v=>compact(v).toLowerCase().includes(query))));
  const items=[];
  for(const {s,page} of chosen){const item=collectionItem(s,page,await readCommerce(s));if(!filters.stock||item.available>0)items.push(item);}
  const cmp=(a,b)=>a.name.localeCompare(b.name,'en')||a.path.localeCompare(b.path,'en');
  items.sort((a,b)=>filters.sort==='price-asc'?(a.minAmount-b.minAmount||cmp(a,b)):
    filters.sort==='price-desc'?(b.minAmount-a.minAmount||cmp(a,b)):cmp(a,b));
  const count=Math.max(1,Math.ceil(items.length/20));if(filters.page>count)return null;
  return {heading:'Browse products',list:items.slice((filters.page-1)*20,filters.page*20),page:filters.page,count,total:items.length,filters,categories};
}
