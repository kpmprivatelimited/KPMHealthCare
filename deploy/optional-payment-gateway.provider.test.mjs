import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createHmac} from 'node:crypto';
import {configuredMerchants,webhookAuthentic,validQr,safeQrUrl,qrCreateBody,classifyProvider,createProvider,fetchQrImage} from '../supabase/functions/optional-payment-gateway/provider.mjs';
const hospital='00000000-0000-0000-0000-000000000001',other='00000000-0000-0000-0000-000000000002';
const a={id:'00000000-0000-0000-0000-000000000003',amount_minor:12345,currency:'INR',created_at:'2026-12-29T01:00:00Z',close_by:'2026-12-29T01:30:00Z',provider_qr_id:'qr_Synthetic123'};
const q={id:a.provider_qr_id,type:'upi_qr',usage:'single_use',fixed_amount:true,payment_amount:12345,notes:{kpm_attempt:a.id},status:'closed',close_reason:'on_demand',created_at:Math.floor(Date.parse(a.created_at)/1000),close_by:Math.floor(Date.parse(a.close_by)/1000),payments_count_received:1,payments_amount_received:12345,image_url:'https://rzp.io/i/Fictional123'};
const payment={id:'pay_Synthetic123',entity:'payment',captured:true,status:'captured',amount:12345,currency:'INR',method:'upi',amount_refunded:0,refund_status:null,acquirer_data:{rrn:'000012345678'}};
const list={entity:'collection',count:1,items:[payment]};
const cfg={account_id:'acc_Synthetic123',key_id:'rzp_live_NotRealSynthetic',key_secret:'synthetic-not-a-real-key',webhook_secret:'synthetic-not-a-real-signature-key'};
test('merchant config rejects test keys, duplicate accounts or duplicate credential ids',()=>{
 assert.equal(configuredMerchants(JSON.stringify({[hospital]:cfg})).get(hospital).account_id,cfg.account_id);
 assert.throws(()=>configuredMerchants(JSON.stringify({[hospital]:{...cfg,key_id:'rzp_test_Fictional'}})));
 assert.throws(()=>configuredMerchants(JSON.stringify({[hospital]:cfg,[other]:{...cfg,key_id:'rzp_live_Different'}})));
 assert.throws(()=>configuredMerchants(JSON.stringify({[hospital]:cfg,[other]:{...cfg,account_id:'acc_OtherSynthetic'}})));
 assert.equal(configuredMerchants('{}').size,0);
});
test('provider QR uses single-use exact amount, opaque reference and no patient identifiers',()=>{
 const body=qrCreateBody(a);assert.deepEqual(body.notes,{kpm_attempt:a.id});assert.equal(body.payment_amount,12345);assert.equal(body.fixed_amount,true);assert.equal(body.usage,'single_use');assert.ok(!JSON.stringify(body).includes('patient'));
 assert.equal(validQr(q,a),true);assert.equal(validQr({...q,notes:{kpm_attempt:other}},a),false);assert.equal(validQr({...q,payment_amount:999},a),false);assert.equal(validQr({...q,usage:'multiple_use'},a),false);
});
test('signed raw webhook exact bytes, tamper and wrong merchant secret rejected',async()=>{
 const body=Buffer.from('{"event":"qr_code.credited","amount":12345}'),sig=createHmac('sha256',cfg.webhook_secret).update(body).digest('hex');
 assert.equal(await webhookAuthentic(body,sig,cfg.webhook_secret),true);
 assert.equal(await webhookAuthentic(Buffer.from(body.toString()+' '),sig,cfg.webhook_secret),false);
 assert.equal(await webhookAuthentic(body,sig,'different synthetic merchant secret'),false);
 assert.equal(await webhookAuthentic(body,'bad',cfg.webhook_secret),false);
});
test('captured exact amount only, mapped merchant QR and payment id',()=>{
 const valid=classifyProvider(q,list,payment,a,payment.id);assert.equal(valid.state,'captured');assert.equal(valid.rrn,'000012345678');
 for(const changed of [{amount:12344},{currency:'USD'},{method:'card'},{amount_refunded:1},{refund_status:'partial'},{status:'authorized'},{id:'pay_OtherSynthetic'}])assert.notEqual(classifyProvider(q,list,{...payment,...changed},a,payment.id).state,'captured');
 assert.equal(classifyProvider(q,list,{...payment,acquirer_data:{}},a,payment.id).state,'waiting');
 assert.equal(classifyProvider(q,list,payment,a,'pay_Different').state,'review');
 assert.equal(classifyProvider({...q,notes:{kpm_attempt:other}},list,payment,a,payment.id).state,'review');
 assert.equal(classifyProvider(q,{...list,count:2,items:[payment,{...payment,id:'pay_OtherSynthetic'}]},payment,a).state,'review');
});
test('closed QR requires definitive provider no-payment; in-flight authorization not closed',()=>{
 const closed={...q,payments_count_received:0,payments_amount_received:0};
 assert.equal(classifyProvider(closed,{entity:'collection',items:[],count:0},null,a).state,'closed');
 assert.equal(classifyProvider(closed,{entity:'collection',items:[{status:'authorized',captured:false}],count:1},null,a).state,'waiting');
 assert.equal(classifyProvider(closed,{entity:'collection',items:[],count:0},null,a,payment.id).state,'waiting');
 assert.equal(classifyProvider({...closed,status:'active'},{entity:'collection',items:[],count:0},null,a).state,'waiting');
});
test('strict provider URLs, bounded images; reject active data and arbitrary redirects',async()=>{
 assert.equal(safeQrUrl(q.image_url),q.image_url);
 for(const x of ['http://rzp.io/i/x123','https://rzp.io.bad/i/x123','https://rzp.io/i/x123?bad=true','https://evil.test/i/x123','https://rzp.io@evil.test/i/x123'])assert.equal(safeQrUrl(x),null);
 const bytes=Uint8Array.from([137,80,78,71,13,10,26,10]);
 assert.equal(await fetchQrImage(q.image_url,async()=>new Response(bytes,{headers:{'content-type':'image/png'}})),'data:image/png;base64,iVBORw0KGgo=');
 assert.equal(await fetchQrImage(q.image_url,async()=>new Response('<svg/>',{headers:{'content-type':'image/svg+xml'}})),null);
 assert.equal(await fetchQrImage(q.image_url,async()=>new Response(null,{status:302,headers:{location:'http://private.test'}})),null);
});
test('provider requests use merchant credentials and fixed endpoints; recover without second QR',async()=>{
 const calls=[];
 const adapter=createProvider(cfg,async(url,opts)=>{calls.push({url,method:opts.method,body:opts.body});assert.equal(opts.headers.Authorization,'Basic '+btoa(cfg.key_id+':'+cfg.key_secret));return Response.json(url.includes('?')&&url.includes('/qr_codes?')?{entity:'collection',count:1,items:[q]}:q);});
 await adapter.create(a);await adapter.qr(q.id);assert.equal((await adapter.recover({...a,provider_qr_id:null})).id,q.id);assert.equal(calls.filter(x=>x.method==='POST').length,1);assert.ok(calls.every(x=>x.url.startsWith('https://api.razorpay.com/v1/')));
});
