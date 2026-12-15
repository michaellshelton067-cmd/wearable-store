import './globals.css';
import Link from 'next/link';
import {brandProfile} from '../lib/brand.mjs';
export const dynamic='force-dynamic';
export function generateMetadata(){const brand=brandProfile();return {title:{default:brand.name,template:'%s | '+brand.name},description:brand.description,robots:{index:false,follow:false,nocache:true}};}
export default function Layout({children}){const brand=brandProfile();return <html lang="en"><body style={{'--brand-accent':brand.accent,'--brand-background':brand.background}}><header className="nav"><Link className="wordmark" href="/">{brand.name}</Link><nav aria-label="Main"><Link href="/#collection">Collection</Link><Link href="/checkout">Cart</Link><Link href="/account">Account</Link></nav><span className="private">Private preview</span></header><main>{children}</main><footer><strong>{brand.name}</strong><p>Private commerce demonstration. Not the official Oura website. Illustrations are schematic. No live orders or payments are accepted.</p></footer></body></html>}
