import {previewPrices} from '../../../lib/private-catalog.mjs';
import Link from 'next/link';
import {notFound} from 'next/navigation';
import {products,findProduct} from '../../../lib/catalog.mjs';
import {previewEditorial} from '../../../lib/private-editorial.mjs';
import {cache} from 'react';
const editorial=cache(previewEditorial);
export const dynamic='force-dynamic';
import Ring from '../../../components/ring.jsx';
import VariantPicker from '../../../components/variant-picker.jsx';
export function generateStaticParams(){return products.map(p=>({finish:p.id}));}
export async function generateMetadata({params}){const {finish}=await params;const p=findProduct(finish);if(!p)return {};const content=await editorial(finish);return {title:content?.title??('Oura Ring 5 – '+p.name+' (preview)'),description:content?.description??p.description,robots:{index:false,follow:false,nocache:true}};}
export default async function Finish({params}){const {finish}=await params;const p=findProduct(finish);if(!p)notFound();const [content,prices]=await Promise.all([editorial(finish),previewPrices(p)]);return <section className="detail"><Link className="link" href="/#collection">← All finishes</Link><div className="detailgrid"><Ring product={p} large artwork={content?.artwork}/><div><span className="eyebrow">DRAFT PRODUCT / NOT FOR SALE</span><h1>{p.name}</h1><p>Oura Ring 5 · {p.description}</p><div className="swatches" aria-label="Other finishes">{products.map(other=><Link key={other.id} prefetch={false} href={'/oura-ring-5/'+other.id} aria-current={p.id===other.id?'page':undefined} title={other.name} style={{'--tone':other.color}}>{other.name}</Link>)}</div><VariantPicker key={p.id} product={p} prices={prices}/>{content?.description&&<section aria-label="Editorial preview"><span className="eyebrow">{content.source==='payload'?'REVIEWED CMS CONTENT':'REVIEWED EDITORIAL DRAFT'}</span><h2>{content.title}</h2><p>{content.description}</p></section>}</div></div></section>}
