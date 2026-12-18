// Each input is a projection. Never carry provider credentials or editorial notes.
function index(rows, key) {
  const groups = new Map();
  for (const row of rows) {
    const id = key(row);
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(row);
  }
  return groups;
}

export function compareIdentities({expected, commerce, drafts, pages, cms, storefront}) {
  const sku = r => r.sku;
  const page = r => JSON.stringify([r.key,r.locale]);
  const option = r => JSON.stringify([r.key,r.option]);
  const native = index(commerce, sku), draft = index(drafts, sku);
  const editorial = index(pages,page), payload = index(cms,page);
  const variants = index(commerce,r => r.variantId);
  const products = index(commerce,r => r.key);
  const owners = index(commerce,r => r.productId);
  const documents = index(cms,r => r.documentId);
  const routes = index(storefront,option);
  const expectedSku = index(expected,sku);
  const expectedOption = index(expected,option);
  const rows = expected.map(item => {
    const issues = [];
    function unique(map,key,name) {
      const matches = map.get(key);
      if (matches?.length === 1) return matches[0];
      issues.push((matches ? 'duplicate-' : 'missing-') + name);
    }
    const {key,locale,sku} = item;
    unique(expectedSku,sku,'sku');
    unique(expectedOption,option(item),'option');
    const v = unique(native,sku,'commerce');
    const d = unique(draft,sku,'draft');
    const p = unique(payload,page(item),'payload');
    unique(editorial,page(item),'editorial');
    unique(routes,option(item),'storefront');
    if (!key || !locale || !sku?.trim()) issues.push('invalid-identity');
    if (v && (!v.variantId || !v.productId || v.key !== key ||
        variants.get(v.variantId).length !== 1 ||
        products.get(key).some(r => r.productId !== v.productId) ||
        owners.get(v.productId).some(r => r.key !== key))) issues.push('ambiguous-commerce');
    if (d && (d.option !== item.option || d.finish !== item.finish)) issues.push('draft-mismatch');
    if (p && (!p.documentId || documents.get(p.documentId).length !== 1 ||
        (p.productId && p.productId !== v?.productId))) issues.push('ambiguous-payload');
    return {key,locale,sku,productId:v?.productId,variantId:v?.variantId,documentId:p?.documentId,issues};
  });
  const extras = [...new Set([...native.keys(),...draft.keys()].filter(k => !expectedSku.has(k)))];
  return {rows,extras,blocked:rows.filter(r=>r.issues.length).length};
}

export function requireIdentities(report) {
  if (!report.rows.length || report.blocked || report.extras.length || report.rows.some(r=>r.issues.length))
    throw Error('Resolve product identity discrepancies before writing');
  return report.rows;
}
