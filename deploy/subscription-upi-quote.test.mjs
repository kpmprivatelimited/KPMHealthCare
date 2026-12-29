import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {checkedSubscriptionQuote,exactMinor} from '../auth/subscription-upi.js';
import {buildUpiUri,upiQrDataUrl} from '../auth/upi-qr.js';
const request={id:'00000000-0000-4000-8000-000000000012',target_plan:'premium',requested_period:'quarterly',status:'pending',qr_managed:true,quote:{currency:'INR',reference:'00000000000040008000000000000012',amount_minor:1350000,upi_id:'synthetic-kpm@invalid',payee_name:'Synthetic KPM',ready:true,terms:{plan_key:'premium',months:3,base_monthly_minor:400000,extra_user_minor:50000,additional_users:1,included_users:5,modules:['patients','reports']}}};
test('only exact server quote renders; UPI URI includes merchant, amount & reference',()=>{
 const {q,n}=checkedSubscriptionQuote(request);assert.equal(n,1350000);const uri=new URL(buildUpiUri(q));assert.equal(uri.searchParams.get('pa'),'synthetic-kpm@invalid');assert.equal(uri.searchParams.get('am'),'13500.00');assert.equal(uri.searchParams.get('tr'),q.reference);assert.match(upiQrDataUrl(q),/^data:image\/svg\+xml/);assert.equal(exactMinor('13500.00'),n);assert.equal(exactMinor('12.34'),1234);
});
test('forged amounts and inconsistent references fail before QR rendering',()=>{
 for(const q of [{...request.quote,amount_minor:1},{...request.quote,reference:'a'.repeat(32)},{...request.quote,currency:'USD'},{...request.quote,terms:{...request.quote.terms,months:1}}])assert.throws(()=>checkedSubscriptionQuote({...request,quote:q}));
 for(const v of ['1.123','1e3','-1','NaN',''])assert.throws(()=>exactMinor(v));
});
test('production entry points and build allowlist wired separately from patient UPI',()=>{
 const ui=readFileSync(new URL('../auth/production-setup.js',import.meta.url),'utf8'),build=readFileSync(new URL('./build-static.sh',import.meta.url),'utf8'),component=readFileSync(new URL('../auth/subscription-upi.js',import.meta.url),'utf8');
 assert.match(ui,/renderSubscriptionQuoteApproval\(card,request/);assert.match(ui,/planUpgradeRPC\(request.hospital_id,'approve_qr'/);assert.match(ui,/renderSubscriptionQuote\(details,paymentRequest/);assert.match(ui,/planUpgradeRPC\(h,'status'\)/);assert.match(build,/subscription-billing.js subscription-upi.js/);assert.match(component,/kpm_subscription_upi_settings/);assert.doesNotMatch(component,/kpm_hospital_upi/);
});
