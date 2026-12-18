import {cartPage} from '../../lib/cart-page.mjs';
import {cartSession} from '../../lib/customer-account.mjs';

export const dynamic='force-dynamic';
export function GET(request){return cartPage(request,{authenticate:cartSession});}
export function POST(request){return cartPage(request,{authenticate:cartSession});}
