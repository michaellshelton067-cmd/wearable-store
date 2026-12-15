import {sqliteMedia} from './product-media.mjs';
import {DatabaseSync} from 'node:sqlite';
import {products,productPath,validGtin} from './catalog-intelligence.mjs';
const keys=['title','description','keyword','review_note'];
export function openEditorial(path=':memory:'){
 const db=new DatabaseSync(path);db.exec(`PRAGMA busy_timeout=5000; CREATE TABLE IF NOT EXISTS editorial(page_id TEXT PRIMARY KEY,title TEXT NOT NULL DEFAULT '',description TEXT NOT NULL DEFAULT '',keyword TEXT NOT NULL DEFAULT '',review_note TEXT NOT NULL DEFAULT '',revision INTEGER NOT NULL DEFAULT 0,updated_at TEXT);`);
 db.exec(`CREATE TABLE IF NOT EXISTS editorial_audit(
  page_id TEXT NOT NULL,revision INTEGER NOT NULL,changed_fields TEXT NOT NULL,
  created_at TEXT NOT NULL,PRIMARY KEY(page_id,revision))`);
 const seed=db.prepare('INSERT OR IGNORE INTO editorial(page_id) VALUES(?)');for(const p of products)seed.run(p.id);
 const get=id=>db.prepare('SELECT * FROM editorial WHERE page_id=?').get(id);
 const list=()=>db.prepare('SELECT * FROM editorial ORDER BY page_id').all().map(r=>({...r,path:productPath(r.page_id),indexing_enabled:false}));
 function update(id,patch){if(!get(id))throw Error('Unknown page');if(!patch||typeof patch!=='object'||Array.isArray(patch)||!Number.isSafeInteger(patch.revision)||patch.revision<0||Object.keys(patch).some(k=>k!=='revision'&&!keys.includes(k)))throw Error('Invalid editorial revision or field');const fields=keys.filter(k=>Object.hasOwn(patch,k));if(!fields.length)throw Error('No changes supplied');for(const k of fields){const max={title:120,description:320,keyword:120,review_note:1000}[k];if(typeof patch[k]!=='string'||patch[k].length>max)throw Error('Invalid '+k+' length');}
  db.exec('BEGIN IMMEDIATE');
  try{
   const before=get(id);
   if(before.revision!==patch.revision)throw Error('Revision conflict; reload the record');
   const changed=fields.filter(k=>before[k]!==patch[k].trim());
   const now=new Date().toISOString();
   db.prepare(`UPDATE editorial SET ${fields.map(k=>k+'=?').join(',')}, revision=revision+1,updated_at=? WHERE page_id=? AND revision=?`)
    .run(...fields.map(k=>patch[k].trim()),now,id,patch.revision);
   db.prepare('INSERT INTO editorial_audit(page_id,revision,changed_fields,created_at) VALUES(?,?,?,?)')
    .run(id,patch.revision+1,JSON.stringify(changed),now);
   const updated=get(id);
   db.exec('COMMIT');
   return updated;
  }catch(error){db.exec('ROLLBACK');throw error;}
 }
 const audit=()=>db.prepare(`
  SELECT 'editorial' AS kind,page_id,revision AS new_revision,changed_fields,created_at FROM editorial_audit
  UNION ALL SELECT 'media',page_id,revision,'["artwork"]',created_at FROM product_media
  ORDER BY created_at DESC,new_revision DESC LIMIT 100`).all();
 return {list,update,audit,media:sqliteMedia(db),close:()=>db.close()};
}
export function workspaceStatus(rows,pages){const counts={gtin:0,stock:0,retail:0,cost:0,source:0};const audit=rows.map(r=>{const checks={gtin:validGtin(r.gtin),stock:Number.isSafeInteger(r.stock_quantity)&&r.stock_quantity>=0,retail:Number.isSafeInteger(r.retail_price_cents)&&r.retail_price_cents>0,cost:Number.isSafeInteger(r.supplier_cost_cents)&&r.supplier_cost_cents>=0,source:typeof r.source_note==='string'&&!!r.source_note.trim()};for(const k of Object.keys(checks))if(checks[k])counts[k]++;return {sku:r.sku,missing:Object.keys(checks).filter(k=>!checks[k]),fields_complete:Object.values(checks).every(Boolean),publication_enabled:false};});return {mode:'private-development',total:rows.length,counts,fields_complete:audit.filter(r=>r.fields_complete).length,publication_enabled:false,checkout_enabled:false,editorial_count:pages.length,editorial_filled:pages.filter(p=>p.title&&p.description&&p.review_note).length,audit,integrations:['Medusa','PostgreSQL','Payload CMS','Google Merchant API','Search Console','GA4','Google Ads'].map(name=>({name,status:'not_connected'}))};}
