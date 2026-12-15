import pg from 'pg';
import {catalog} from '../src/commerce.mjs';
import {products} from '../storefront/lib/catalog.mjs';
import {compareIdentities} from '../src/product-identity.mjs';
import {pathToFileURL} from 'node:url';

async function read(database, sql) {
  const db = new pg.Client({host:'127.0.0.1',database,user:'ci',options:'-c default_transaction_read_only=on'});
  try {
    await db.connect();
    return (await db.query(sql)).rows;
  } finally { await db.end(); }
}

export async function fixtureReport(database='wearable_catalog', editorial='wearable_payload') {
  const [drafts,pages,commerce,cms] = await Promise.all([
    read(database,'SELECT sku,finish,size AS option FROM wearable_draft.variants'),
    read(database,"SELECT page_id AS key,'en' AS locale FROM wearable_draft.editorial"),
    read('wearable_medusa',`SELECT p.id AS "productId",v.id AS "variantId",v.sku,
      substring(p.handle from 11) AS key FROM product p LEFT JOIN product_variant v
      ON v.product_id=p.id AND v.deleted_at IS NULL
      WHERE p.deleted_at IS NULL AND p.handle LIKE 'draft-or5-%'`),
    read(editorial,`SELECT id AS "documentId",page_id AS key,'en' AS locale FROM seo_pages`)
  ]);
  const expected = catalog.map(({id:key,size:option,sku,finish})=>({key,option,sku,finish,locale:'en'}));
  const storefront = products.flatMap(p=>p.sizes.map(option=>({key:p.id,option})));
  return compareIdentities({expected,storefront,drafts,pages,commerce,cms});
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const report = await fixtureReport();
  console.log(JSON.stringify(report,null,2));
  if (report.blocked || report.extras.length) process.exitCode=1;
}
