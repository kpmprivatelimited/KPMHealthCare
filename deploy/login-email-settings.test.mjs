// Run: node --test deploy/login-email-settings.test.mjs
// No real credentials, Auth endpoint, or email delivery is contacted.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const src=readFileSync(new URL('../auth/login-email-settings.js',import.meta.url),'utf8');
const api=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'));
const user={id:'fixture-user',email:'old@example.test',email_confirmed_at:'2026-01-01',app_metadata:{},is_anonymous:false};
async function run(opts={}){
 const calls={get:0,confirm:0,password:0,update:0};let current=true,args;
 const result=await api.requestVerifiedLoginEmailChange({
  configurationVerified:opts.enabled??true,isCurrent:()=>current,
  readIdentity:async()=>{calls.get++;if(opts.readError===calls.get)throw Error('mock network');if(opts.identity&&calls.get===1)return opts.identity;if(opts.switchAccount&&calls.get===2)return {...user,id:'other'};if(opts.switchEmail&&calls.get===2)return {...user,email:'other@example.test'};return calls.get===3?{...user,new_email:'new@example.test'}:user;},
  checkPassword:async()=>{calls.password++;if(opts.routeChanged)current=false;return opts.passwordFailure?{ok:false,code:opts.passwordFailure}:{ok:true};},
  auth:{updateUser:async(...a)=>{calls.update++;args=a;if(opts.throwUpdate)throw Error('mock network');return opts.updateError?{error:opts.updateError}:{data:{user:opts.resultUser||{...user,new_email:'new@example.test'}}};}},
  confirm:async()=>{calls.confirm++;return opts.confirm??true;},
  newEmail:opts.newEmail??'new@example.test',confirmEmail:opts.confirmEmail??'new@example.test',password:'fixture-only-password'
 });
 return {result,calls,args};
}
for(const [name,opts,code] of [
 ['unverified deployment fails closed',{enabled:false},'configuration'],
 ['matching email required',{confirmEmail:'other@example.test'},'input'],
 ['same email refused',{newEmail:'old@example.test',confirmEmail:'old@example.test'},'same'],
 ['employee alias excluded',{identity:{...user,app_metadata:{kpm_employee:true}}},'session'],
 ['unverified current email excluded',{identity:{...user,email_confirmed_at:null}},'session'],
 ['explicit confirmation required',{confirm:false},'cancelled'],
 ['incorrect current password',{passwordFailure:'password'},'password'],
 ['stale route refused',{routeChanged:true},'session'],
 ['changed account refused',{switchAccount:true},'session'],
 ['changed current email refused',{switchEmail:true},'session']
])test(name,async()=>{const x=await run(opts);assert.equal(x.result.code,code);assert.equal(x.calls.update,0);});
test('self Auth API request is pending and uses fixed existing redirect',async()=>{
 const x=await run();assert.equal(x.result.ok,true);assert.equal(x.result.pending,'new@example.test');assert.equal(x.result.current,'old@example.test');assert.equal(x.calls.update,1);
 assert.deepEqual(x.args,[{email:'new@example.test'},{emailRedirectTo:'https://kpm-health-care-portal.pages.dev/auth/production-setup'}]);
});
for(const [name,opts,code] of [
 ['rate limit is separate',{updateError:{status:429}},'rate'],['network uncertainty is not success',{throwUpdate:true},'uncertain'],
 ['unexpected immediate mutation not claimed as success',{resultUser:{...user,email:'new@example.test'}},'unexpected'],
 ['wrong response user refused',{resultUser:{...user,id:'other'}},'uncertain']
])test(name,async()=>{assert.equal((await run(opts)).result.code,code);});
test('accepted request with failed status refresh remains pending',async()=>{const x=await run({readError:3});assert.equal(x.result.ok,true);assert.equal(x.result.confirmedState,false);});
test('isolated password check uses only local session revocation',async()=>{
 const calls=[];const result=await api.verifyCurrentLoginPassword(()=>({auth:{signInWithPassword:async()=>({data:{user,session:{user}}}),signOut:async a=>{calls.push(a);return {error:null};}}}),user.email,'fixture-only-password',user.id);
 assert.equal(result.ok,true);assert.deepEqual(calls,[{scope:'local'}]);
});
test('isolated auth account mismatch refused',async()=>{
 const other={...user,id:'other'};const result=await api.verifyCurrentLoginPassword(()=>({auth:{signInWithPassword:async()=>({data:{user:other,session:{user:other}}}),signOut:async()=>({error:null})}}),user.email,'fixture-only-password',user.id);
 assert.equal(result.ok,false);
});
test('failed short-lived session revocation refuses email change',async()=>{
 const result=await api.verifyCurrentLoginPassword(()=>({auth:{signInWithPassword:async()=>({data:{user,session:{user}}}),signOut:async()=>({error:Error('mock network')})}}),user.email,'fixture-only-password',user.id);assert.equal(result.ok,false);
});
test('release marker requires deliberate actual Auth configuration verification',()=>{
 assert.equal(typeof api.LOGIN_EMAIL_CHANGE_RELEASE_VERIFIED,'boolean');
 assert.equal(api.LOGIN_EMAIL_REDIRECT,'https://kpm-health-care-portal.pages.dev/auth/production-setup');
});
