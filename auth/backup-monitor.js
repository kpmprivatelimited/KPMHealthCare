// Local staging module: browser never accesses Drive and cannot delete anything.
export const PRODUCT_LABELS=Object.freeze({healthcare:'KPM Health Care',ecommerce:'E-commerce',crm:'CRM',vendor_partner:'Vendor / partner accounts'});
const number=v=>Number.isSafeInteger(v)&&v>=0?v:null;
export const D1_SOURCE_LABELS=Object.freeze({marketplace:'Marketplace database',crm:'CRM database',auth:'Shared account authentication',support:'KPM Care support database'});
const D1_SOURCE_NOTES=Object.freeze({marketplace:'Shared by E-commerce, Vendor and Partner. Counted once.',crm:'CRM and partner CRM data. Marketplace account service is separate.',auth:'Shared sign-in dependency across products.',support:'Support metadata only; external Drive attachments are not included.'});
export function metadataView(raw){
 return Object.entries(D1_SOURCE_LABELS).map(([key,label])=>{
  const row=raw?.scope==='d1_metadata_only'?raw?.sources?.[key]:null;
  const checkedAt=row?.checked_at&&Number.isFinite(Date.parse(row.checked_at))?row.checked_at:null;
  const fresh=row?.fresh===true&&checkedAt!==null;
  const reachable=fresh&&row?.metadata_reachable===true;
  return {key,label,note:D1_SOURCE_NOTES[key],checkedAt,fresh,reachable,
   size:reachable?number(row.database_bytes):null,rollback:reachable&&typeof row.rollback_available==='boolean'?row.rollback_available:null};
 });
}
export function monitorView(state){
 const used=number(state?.used_bytes),limit=number(state?.limit_bytes);
 const known=state?.quota_known===true&&used!==null&&limit!==null&&limit>0;
 return {known,percent:known?used/limit*100:null,warning:known&&used/limit>=.90,
  canPreview:known&&used/limit>=.90&&state?.warning===true&&state?.cleanup_ready===true,
  sections:Object.entries(PRODUCT_LABELS).map(([key,label])=>{
   const s=state?.sections?.[key];
   return {key,label,configured:s?.configured===true,completedAt:s?.completed_at||null,verifiedAt:s?.verified_at||null,
    provenance:s?.provenance==='verified_private_drive'?'Verified private Drive':s?.provenance==='private_github_artifact'?'Historical private GitHub artifact; not proof of Drive transfer':null,
    size:number(s?.byte_count)};
  })};
}
const fmtSize=v=>v===null?'Unknown':v>=1073741824?(v/1073741824).toFixed(2)+' GiB':(v/1048576).toFixed(2)+' MiB';
const fmtPercent=v=>v===null?'Unknown':v===0?'0%':v<.01?'<0.01%':v.toFixed(v<1?2:1)+'%';
const statusFor=s=>!s.configured?'Not configured':s.provenance==='Verified private Drive'?'Verified private Drive':s.provenance?.startsWith('Historical')?'Historical artifact only':'Verification unknown';
const fmtDate=v=>v&&Number.isFinite(Date.parse(v))?new Date(v).toISOString():'Unknown';
export function createBackupMonitor({host,client,allowed}){
 let generation=0,active=false,metadataTimer=null,metadataBusy=false;
 const node=(tag,text,css)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(css)e.className=css;return e;};
 const btn=(label,fn)=>{const b=node('button',label,'secondary');b.type='button';b.addEventListener('click',fn);return b;};
 const valid=seq=>active&&seq===generation&&allowed();
 const call=async(name,args)=>{const {data,error}=await client.rpc(name,args||{});if(error)throw new Error('Backup monitoring or authorization is unavailable.');return data;};
 function stopMetadataTimer(){if(metadataTimer!==null){clearInterval(metadataTimer);metadataTimer=null;}metadataBusy=false;}
 function hide(){active=false;generation++;stopMetadataTimer();host.replaceChildren();host.hidden=true;}
 function renderMetadata(panel,raw){
  const rows=metadataView(raw);const heading=node('h3','Live production database monitoring');
  const intro=node('p','Read-only provider metadata, checked every 10 minutes; this is not an encrypted Drive copy, application uptime, or tested restore.','backup-detail');
  const grid=node('div',undefined,'backup-product-grid');grid.setAttribute('aria-label','Distinct production database sources');
  for(const row of rows){
   const card=node('article',undefined,'backup-product-card'),head=node('div',undefined,'backup-product-heading');
   const label=row.reachable?'Metadata reachable':row.fresh?'Metadata unavailable':row.checkedAt?'Stale — unknown':'Awaiting live telemetry';
   head.append(node('h3',row.label),node('span',label,'backup-badge '+(row.reachable?'backup-badge-verified':'backup-badge-unknown')));
   card.append(head,node('p',row.note,'backup-detail'),node('p','Database size: '+fmtSize(row.size),'backup-size'),
    node('p','Provider rollback bookmark: '+(row.rollback===true?'Available':row.rollback===false?'Unavailable':'Unknown'),'backup-detail'),
    node('p','Last checked: '+fmtDate(row.checkedAt),'backup-detail'));
   grid.append(card);
  }
  panel.replaceChildren(heading,intro,grid);
 }
 async function refreshMetadata(panel,seq){
  if(!valid(seq)||metadataBusy||!panel.isConnected)return;metadataBusy=true;
  let data=null;try{data=await call('kpm_d1_metadata_status');}catch{}
  if(valid(seq)&&panel.isConnected){renderMetadata(panel,data);metadataBusy=false;}
 }

 async function show(){
  if(!allowed()){hide();return;}
  stopMetadataTimer();active=true;host.hidden=false;const seq=++generation;host.replaceChildren(node('p','Checking verified backup metadata…'));
  const [raw,metadata]=await Promise.all([call('kpm_backup_monitor_status').catch(()=>null),call('kpm_d1_metadata_status').catch(()=>null)]);
  if(!valid(seq))return;
  const state=monitorView(raw);
  const title=node('h2','Central backup monitor');
  const subtitle=node('p','Backup coverage and storage across KPM products.','backup-subtitle');
  const summary=node('section',undefined,'backup-summary');
  summary.setAttribute('aria-label','Account-wide Google Drive storage');
  const quota=node('article',undefined,'backup-quota-card');
  quota.append(node('h3','Google Drive storage'),node('p',fmtPercent(state.percent),'backup-quota-value'));
  const status=node('p',state.known?fmtSize(number(raw.used_bytes))+' used / '+fmtSize(number(raw.limit_bytes))+' total · measured '+fmtDate(raw.measured_at):'Storage quota: Unknown. Secure Drive telemetry is not verified.','backup-detail');
  status.setAttribute('role','status');
  quota.append(status);
  if(state.known){
   const meter=node('meter',undefined,'backup-meter');meter.min=0;meter.max=100;
   meter.low=0;meter.high=90;meter.optimum=0;meter.value=Math.min(100,state.percent);
   meter.setAttribute('aria-label','Account-wide storage used');meter.setAttribute('aria-valuetext',fmtPercent(state.percent)+' used; warning threshold 90%');
   quota.append(meter,node('p','0% used • Warning at 90% • 100% used','backup-meter-legend'));
  }else quota.append(node('div','Waiting for verified telemetry','backup-unknown-meter'));
  const coverage=node('article',undefined,'backup-quota-card');
  const verified=state.sections.filter(s=>statusFor(s)==='Verified private Drive').length;
  coverage.append(node('h3','Verified Drive coverage'),node('p',String(verified)+' / '+state.sections.length,'backup-quota-value'),
   node('p','Distinct reporting groups with verified Drive metadata; not a count of accounts or a proof of restore.','backup-detail'));
  const coverageMeter=node('meter',undefined,'backup-meter');coverageMeter.min=0;coverageMeter.max=state.sections.length;coverageMeter.value=verified;
  coverageMeter.setAttribute('aria-label','Reporting groups with verified private Drive metadata');
  coverageMeter.setAttribute('aria-valuetext',verified+' of '+state.sections.length+' reporting groups');
  coverage.append(coverageMeter,node('p','Vendor and partner share a reporting group; no duplicate storage totals.','backup-detail'));
  summary.append(quota,coverage);
  const section=node('section',undefined,'backup-product-grid');section.setAttribute('aria-label','Product backup coverage');
  const renderCard=(s,label,shared=false,primary=true)=>{
   const card=node('article',undefined,'backup-product-card');
   const labelRow=node('div',undefined,'backup-product-heading');labelRow.append(node('h3',label));
   const kind=statusFor(s);
   const badge=node('span',kind,'backup-badge '+(kind==='Verified private Drive'?'backup-badge-verified':s.configured?'backup-badge-unknown':'backup-badge-pending'));
   labelRow.append(badge);card.append(labelRow);
   if(s.configured){
    card.append(node('p','Snapshot completed: '+fmtDate(s.completedAt),'backup-detail'),
     node('p','Last verification: '+fmtDate(s.verifiedAt),'backup-detail'));
    if(primary)card.append(node('p',(shared?'Shared snapshot size: ':'Whole product snapshot size: ')+fmtSize(s.size),'backup-size'));
    if(kind!=='Verified private Drive')card.append(node('p',s.provenance||'Unknown provenance','backup-detail'));
   }else card.append(node('p',s.key==='healthcare'?'No current monitor telemetry.':'No verified backup metadata configured.','backup-detail'));
   if(s.key==='ecommerce'||s.key==='vendor_partner')card.append(node('p','Live database metadata: see Marketplace database below.','backup-detail'));
   if(s.key==='crm')card.append(node('p','Live database metadata: see CRM database below.','backup-detail'));
   if(shared)card.append(node('p',primary?'Shared reporting group: vendor and partner; snapshot size counted here only.':'Shared reporting group: see Vendor accounts for snapshot size. No individual account storage attribution.','backup-detail'));
   return card;
  };
  for(const s of state.sections){
   if(s.key==='vendor_partner'){section.append(renderCard(s,'Vendor accounts',true),renderCard(s,'Partner accounts',true,false));}
   else section.append(renderCard(s,s.label));
  }
  host.replaceChildren(title,subtitle,summary,node('h3','Product backup status'),section,
   node('p','Storage quota may include Gmail and Photos. Hospital-specific, vendor-specific and partner-specific storage attribution is unavailable. Backup history is preserved indefinitely by default; no automatic cleanup.','backup-detail'));
  const livePanel=node('section');livePanel.setAttribute('aria-label','Live production database monitoring');renderMetadata(livePanel,metadata);host.append(livePanel);
  metadataTimer=setInterval(()=>{if(typeof document!=='undefined'&&document.visibilityState==='hidden')return;void refreshMetadata(livePanel,seq);},60000);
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
