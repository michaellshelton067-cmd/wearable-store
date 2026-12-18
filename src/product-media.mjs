import {findProduct} from './catalog-intelligence.mjs';

// All views use the bundled schematic. Editors cannot supply markup or URLs.
export const views = ['angled', 'overhead', 'detail'];

export function mediaChange(id, patch) {
  if (!findProduct(id)) throw Error('Unknown page');
  if (!patch || !Number.isSafeInteger(patch.revision) || patch.revision < 0 ||
      patch.revision >= 2147483647) throw Error('Expected revision is required');
  if (Object.keys(patch).some(k => !['revision','view','alt','caption'].includes(k)) ||
      !views.includes(patch.view) || typeof patch.alt !== 'string' ||
      !patch.alt.trim() || patch.alt.length > 160 ||
      typeof patch.caption !== 'string' || patch.caption.length > 240) {
    throw Error('Invalid product media');
  }
  return [id,patch.revision + 1,patch.view,patch.alt.trim(),patch.caption.trim(),new Date().toISOString()];
}

export function mediaHistory(id, rows) {
  const product = findProduct(id);
  if (!product) throw Error('Unknown page');
  return {views, versions:[...rows, {
    page_id:id, revision:0, view:'angled', alt:'Schematic ring illustration, '+product.name+' finish',
    caption:'', created_at:null
  }]};
}

export function sqliteMedia(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS product_media(
    page_id TEXT NOT NULL, revision INTEGER NOT NULL, view TEXT NOT NULL,
    alt TEXT NOT NULL, caption TEXT NOT NULL, created_at TEXT NOT NULL,
    PRIMARY KEY(page_id,revision))`);
  return {
    latest:()=>db.prepare('SELECT * FROM product_media WHERE (page_id,revision) IN (SELECT page_id,MAX(revision) FROM product_media GROUP BY page_id)').all(),
    history:id=>mediaHistory(id,db.prepare('SELECT * FROM product_media WHERE page_id=? ORDER BY revision DESC LIMIT 50').all(id)),
    update(id,patch) {
      const values=mediaChange(id,patch);
      const row=db.prepare(`INSERT INTO product_media(page_id,revision,view,alt,caption,created_at)
        SELECT ?,?,?,?,?,? WHERE COALESCE((SELECT MAX(revision) FROM product_media WHERE page_id=?),0)=?
        RETURNING *`).get(...values,id,patch.revision);
      if (!row) throw Error('Revision conflict; reload the record');
      return row;
    }
  };
}

export function postgresMedia(pool) {
  return {
    latest:async()=> (await pool.query('SELECT DISTINCT ON (page_id) * FROM wearable_draft.product_media ORDER BY page_id,revision DESC')).rows,
    history:async id=>mediaHistory(id,(await pool.query('SELECT * FROM wearable_draft.product_media WHERE page_id=$1 ORDER BY revision DESC LIMIT 50',[id])).rows),
    async update(id,patch) {
      // The primary key also rejects two writers that saw the same snapshot.
      const result=await pool.query(`INSERT INTO wearable_draft.product_media(page_id,revision,view,alt,caption,created_at)
        SELECT $1,$2::integer,$3,$4,$5,$6
        WHERE COALESCE((SELECT MAX(revision) FROM wearable_draft.product_media WHERE page_id=$1),0)=$2::integer-1
        ON CONFLICT DO NOTHING RETURNING *`, mediaChange(id,patch));
      if (!result.rowCount) throw Error('Revision conflict; reload the record');
      return result.rows[0];
    }
  };
}
