import {findProduct,productPath} from './catalog-intelligence.mjs';

const reserved=new Set(['admin','api','products','checkout','login','draft','robots','sitemap','orders','account','cart','search','assets','_next']);
export function routePath(slug,locale){
  if(typeof slug!=='string'||!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)||slug.length>160||reserved.has(slug)||
     !/^[a-z]{2}(-[A-Z]{2})?$/.test(locale))return null;
  return '/'+locale.toLowerCase()+'/products/'+slug;
}

export async function reserveRoute(c,row,locale,slug,operation,actor){
  const path=routePath(slug,locale);
  if(!path)return false;
  const key=[row.id,locale];
  await c.query('SELECT pg_advisory_xact_lock(784211004)');
  const {rows:[owner]}=await c.query('SELECT * FROM wearable_draft.product_route WHERE path=$1',[path]);
  if(owner&&(owner.product_id!==row.id||owner.locale!==locale))return false;
  if(owner?.current)return true;
  const {rows:[current]}=await c.query(`SELECT path FROM wearable_draft.product_route
    WHERE product_id=$1 AND locale=$2 AND current FOR UPDATE`,key);
  const legacy=locale==='en'&&findProduct(row.legacy_key)?productPath(row.legacy_key):null;
  const previous=current?.path??legacy;
  if(!current&&legacy)await c.query(`INSERT INTO wearable_draft.product_route
    (product_id,locale,path,current,revision) VALUES ($1,$2,$3,false,0)`,[...key,legacy]);
  await c.query(`UPDATE wearable_draft.product_route SET current=false WHERE product_id=$1 AND locale=$2 AND current`,key);
  await c.query(`INSERT INTO wearable_draft.product_route(product_id,locale,path,current,revision)
    VALUES ($1,$2,$3,true,$4) ON CONFLICT(path) DO UPDATE SET current=true,revision=$4,changed_at=now()`,
    [...key,path,row.revision]);
  await c.query(`INSERT INTO wearable_draft.product_route_event
    (product_id,locale,operation,previous,path,revision,actor) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
    [...key,operation,previous,path,row.revision,actor.id]);
  return true;
}

// Redirects always resolve against the single current row, never another redirect.
export async function routesFor(c,id){
  return (await c.query(`SELECT r.path,r.locale,r.revision,CASE WHEN NOT r.current THEN target.path END AS redirect
    FROM wearable_draft.product_route r JOIN wearable_draft.product_route target
    ON target.product_id=r.product_id AND target.locale=r.locale AND target.current
    WHERE r.product_id=$1 ORDER BY r.locale,r.current DESC,r.path`,[id])).rows;
}
