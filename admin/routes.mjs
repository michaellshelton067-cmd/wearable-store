// The server and the signed-in browser use the same allowlist. API permissions
// are checked independently on every request.
const screens=new Map([
  ['/', 'overview'],
  ['/admin', 'overview'],
  ['/admin/products', 'products'],
  ['/admin/products/new', 'product-editor'],
  ['/admin/orders', 'orders'],
  ['/admin/media', 'media'],
  ['/admin/editorial', 'editorial'],
  ['/admin/seo', 'discoverability'],
  ['/admin/seo/readiness', 'seo-readiness'],
  ['/admin/variants', 'catalog'],
  ['/admin/variants/edit', 'editor'],
  ['/admin/inventory', 'inventory'],
  ['/admin/margins', 'margin'],
  ['/admin/history', 'audit'],
  ['/admin/payments', 'payments'],
  ['/admin/payments/ledger', 'payments']
]);

export function adminRoute(path){
  if(screens.has(path))return screens.get(path);
  if(/^\/admin\/products\/[A-Za-z0-9_-]{1,96}\/(edit|duplicate)$/.test(path))return 'product-editor';
  if(/^\/admin\/customers(?:\/(?:new|[a-f0-9-]{36}))?$/.test(path))return 'customers';
  if(/^\/admin\/payments\/transactions(?:\/[a-f0-9-]{36})?$/.test(path)||
     /^\/admin\/settings\/payments(?:\/(?:stripe|paypal))?$/.test(path))return 'payments';
  return null;
}
