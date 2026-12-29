// Local staging module: browser never accesses Drive and cannot delete anything.
export const PRODUCT_LABELS=Object.freeze({healthcare:'KPM Health Care',ecommerce:'E-commerce',crm:'CRM',vendor_partner:'Vendor / partner accounts'});
const number=v=>Number.isSafeInteger(v)&&v>=0?v:null;
export function monitorView(state){
 const used=number(state?.used_bytes),limit=number(state?.limit_bytes);
 const known=state?.quota_known===true&&used!==null&&limit!==null&&limit>0;
 return {known,percent:known?used/limit*100:null,warning:known&&used/limit>=.90,
  canPreview:known&&used/limit>=.90&&state?.warning===true&&state?.cleanup_ready===true,
  sections:Object.entries(PRODUCT_LABELS).map(([key,label])=>{
   const s=state?.sections?.[key];
   return {label,configured:s?.configured===true,completedAt:s?.completed_at||null,verifiedAt:s?.verified_at||null,
    provenance:s?.provenance==='verified_private_drive'?'Verified private Drive':s?.provenance==='private_github_artifact'?'Historical private GitHub artifact; not proof of Drive transfer':null,
    size:number(s?.byte_count)};
  })};
}
const fmtSize=v=>v===null?'Unknown':(v/1048576).toFixed(2)+' MiB';
const fmtDate=v=>v&&Number.isFinite(Date.parse(v))?new Date(v).toISOString():'Unknown';
export function createBackupMonitor({host,client,allowed}){
 let generation=0,active=false;
 const node=(tag,text,css)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(css)e.className=css;return e;};
 const btn=(label,fn)=>{const b=node('button',label,'secondary');b.type='button';b.addEventListener('click',fn);return b;};
 const valid=seq=>active&&seq===generation&&allowed();
 const call=async(name,args)=>{const {data,error}=await client.rpc(name,args||{});if(error)throw new Error('Backup monitoring or authorization is unavailable.');return data;};
 function hide(){active=false;generation++;host.replaceChildren();host.hidden=true;}
 async function show(){
  if(!allowed()){hide();return;}
  active=true;host.hidden=false;const seq=++generation;host.replaceChildren(node('p','Checking verified backup metadata…'));
  let raw=null;
  try{raw=await call('kpm_backup_monitor_status');}catch{}
  if(!valid(seq))return;
  const state=monitorView(raw);
  const title=node('h2','Central backup monitor'),status=node('p',state.known?'Account-wide storage: '+state.percent.toFixed(1)+'% used ('+fmtSize(number(raw.used_bytes))+' / '+fmtSize(number(raw.limit_bytes))+'), measured '+fmtDate(raw.measured_at):'Storage quota: Unknown. Secure Drive telemetry is not verified.');
  status.setAttribute('role','status');
  const section=node('section');for(const s of state.sections){
   const card=node('article',undefined,'panel');card.append(node('h3',s.label),node('p',s.configured?'Last verified snapshot: '+fmtDate(s.completedAt):s.label==='KPM Health Care'?'No current monitor telemetry.':'Not configured'));
   if(s.configured)card.append(node('p',s.provenance||'Unknown provenance'),node('p','Whole product snapshot size: '+fmtSize(s.size)));
   section.append(card);
  }
  host.replaceChildren(title,status,node('p','Storage quota may include Gmail and Photos. Hospital-specific and partner-specific storage attribution is unavailable. Backup history is preserved indefinitely by default; no automatic cleanup.'),section);
  if(state.warning)host.append(node('p','Warning: account-wide storage has reached 90%. No data will be removed automatically.','notice'));
  const refresh=btn('Refresh',()=>void show());host.append(refresh);
  const previewBtn=btn('Preview eligible backups',async()=>{
   if(!valid(seq)||!state.canPreview)return;previewBtn.disabled=true;
   try{
    const p=await call('kpm_backup_cleanup_preview');
    if(!valid(seq))return;
    if(!p?.id||!Array.isArray(p.items)||p.items.length!==p.count||p.count<1)throw Error();
    const area=node('section',undefined,'panel');area.append(node('h3','Cleanup preview — nothing deleted'),node('p','Only these verified private backup copies, strictly older than 180 days, could be queued for move to trash. Live records and holds are excluded. Moving to trash does not necessarily reclaim quota; permanent selected-only removal needs separate explicit authorization.'),node('p','Expires: '+fmtDate(p.expires_at)));
    const list=node('ul');for(const item of p.items)list.append(node('li',(PRODUCT_LABELS[item.product]||'Unknown product')+' · '+fmtDate(item.completed_at)+' · '+fmtSize(number(item.byte_count))+' · '+item.id));area.append(list);
    const label=node('label','Type CONFIRM BACKUP CLEANUP to queue only this exact preview:');
    const input=node('input');input.autocomplete='off';input.type='text';label.append(input);area.append(label);
    const result=node('p');result.setAttribute('role','status');
    let submitted=false;
    const confirm=btn('Confirm cleanup request',async()=>{
     if(!valid(seq)||submitted||input.value!=='CONFIRM BACKUP CLEANUP')return;submitted=true;confirm.disabled=true;
     try{const res=await call('kpm_backup_cleanup_confirm',{request_id:p.id,confirmation:input.value});if(!valid(seq))return;
      result.textContent=res?.state==='confirmed'&&res?.executed===false?'Confirmed request recorded; no backup deleted. Await owner-run verification.':'Status unknown. Refresh before taking another action.';
     }catch{if(valid(seq))result.textContent='Request not confirmed. Conditions or authorization may have changed; refresh.';}
    });confirm.disabled=true;input.addEventListener('input',()=>{confirm.disabled=submitted||input.value!=='CONFIRM BACKUP CLEANUP';});
    area.append(confirm,result);host.append(area);
   }catch{if(valid(seq))host.append(node('p','Preview rejected. Verify MFA, telemetry, holds and eligible recovery copies.'));}
  });
  previewBtn.disabled=!state.canPreview;
  host.append(previewBtn,node('p','Cleanup requires fresh quota at or above 90%, verified recoverable copies, owner-run worker readiness, two-factor verification and explicit confirmation. If unavailable, no request is authorized.'));
 }
 return {show,hide};
}
