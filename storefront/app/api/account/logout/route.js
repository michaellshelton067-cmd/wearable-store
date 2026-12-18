import {accountAction} from '../../../../lib/customer-account.mjs';
export const runtime='nodejs';
export function POST(request){return accountAction('logout',request);}
