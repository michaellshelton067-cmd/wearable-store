import Link from 'next/link';
import CheckoutPreview from './preview.jsx';
export const dynamic='force-dynamic';
export const metadata={title:'Checkout preview',robots:{index:false,follow:false}};
export default function CheckoutPage(){return <section className="collection"><span className="eyebrow">PRIVATE DEVELOPMENT PREVIEW</span><h1>Checkout</h1><p>Review the delivery workflow. No order or payment will be submitted.</p><CheckoutPreview sandbox={process.env.CHECKOUT_SANDBOX_ENABLED==='true'&&process.env.CUSTOMER_AUTH_ENABLED==='true'}/><p><Link href="/">Return to collection</Link></p></section>;}
