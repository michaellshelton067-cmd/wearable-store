import Link from 'next/link';
export const metadata={title:'Customer account preview',robots:{index:false,follow:false}};
export default function Account(){return <section className="collection"><span className="eyebrow">PRIVATE DEVELOPMENT PREVIEW</span><h1>Your account</h1><p>Customer sign-in and registration are not yet enabled. Do not enter personal credentials in this preview.</p><button className="button" disabled>Sign in unavailable</button><p><Link href="/orders">Order history preview</Link></p><Link href="/checkout">Return to checkout</Link></section>;}
