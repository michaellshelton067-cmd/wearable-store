import Link from 'next/link';
import {localCartEnabled} from '../../lib/cart-config.mjs';
import LoginForm from './login-form.jsx';
import {accountState} from '../../lib/customer-account.mjs';
export const dynamic='force-dynamic';
export const metadata={title:'Customer account',robots:{index:false,follow:false}};
export default async function Account(){
 const {state}=await accountState();
 return <section className="collection"><h1>Your account</h1>
  {state==='disabled'?<p>Customer sign-in is not yet enabled.</p>:
   state==='unavailable'?<p role="alert">Account service unavailable. Try again later.</p>:
   <LoginForm signedIn={state==='signed-in'}/>}
  <p><Link prefetch={false} href="/orders">Order history</Link></p>
  {localCartEnabled()?<>
   <p><a href="/cart">View test cart</a></p>
   <a href="/collection">Continue shopping</a>
  </>:<Link href="/checkout">Return to checkout</Link>}
 </section>;
}
