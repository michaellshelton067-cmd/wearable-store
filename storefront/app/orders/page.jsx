import OnlinePayment from './online.jsx';
import ManualPayment from './manual.jsx';
import Link from 'next/link';
import {accountState} from '../../lib/customer-account.mjs';
export const dynamic='force-dynamic';
export const metadata={title:'Your orders',robots:{index:false,follow:false}};

export default async function Orders(){
 const {state,orders,offers,online}=await accountState(true);
 return <section className="collection">
  <h1>Your orders</h1>
  {state==='disabled'?<p>Order history is disabled in this preview.</p>:
   state==='guest'?<p>Sign in to see your orders.</p>:
   state==='unavailable'?<p role="alert">Unable to load orders. Please retry or sign in again.</p>:
   !orders.length?<p>No orders found for this account.</p>:
   <><p>Showing up to 50 orders.</p>{orders.map(order=><article key={order.number}>
    <h2>Order #{order.number}</h2>
    <p>Order status {order.status.replaceAll('_',' ')}</p>
    <p>Payment {order.payment.replaceAll('_',' ')}</p>
    <p>Fulfillment {order.fulfillment.replaceAll('_',' ')}</p>
    {online&&offers?.some(o=>o.number===order.number&&!o.selection)&&<OnlinePayment number={order.number} recovery={offers.find(o=>o.number===order.number)?.recovery}/>}
    {offers?.find(item=>item.number===order.number)&&<ManualPayment offer={offers.find(item=>item.number===order.number)}/>}
   </article>)}</>}
  {offers===null&&<p role="status">Manual payment methods unavailable.</p>}
  <Link prefetch={false} href="/account">{state==='guest'?'Sign in':'Your account'}</Link>
 </section>;
}
