import './globals.css';
import Link from 'next/link';
import {getBrand} from '../lib/get-brand.mjs';
export const dynamic='force-dynamic';
export async function generateMetadata(){const brand=await getBrand();return {title:{default:brand.name,template:'%s | '+brand.name},description:brand.description,robots:{index:false,follow:false,nocache:true}};}
export default async function Layout({children}){const brand=await getBrand();return <html lang="en"><body style={{'--brand-accent':brand.accent,'--brand-background':brand.background}}><header className="nav"><Link className="wordmark" href="/">{brand.name}</Link><nav aria-label="Main"><Link href="/collection" prefetch={false}>Collection</Link><Link href="/browse" prefetch={false}>Search</Link><Link href="/draft">Draft cart</Link><Link href="/account">Account</Link></nav><span className="private">Private preview</span></header><main>{children}</main><footer><strong>{brand.name}</strong><p>Private commerce demonstration. Not the official Oura website. Illustrations are schematic. No live orders or payments are accepted.</p></footer></body></html>}
