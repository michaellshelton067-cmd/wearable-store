import {getBrand} from '../lib/get-brand.mjs';
import {headers} from 'next/headers';
import {homeCatalog} from '../lib/private-product-client.mjs';
import Link from 'next/link';
const money=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
function Price({item}){return <>{money.format(item.minAmount/100)}{item.maxAmount!==item.minAmount?' – '+money.format(item.maxAmount/100):''}</>}
export default async function Home(){
 const authorization=(await headers()).get('authorization');
 const [brand,catalog]=await Promise.all([getBrand(),homeCatalog(authorization)]);
 const featured=catalog.products.find(p=>p.image);
 return <>
 <section className="store-hero" aria-labelledby="home-heading"><div className="store-hero-content"><p className="eyebrow">{brand.eyebrow}</p><h1 id="home-heading">{brand.headline}</h1><p>{brand.description}</p><Link className="button" href="/collection" prefetch={false}>Explore the collection</Link></div>
 {featured?<Link className="store-hero-image" href={featured.path} prefetch={false}><img alt={featured.name} src={featured.path+'/image'} width="960" height="960"/><span>{featured.name} <span aria-hidden="true">→</span></span></Link>:<div className="store-hero-panel"><p className="eyebrow">Private catalog preview</p><h2>Explore the current selection.</h2><p>Review approved product information, available variants and current recorded prices in the protected collection.</p><Link className="link" href="/browse" prefetch={false}>Find a product →</Link></div>}</section>
 <section className="collection home-collection" id="collection"><div><h2>Discover the collection</h2><p>{catalog.state==='unavailable'?'Catalog temporarily unavailable. Please try again.':catalog.state==='ready'&&!catalog.products.length?'No approved products available yet.':'Browse the connected product catalog. Purchasing is not yet available.'}</p></div><Link className="button" href="/collection" prefetch={false}>View products</Link></section>
 {catalog.products.length>0&&<div className="grid home-products">{catalog.products.map(item=><article className="product" key={item.path}><Link prefetch={false} href={item.path}><div className="home-product-image">{item.image?<img src={item.path+'/image?size=small'} alt="" width="400" height="400" loading="lazy"/>:<span>Product image unavailable</span>}</div><div className="producthead"><h3>{item.name}</h3><span><Price item={item}/></span></div><p>{item.available>0?'In stock':'Out of stock'}</p><p>{item.description}</p></Link></article>)}</div>}
 <details className="reference-disclosure"><summary>Legacy concept preview</summary><p>The original schematic catalog is maintained separately for reference; its prices and products are not the approved catalog.</p><Link href="/reference" prefetch={false}>Open reference collection</Link></details>
 </>}
