import Link from 'next/link';
import LoginForm from './login-form.jsx';
export const dynamic='force-dynamic';
export const metadata={title:'Customer account',robots:{index:false,follow:false}};
export default function Account(){return <section className="collection"><h1>Your account</h1>{process.env.CUSTOMER_AUTH_ENABLED==='true'?<LoginForm/>:<p>Customer sign-in is not yet enabled.</p>}<p><Link href="/orders">Order history</Link></p><Link href="/checkout">Return to checkout</Link></section>;}
