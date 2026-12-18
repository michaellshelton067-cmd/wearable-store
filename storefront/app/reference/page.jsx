import Link from 'next/link';
import {products,variantCount,priceLabel} from '../../lib/catalog.mjs';
import Ring from '../../components/ring.jsx';
export const metadata={title:'Legacy reference collection',robots:{index:false,follow:false,nocache:true}};
export default function Reference(){return <section className="collection">
 <div className="sectionhead"><div><h1>Legacy reference collection</h1><p>Private schematic concept only, not the official Oura website. Not for sale. {variantCount} reference variants.</p></div><Link className="link" href="/collection">Browse approved catalog</Link></div>
 <div className="grid">{products.map(p=><article className="product" key={p.id}><Link prefetch={false} href={'/oura-ring-5/'+p.id}><Ring product={p}/><div className="producthead"><h3>{p.name}</h3><span>{priceLabel(p.price*100)}</span></div><p>{p.description}</p><span className="link">Explore finish →</span></Link></article>)}</div>
 </section>}
