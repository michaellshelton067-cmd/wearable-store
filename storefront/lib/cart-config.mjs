// The private preview must use the same disposable identity provider as the cart.
export function localCartEnabled(env=process.env){
  if(env.CI!=='true'||env.STACK_CI_TEST!=='true'||env.NATIVE_CART_SANDBOX_ENABLED!=='true'||
    env.CUSTOMER_AUTH_ENABLED!=='true'||env.RAILWAY_ENVIRONMENT_ID||env.RAILWAY_PUBLIC_DOMAIN||env.RAILWAY_TCP_PROXY_DOMAIN)return false;
  try{
    const db=new URL(env.CUSTOMER_DATABASE_URL);
    const local=value=>{const url=new URL(value);return value===url.origin&&url.protocol==='http:'&&url.hostname==='127.0.0.1'&&!!url.port;};
    return [env.CUSTOMER_ALLOWED_ORIGIN,env.PRODUCT_CATALOG_URL??env.PRODUCT_ADMIN_URL,env.MEDUSA_CART_URL].every(local)&&
      db.hostname==='127.0.0.1'&&['postgres:','postgresql:'].includes(db.protocol)&&!db.search&&!db.hash&&
      ['/wearable_catalog','/wearable_cart_ci'].includes(db.pathname)&&env.MEDUSA_CUSTOMER_URL===env.MEDUSA_CART_URL&&
      !!env.MEDUSA_CART_PUBLISHABLE_KEY&&env.MEDUSA_CART_PUBLISHABLE_KEY===env.MEDUSA_PUBLISHABLE_KEY&&
      !!env.MEDUSA_CART_CHANNEL_ID&&!!env.MEDUSA_CART_REGION_ID&&!!env.MEDUSA_CART_VARIANT_IDS;
  }catch{return false;}
}
