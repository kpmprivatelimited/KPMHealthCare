// Local staging module: browser never accesses Drive and cannot delete anything.
export const PRODUCT_LABELS=Object.freeze({healthcare:'KPM Health Care',ecommerce:'E-commerce',crm:'CRM',vendor_partner:'Vendor / partner accounts'});
const number=v=>Number.isSafeInteger(v)&&v>=0?v:null;
export const D1_SOURCE_LABELS=Object.freeze({marketplace:'Marketplace database',crm:'CRM database',auth:'Shared account authentication',support:'KPM Care support database'});
const STORAGE_COLORS=Object.freeze({healthcare_postgres:'#176b62',marketplace:'#4e79a7',crm:'#d28c44',auth:'#8269b0',support:'#b65973'});
const D1_SOURCE_NOTES=Object.freeze({marketplace:'Shared by E-commerce, Vendor and Partner. Counted once.',crm:'CRM and partner CRM data. Marketplace account service is separate.',auth:'Shared sign-in dependency across products.',support:'Support metadata only; external Drive attachments are not included.'});
const TREND_MODES=Object.freeze({line:'Line chart',area:'Area chart',bar:'Grouped bars',mini:'Workspace mini-trends',circle:'Circle chart (latest share)'});
const TREND_PREF='kpm.monitor.storageTrendFormat.v1',MiB=1048576;
const WEBSITE_MODES=Object.freeze({circle:'Circle chart',horizontal:'Horizontal bars',vertical:'Vertical bars',tiles:'Website status tiles'});
const WEBSITE_PREF='kpm.monitor.websiteReachabilityFormat.v1';
const BACKUP_MODES=Object.freeze({meter:'Original meter',circle:'Circle chart',horizontal:'Horizontal bars',vertical:'Vertical bars',tiles:'Status tiles'});
const BACKUP_PREF='kpm.monitor.backupCoverageFormat.v1';
const HISTORY_MODES=Object.freeze({cards:'Original cards',table:'History table',timeline:'Compact timeline'}),HISTORY_PREF='kpm.monitor.downtimeHistoryFormat.v1';
const BACKUP_COVERAGE=Object.freeze({
 verified:{label:'Verified private Drive',short:'Verified',color:'#176b62'},
 none:{label:'No backup',short:'No backup',color:'#a93645'},
 unknown:{label:'Unknown / not verified',short:'Unknown',color:'#637873'}
});
const SHORT_STORAGE_LABELS=Object.freeze({healthcare_postgres:'Health Care',marketplace:'Marketplace',crm:'CRM',auth:'Auth',support:'Support'});
const TREND_COLORS=Object.freeze({healthcare_postgres:'#176b62',marketplace:'#345c99',crm:'#95600e',auth:'#7554a3',support:'#a43c61'});
const fmtTrendBytes=n=>(n/MiB).toFixed(n>100*MiB?1:2)+' MiB';
const tickValue=n=>Number(n.toPrecision(4)).toString();
const stampLabel=(t,includeDate=true)=>new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',...(includeDate?{day:'2-digit',month:'short'}:{}),hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(t));
export function storageTrendSeries(storage){
 const trends=storage?.scope==='healthcare_physical_postgres_storage'?storage.trends:null;
 return Object.keys(STORAGE_COLORS).map(key=>{
  const rows=Array.isArray(trends?.[key])?trends[key].filter(r=>r&&typeof r.utc_day==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(r.utc_day)&&number(r.first_bytes)!==null&&number(r.last_bytes)!==null&&Number.isFinite(Date.parse(r.first_observed_at))&&Number.isFinite(Date.parse(r.last_observed_at))&&Date.parse(r.first_observed_at)<=Date.parse(r.last_observed_at)).sort((a,b)=>a.utc_day.localeCompare(b.utc_day)).slice(-14):[];
  const points=new Map();
  for(const r of rows){
   points.set(Date.parse(r.first_observed_at),r.first_bytes);
   points.set(Date.parse(r.last_observed_at),r.last_bytes);
  }
  const ordered=[...points].sort((a,b)=>a[0]-b[0]).map(([time,bytes])=>({time,bytes}));
  return {key,label:key==='healthcare_postgres'?'Health Care Postgres':D1_SOURCE_LABELS[key],short:SHORT_STORAGE_LABELS[key],color:TREND_COLORS[key],points:ordered};
 });
}
function trendScale(series){
 const max=Math.max(0,...series.flatMap(s=>s.points.map(p=>p.bytes/MiB)));
 if(!max)return 1;
 const step=Math.pow(10,Math.floor(Math.log10(max/3)));
 const interval=[1,2,2.5,5,10].map(n=>n*step).find(n=>n>=max/3)||10*step;
 return interval*3;
}
function trendBounds(series){
 const all=series.flatMap(s=>s.points.map(p=>p.time));
 if(!all.length)return null;
 return [Math.min(...all),Math.max(...all)];
}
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
export const WEBSITE_LABELS=Object.freeze({healthcare:'Health Care',ecommerce:'E-commerce',crm:'CRM',vendor_partner:'Vendor / Partner shared portal'});
export function rankStorage(d1,store){
 const raw=store?.scope==='healthcare_physical_postgres_storage'?store.healthcare_postgres:null;
 const checkedAt=raw?.checked_at&&Number.isFinite(Date.parse(raw.checked_at))?raw.checked_at:null;
 const health={key:'healthcare_postgres',label:'Health Care Postgres',size:raw?.fresh===true&&checkedAt?number(raw.database_bytes):null,checkedAt};
 return [health,...metadataView(d1)].sort((a,b)=>(b.size??-1)-(a.size??-1)||a.label.localeCompare(b.label));
}
export function websiteView(raw){
 const source=raw?.scope==='public_http_sampled'?raw.sources:null;
 return Object.entries(WEBSITE_LABELS).map(([key,label])=>{
  const r=source?.[key],checkedAt=r?.checked_at&&Number.isFinite(Date.parse(r.checked_at))?r.checked_at:null;
  const fresh=r?.fresh===true&&checkedAt!==null;
  const status=fresh&&r.reason==='unexpected_redirect'&&r.state!=='up'?'probe_issue':fresh&&['up','suspect','down','unknown'].includes(r.state)?r.state:'unknown';
  const stats=raw?.scope==='public_http_sampled'?raw.today?.[key]:null;
  return {key,label,checkedAt,fresh,status,reason:fresh?r.reason||null:null,httpStatus:fresh&&Number.isInteger(r.http_status)&&r.http_status>=100&&r.http_status<=599?r.http_status:null,
   latency:fresh?number(r.latency_ms):null,firstFailed:r?.first_failure_at||null,started:r?.incident_started_at||null,confirmed:r?.incident_confirmed_at||null,gap:r?.incident_sampling_gap===true,
   failures:fresh?number(r.consecutive_failures):null,samples:number(stats?.samples),successes:number(stats?.successes),failedSamples:number(stats?.failures)};
 });
}
// Initial internal alias checks failed while independent public requests were 200.
// Keep their observed failures but don't call these known probe-routing incidents downtime.
export const knownInitialAliasIncident=i=>['healthcare','ecommerce','crm'].includes(i?.source)&&Date.parse(i.started_at)>=Date.parse('2026-12-29T15:22:00Z')&&Date.parse(i.started_at)<Date.parse('2026-12-29T15:23:00Z');
export function ageLabel(stamp,now=Date.now()){
 const t=Date.parse(stamp);if(!Number.isFinite(t)||t>now)return 'Unknown';
 const n=Math.floor((now-t)/1000);return n<60?n+'s ago':n<3600?Math.floor(n/60)+'m '+n%60+'s ago':Math.floor(n/3600)+'h '+Math.floor(n%3600/60)+'m ago';
}

export function monitorView(state){
 const used=number(state?.used_bytes),limit=number(state?.limit_bytes);
 const known=state?.quota_known===true&&used!==null&&limit!==null&&limit>0;
 return {known,percent:known?used/limit*100:null,warning:known&&used/limit>=.90,
  canPreview:known&&used/limit>=.90&&state?.warning===true&&state?.cleanup_ready===true,
  sections:Object.entries(PRODUCT_LABELS).map(([key,label])=>{
   const s=state?.sections?.[key];
   return {key,label,reported:typeof s?.configured==='boolean',configured:s?.configured===true,completedAt:s?.completed_at||null,verifiedAt:s?.verified_at||null,
    provenance:s?.provenance==='verified_private_drive'?'Verified private Drive':s?.provenance==='private_github_artifact'?'Historical private GitHub artifact; not proof of Drive transfer':null,
    size:number(s?.byte_count)};
  })};
}
const fmtSize=v=>v===null?'Unknown':v>=1073741824?(v/1073741824).toFixed(2)+' GiB':(v/1048576).toFixed(2)+' MiB';
const fmtPercent=v=>v===null?'Unknown':v===0?'0%':v<.01?'<0.01%':v.toFixed(v<1?2:1)+'%';
const statusFor=s=>!s.reported?'Backup status unknown':!s.configured?'No backup':s.provenance==='Verified private Drive'?'Verified private Drive':s.provenance?.startsWith('Historical')?'Historical artifact only':'Verification unknown';
export function backupCoverageView(state){
 const sections=state.sections.map(s=>({...s,status:statusFor(s),category:statusFor(s)==='Verified private Drive'?'verified':statusFor(s)==='No backup'?'none':'unknown'}));
 const counts=Object.fromEntries(Object.keys(BACKUP_COVERAGE).map(k=>[k,sections.filter(s=>s.category===k).length]));
 return {sections,counts,total:sections.length};
}
const fmtDate=v=>v&&Number.isFinite(Date.parse(v))?new Date(v).toISOString():'Unknown';
export function createBackupMonitor({host,client,allowed}){
 let generation=0,active=false,metadataTimer=null,ageTimer=null,metadataBusy=false;
 let trendMode='line',trendDetails=false,websiteMode='circle',backupMode='meter',historyOpen=true,historyMode='cards';
 try{const saved=localStorage.getItem(TREND_PREF);if(Object.hasOwn(TREND_MODES,saved))trendMode=saved;const websiteSaved=localStorage.getItem(WEBSITE_PREF);if(Object.hasOwn(WEBSITE_MODES,websiteSaved))websiteMode=websiteSaved;const backupSaved=localStorage.getItem(BACKUP_PREF);if(Object.hasOwn(BACKUP_MODES,backupSaved))backupMode=backupSaved;const historySaved=localStorage.getItem(HISTORY_PREF);if(Object.hasOwn(HISTORY_MODES,historySaved))historyMode=historySaved;}catch{}
 const node=(tag,text,css)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(css)e.className=css;return e;};
 const btn=(label,fn)=>{const b=node('button',label,'secondary');b.type='button';b.addEventListener('click',fn);return b;};
 const valid=seq=>active&&seq===generation&&allowed();
 const call=async(name,args)=>{const {data,error}=await client.rpc(name,args||{});if(error)throw new Error('Backup monitoring or authorization is unavailable.');return data;};
 function stopMetadataTimer(){if(metadataTimer!==null){clearInterval(metadataTimer);metadataTimer=null;}if(ageTimer!==null){clearInterval(ageTimer);ageTimer=null;}metadataBusy=false;}
 function hide(){active=false;generation++;stopMetadataTimer();host.replaceChildren();host.hidden=true;}
 function checkedTime(stamp){
  const e=node('p','Last checked: '+fmtDate(stamp),'backup-detail');
  if(stamp&&Number.isFinite(Date.parse(stamp))){const age=node('span',' · '+ageLabel(stamp));age.dataset.monitorAge=stamp;e.append(age);}
  return e;
 }
 function updateAges(){for(const e of host.querySelectorAll('[data-monitor-age]'))e.textContent=' · '+ageLabel(e.dataset.monitorAge);}
 function renderWebsite(panel,raw){
  const rows=websiteView(raw),grid=node('div',undefined,'backup-product-grid');
  grid.setAttribute('aria-label','Sampled public website health');
  const label={up:'Reachable',suspect:'First failure — checking',down:'Down at sampled endpoint',probe_issue:'Probe issue — not verified outage',unknown:'Unknown / waiting'};
  const colors={up:'#168068',suspect:'#cf8d29',down:'#c94f54',probe_issue:'#a76da6',unknown:'#a0aba7'};
  const counts=Object.fromEntries(Object.keys(label).map(k=>[k,rows.filter(r=>r.status===k).length]));
  const summary=node('div',undefined,'monitor-kpis website-kpis');
  const trendToday=rows.filter(r=>r.samples!==null&&r.samples>0&&r.successes!==null&&r.failedSamples!==null&&r.successes+r.failedSamples===r.samples);
  const samples=trendToday.reduce((n,r)=>n+r.samples,0),successes=trendToday.reduce((n,r)=>n+r.successes,0),failed=trendToday.reduce((n,r)=>n+r.failedSamples,0);
  for(const [name,value,detail] of [
   ['Reachable websites',counts.up+' / '+rows.length,'Most recent valid public portal samples'],
   ['Confirmed sampled incidents',String(counts.down),counts.suspect+' first failure(s) · '+counts.probe_issue+' probe issue(s)'],
   ['Today’s observed checks',samples?String(samples):'Awaiting samples',samples?successes+' reachable · '+failed+' failed · IST':'No observed checks yet']
  ]){const c=node('article',undefined,'monitor-kpi');c.append(node('p',name,'monitor-kpi-label'),node('strong',value,'monitor-kpi-value'),node('p',detail,'backup-detail'));summary.append(c);}
  const visual=node('section',undefined,'monitor-ranking website-visuals');visual.append(node('h3','Website reachability at a glance'));
  const formatControls=node('div',undefined,'monitor-trend-controls website-format-controls'),formatLabel=node('label','Graph format'),formatSelect=node('select');
  formatSelect.setAttribute('aria-label','Website reachability graph format');
  for(const [value,text] of Object.entries(WEBSITE_MODES)){const opt=node('option',text);opt.value=value;formatSelect.append(opt);}
  formatSelect.value=websiteMode;formatLabel.append(formatSelect);formatControls.append(formatLabel);
  const reachability=node('div',undefined,'website-reachability-format');
  const statusDescription='Website status distribution: '+Object.keys(counts).map(k=>label[k]+' '+counts[k]).join(', ');
  const shortLabel={up:'Reachable',suspect:'First failure',down:'Down',probe_issue:'Probe issue',unknown:'Unknown'};
  const chartColors={up:'#176b62',suspect:'#98630d',down:'#a93645',probe_issue:'#824c80',unknown:'#637873'};
  function drawReachability(){
   reachability.replaceChildren();reachability.dataset.format=websiteMode;
   if(websiteMode==='circle'){
  const layout=node('div',undefined,'monitor-chart-layout'),ring=node('div',undefined,'monitor-donut');ring.setAttribute('role','img');ring.setAttribute('aria-label','Website status distribution: '+Object.keys(counts).map(k=>label[k]+' '+counts[k]).join(', '));
  let position=0;const slices=[];for(const [k,count] of Object.entries(counts)){if(!count)continue;const end=position+count/rows.length*100;slices.push(colors[k]+' '+position+'% '+end+'%');position=end;}
  ring.style.background='conic-gradient('+slices.join(',')+')';const center=node('div',undefined,'monitor-donut-center');center.append(node('strong',counts.up+' / '+rows.length),node('span','Reachable'));ring.append(center);
  const stateLegend=node('div',undefined,'website-state-legend');for(const [k,count] of Object.entries(counts)){const row=node('div',undefined,'website-state-pill'),dot=node('span',undefined,'monitor-color-dot');dot.style.background=colors[k];row.append(dot,node('span',label[k]),node('strong',String(count)));stateLegend.append(row);}
  layout.append(ring,stateLegend);reachability.append(layout);
   }else if(websiteMode==='horizontal'){
    const chart=node('div',undefined,'website-reach-horizontal');chart.setAttribute('role','img');chart.setAttribute('aria-label',statusDescription);
    for(const [key,count] of Object.entries(counts)){const line=node('div',undefined,'website-reach-horizontal-row'),heading=node('div',undefined,'website-reach-horizontal-head'),dot=node('span',undefined,'monitor-color-dot');dot.style.background=chartColors[key];heading.append(dot,node('span',label[key]),node('strong',count+' / '+rows.length));const track=node('div',undefined,'website-reach-track'),bar=node('span');bar.style.width=(count/rows.length*100)+'%';bar.style.background=chartColors[key];track.append(bar);line.append(heading,track);chart.append(line);}reachability.append(chart);
   }else if(websiteMode==='vertical'){
    const chart=node('div',undefined,'website-reach-columns');chart.setAttribute('role','img');chart.setAttribute('aria-label',statusDescription);
    for(const [key,count] of Object.entries(counts)){const column=node('div',undefined,'website-reach-column'),track=node('div',undefined,'website-reach-column-track'),bar=node('span');bar.style.height=(count/rows.length*100)+'%';bar.style.background=chartColors[key];track.append(bar);column.append(node('strong',String(count)),track,node('span',shortLabel[key]));chart.append(column);}reachability.append(chart);
   }else{
    const tiles=node('div',undefined,'website-reach-tiles');
    for(const item of rows){const tile=node('article',undefined,'website-reach-tile'),head=node('div',undefined,'website-reach-tile-head'),dot=node('span',undefined,'monitor-color-dot');dot.style.background=chartColors[item.status];tile.style.setProperty('--website-tile-accent',chartColors[item.status]);head.append(dot,node('strong',item.label));tile.append(head,node('p',label[item.status],'website-reach-tile-status'),node('p',item.fresh?'HTTP '+(item.httpStatus??'Unknown')+' · '+(item.latency===null?'Unknown response':item.latency+' ms'):'No current valid sample','backup-detail'),checkedTime(item.checkedAt));tiles.append(tile);}reachability.append(tiles);
   }
   reachability.append(node('p','Latest sampled public portal status only · '+counts.up+' reachable · '+counts.unknown+' unknown. No historical availability or SLA is inferred.','backup-detail website-reach-note'));
   updateAges();
  }
  formatSelect.addEventListener('change',()=>{if(Object.hasOwn(WEBSITE_MODES,formatSelect.value)){websiteMode=formatSelect.value;try{localStorage.setItem(WEBSITE_PREF,websiteMode);}catch{}drawReachability();}});
  visual.append(formatControls,reachability);drawReachability();
  const latencyChart=node('div',undefined,'website-latency-chart');latencyChart.append(node('h3','Latest measured response time'));
  const maxLatency=Math.max(1,...rows.filter(r=>r.latency!==null).map(r=>r.latency));
  for(const row of rows){const item=node('div',undefined,'monitor-bar-row'),top=node('div',undefined,'monitor-bar-top'),dot=node('span',undefined,'monitor-color-dot');dot.style.background=colors[row.status];top.append(dot,node('span',row.label),node('strong',row.latency===null?'Unknown':row.latency+' ms'));item.append(top);const track=node('div',undefined,'monitor-bar-track');
   if(row.latency!==null){const bar=node('span',undefined,'monitor-bar-fill');bar.style.width=(row.latency/maxLatency*100)+'%';bar.style.background=colors[row.status];track.append(bar);track.setAttribute('aria-label',row.label+' measured response time '+row.latency+' milliseconds');}else track.classList.add('monitor-bar-unknown');item.append(track);latencyChart.append(item);}
  latencyChart.append(node('p','Bars compare latest observed response times, not an SLA or predicted downtime.','backup-detail'));visual.append(latencyChart);

  const daily=node('section',undefined,'monitor-ranking website-daily');daily.append(node('h3','Today’s sampled checks (IST)'));
  if(samples){const track=node('div',undefined,'website-sample-track');track.setAttribute('role','img');track.setAttribute('aria-label',successes+' reachable of '+samples+' recorded checks');for(const [kind,n,color] of [['Reachable',successes,colors.up],['Failed',failed,colors.down]]){if(!n)continue;const segment=node('span');segment.style.width=(n/samples*100)+'%';segment.style.background=color;segment.title=kind+': '+n;track.append(segment);}daily.append(track,node('p',successes+' reachable checks · '+failed+' failed checks · '+(successes/samples*100).toFixed(1)+'% of observed checks reachable.','backup-detail'));}
  else daily.append(node('p','No actual daily samples yet. No uptime percentage is displayed.','backup-detail'));
  for(const row of rows){const line=node('div',undefined,'monitor-bar-row'),top=node('div',undefined,'website-daily-label');top.append(node('span',row.label),node('strong',row.samples!==null&&row.samples>0&&row.successes!==null&&row.failedSamples!==null?row.successes+' / '+row.samples:'Awaiting samples'));line.append(top);const track=node('div',undefined,'website-sample-track');if(row.samples!==null&&row.samples>0&&row.successes!==null&&row.failedSamples!==null&&row.successes+row.failedSamples===row.samples){for(const [n,color] of [[row.successes,colors.up],[row.failedSamples,colors.down]]){if(!n)continue;const segment=node('span');segment.style.width=(n/row.samples*100)+'%';segment.style.background=color;track.append(segment);}}else track.classList.add('monitor-bar-unknown');line.append(track);daily.append(line);}
  daily.append(node('p','Only observed probe attempts are counted; failed probe attempts may include monitoring routing issues, not confirmed website downtime. Missing checks and brief outages are not inferred.','backup-detail'));
  for(const row of rows){
   const card=node('article',undefined,'backup-product-card website-source-card'),head=node('div',undefined,'backup-product-heading');card.style.setProperty('--website-accent',colors[row.status]);
   head.append(node('h3',row.label+' website'),node('span',label[row.status],'backup-badge '+(row.status==='up'?'backup-badge-verified':row.status==='down'?'backup-badge-down':'backup-badge-unknown')));
   const metric=node('div',undefined,'website-response-metric');metric.append(node('span','Latest response time'),node('strong',row.latency===null?'Unknown':row.latency+' ms'));
   card.append(head,metric,node('p',row.key==='vendor_partner'?'Shared public portal; individual account sign-in is not tested.':'Public portal response only; authenticated workflows not tested.','backup-detail'),
     node('p','HTTP status: '+(row.httpStatus??'Unknown')+' · Response: '+(row.latency===null?'Unknown':row.latency+' ms'),'backup-size'),checkedTime(row.checkedAt));
   if(row.fresh&&row.failures!==null)card.append(node('p','Consecutive failed samples: '+row.failures,'backup-detail'));
   if(row.firstFailed)card.append(node('p','First observed failure: '+fmtDate(row.firstFailed),'backup-detail'));
   if(row.confirmed)card.append(node('p','Incident confirmed: '+fmtDate(row.confirmed),'backup-detail'));
   if(row.gap)card.append(node('p','Sampling gap: exact duration unknown.','backup-detail'));
   if(row.samples!==null)card.append(node('p','Today (IST): '+row.samples+' samples · '+(row.successes??0)+' reachable · '+(row.failedSamples??0)+' failed','backup-detail'));
   grid.append(card);
  }
  const history=node('section',undefined,'monitor-incidents');history.append(node('h3','Observed downtime history'));
  const historyAvailable=raw?.scope==='public_http_sampled'&&Array.isArray(raw.recent_incidents);
  const incidents=historyAvailable?raw.recent_incidents.filter(i=>i&&Object.hasOwn(WEBSITE_LABELS,i.source)).slice(0,30):[];
  const knownIssues=incidents.filter(knownInitialAliasIncident).length,confirmedCount=incidents.length-knownIssues;
  const freshCount=rows.filter(r=>r.fresh).length,latest=rows.filter(r=>r.checkedAt).map(r=>r.checkedAt).sort((a,b)=>Date.parse(b)-Date.parse(a))[0];
  const historyStatus=node('p',latest?'Latest observed website check (UTC): '+fmtDate(latest):'Latest observed website check: Unknown','backup-detail monitor-history-latest');
  if(latest){const age=node('span',' · '+ageLabel(latest));age.dataset.monitorAge=latest;historyStatus.append(age);}
  historyStatus.append(node('span',' · '+freshCount+' / '+rows.length+' current valid samples'));
  history.append(historyStatus);
  const historyMessage=!historyAvailable?'Awaiting genuine incident history telemetry.':confirmedCount===0&&counts.up===rows.length?'No new confirmed downtime in available incident history. All '+rows.length+' latest public portal samples are reachable.':confirmedCount===0?'No confirmed downtime rows in available incident history; '+freshCount+' / '+rows.length+' current valid samples. Current or unobserved outages cannot be ruled out.':confirmedCount+' recorded incident(s), excluding known initial monitor routing issues; '+counts.down+' currently sampled down.';
  history.append(node('p',historyMessage,'backup-detail monitor-history-status'),node('p','History records observed failure and recovery transitions only. Healthy checks update the latest timestamp and daily counts, not incident rows. Brief outages between samples may be missed.','backup-detail'));
  const details=node('details',undefined,'monitor-history-details'),view=node('summary');
  details.open=historyOpen;const updateHistoryControl=()=>{view.textContent=(details.open?'Hide history':'View history')+' · '+incidents.length+' record(s)'+(knownIssues?' · '+knownIssues+' probe issue(s)':'');};
  updateHistoryControl();view.addEventListener('click',()=>{historyOpen=!details.open;});details.addEventListener('toggle',()=>{if(details.isConnected)historyOpen=details.open;updateHistoryControl();});
  const historyControls=node('div',undefined,'monitor-trend-controls monitor-history-controls'),historyLabel=node('label','History view'),historySelect=node('select');
  historySelect.setAttribute('aria-label','Observed downtime history view');
  for(const [key,text] of Object.entries(HISTORY_MODES)){const opt=node('option',text);opt.value=key;historySelect.append(opt);}
  historySelect.value=historyMode;historyLabel.append(historySelect);historyControls.append(historyLabel);
  const historyRecords=node('div',undefined,'monitor-history-records');
  const probeNote='Initial monitor routing issue: independent public website checks returned HTTP 200. Not verified downtime. Raw history retained.';
  const incidentSpan=i=>{const start=Date.parse(i.started_at),end=Date.parse(i.recovered_at||i.last_failed_at);return Number.isFinite(start)&&Number.isFinite(end)&&end>=start?(knownInitialAliasIncident(i)?'Observed probe issue span: ':'Observed span: ')+Math.floor((end-start)/60000)+'m '+Math.floor((end-start)%60000/1000)+'s'+(i.sampling_gap?' · sampling gap, exact downtime unknown':' · sampled estimate, not exact outage duration'):'Observed span: Unknown';};
  const recoveryText=i=>i.recovered_at?'Recovery first observed: '+fmtDate(i.recovered_at):'Recovery not yet observed';
  function drawHistory(){
   historyRecords.replaceChildren();historyRecords.dataset.format=historyMode;
   if(!incidents.length){historyRecords.append(node('p',historyAvailable?'No incident or probe-issue rows recorded in the available history.':'Awaiting genuine website telemetry.','backup-detail'));return;}
   if(historyMode==='table'){
    const wrapper=node('div',undefined,'monitor-history-table-scroll');wrapper.tabIndex=0;wrapper.setAttribute('role','region');wrapper.setAttribute('aria-label','Observed incident history table, scroll horizontally on small screens');
    const table=node('table',undefined,'monitor-history-table'),caption=node('caption','Observed incident and probe-issue records (UTC)'),head=node('thead'),header=node('tr'),body=node('tbody');
    for(const col of ['Reporting portal','Type','Observed failure times','Recovery','Observed span']){const th=node('th',col);th.scope='col';header.append(th);}head.append(header);table.append(caption,head,body);
    for(const i of incidents){const tr=node('tr'),title=node('th',WEBSITE_LABELS[i.source]);title.scope='row';const dates=node('td'),list=node('dl',undefined,'monitor-history-table-dates');
    for(const [label,stamp] of [['First failed',i.started_at],['Confirmed',i.confirmed_at],['Last failed',i.last_failed_at]])list.append(node('dt',label),node('dd',fmtDate(stamp)));dates.append(list);
    tr.append(title,node('td',knownInitialAliasIncident(i)?probeNote:'Observed incident'),dates,node('td',i.recovered_at?fmtDate(i.recovered_at):'Not yet observed'),node('td',incidentSpan(i)));body.append(tr);}
    wrapper.append(table);historyRecords.append(wrapper);
   }else if(historyMode==='timeline'){
    const list=node('ol',undefined,'monitor-history-timeline');
    for(const i of incidents){const knownIssue=knownInitialAliasIncident(i),entry=node('li',undefined,'monitor-history-event'),head=node('div',undefined,'monitor-history-event-head');head.append(node('strong',WEBSITE_LABELS[i.source]),node('span',knownIssue?'Probe issue — not verified downtime':i.recovered_at?'Observed recovery':'Recovery unobserved','backup-badge '+(knownIssue?'backup-badge-unknown':i.recovered_at?'backup-badge-verified':'backup-badge-unknown')));entry.append(head,...(knownIssue?[node('p',probeNote,'monitor-probe-note')]:[]));const events=node('dl',undefined,'monitor-history-event-dates');for(const [label,value] of [['First failed',fmtDate(i.started_at)],['Confirmed',fmtDate(i.confirmed_at)],['Last failed',fmtDate(i.last_failed_at)],['Recovery',i.recovered_at?fmtDate(i.recovered_at):'Not yet observed']])events.append(node('dt',label),node('dd',value));entry.append(events,node('p',incidentSpan(i),'backup-detail'));list.append(entry);}historyRecords.append(list);
   }else{
    for(const i of incidents){const knownIssue=knownInitialAliasIncident(i),box=node('article',undefined,'monitor-incident');box.append(node('strong',WEBSITE_LABELS[i.source]),...(knownIssue?[node('p',probeNote,'monitor-probe-note')]:[]),node('p','First observed failure: '+fmtDate(i.started_at)),node('p','Confirmed: '+fmtDate(i.confirmed_at)+' · Last failed sample: '+fmtDate(i.last_failed_at)),node('p',recoveryText(i)));const span=incidentSpan(i);if(span!=='Observed span: Unknown')box.append(node('p',span));historyRecords.append(box);}
   }
  }
  historySelect.addEventListener('change',()=>{if(Object.hasOwn(HISTORY_MODES,historySelect.value)){historyMode=historySelect.value;try{localStorage.setItem(HISTORY_PREF,historyMode);}catch{}drawHistory();}});
  details.append(view,historyControls,historyRecords);history.append(details);drawHistory();
  panel.replaceChildren(node('h3','Website & downtime monitor'),node('p','Direct public portal HTTP checks every minute once activated. Two consecutive failed samples can indicate a possible public portal outage; routing or redirect failures are probe issues,  short or unobserved outages may be missed. Display age updates every second without sending requests. No login, orders, or database records are accessed.','backup-detail'),summary,visual,daily,grid,history);
 }
 function renderMetadata(panel,raw,storage){
  const rows=metadataView(raw),ranked=rankStorage(raw,storage),known=ranked.filter(r=>r.size!==null);
  const total=known.reduce((n,r)=>n+r.size,0);
  const heading=node('h3','Live Production Database Monitor');
  const intro=node('p','Read-only provider metadata, checked every 10 minutes; this is not an encrypted Drive copy, application uptime, or tested restore.','backup-detail');
  const summary=node('div',undefined,'monitor-kpis');
  for(const [label,value,detail] of [
   ['Measured database storage',known.length?fmtSize(total):'Unknown',known.length+' of '+ranked.length+' physical databases measured'],
   ['Highest storage workspace',known.length?known[0].label:'Awaiting telemetry',known.length?fmtSize(known[0].size)+' measured (not capacity)':'No verified measurement'],
   ['D1 source reachability',rows.filter(r=>r.reachable).length+' / '+rows.length,'Metadata reachable · not website uptime']
  ]){
   const card=node('article',undefined,'monitor-kpi');card.append(node('p',label,'monitor-kpi-label'),node('strong',value,'monitor-kpi-value'),node('p',detail,'backup-detail'));summary.append(card);
  }
  const ranking=node('section',undefined,'monitor-ranking');ranking.append(node('h3','Storage distribution and ranking'));
  const chart=node('div',undefined,'monitor-chart-layout');
  if(known.length){
   const donut=node('div',undefined,'monitor-donut');donut.setAttribute('role','img');
   donut.setAttribute('aria-label','Measured physical database storage distribution, not provider capacity');
   let pos=0;const segments=[];
   if(total>0)for(const r of known){const end=pos+r.size/total*100;const color=STORAGE_COLORS[r.key]||'#788581';segments.push(color+' '+pos+'% '+end+'%');pos=end;}
   donut.style.background=segments.length?'conic-gradient('+segments.join(',')+')':'#e3ece9';
   const center=node('div',undefined,'monitor-donut-center');center.append(node('strong',fmtSize(total)),node('span','Measured total'));donut.append(center);
   chart.append(donut);
   const bars=node('div',undefined,'monitor-bar-list');
   for(const r of ranked){const line=node('article',undefined,'monitor-bar-row'),top=node('div',undefined,'monitor-bar-top'),dot=node('i',undefined,'monitor-color-dot');dot.style.background=STORAGE_COLORS[r.key]||'#788581';top.append(dot,node('span',r.label),node('strong',fmtSize(r.size)));line.append(top);
    const track=node('div',undefined,'monitor-bar-track');if(r.size!==null&&total>0){const bar=node('span',undefined,'monitor-bar-fill');bar.style.width=(r.size/total*100)+'%';bar.style.background=STORAGE_COLORS[r.key]||'#788581';track.append(bar);track.setAttribute('aria-label',r.label+' '+(r.size/total*100).toFixed(2)+'% of measured total');}
    else track.classList.add('monitor-bar-unknown');
    line.append(track,node('p',r.size!==null&&total>0?(r.size/total*100).toFixed(1)+'% of measured database storage':'Measurement unavailable','backup-detail'));bars.append(line);
   }chart.append(bars);
  }else chart.append(node('p','Awaiting verified database measurements. Unknown values are not treated as zero.','backup-detail'));
  ranking.append(chart,node('p','Share of measured database bytes only, not quota or disk capacity. Marketplace, Vendor and Partner share one physical database. Drive backup quota and external attachment/R2 storage are separate.','backup-detail'));
  const grid=node('div',undefined,'backup-product-grid monitor-source-grid');grid.setAttribute('aria-label','Distinct production database sources');
  const pg=ranked.find(r=>r.key==='healthcare_postgres');
  const cards=[...(pg?[{...pg,note:'Health Care PostgreSQL physical database size. Capacity unknown. Not a backup.',reachable:pg.size!==null,fresh:pg.size!==null,rollback:null}]:[]),...rows];
  for(const row of cards){
   const card=node('article',undefined,'backup-product-card monitor-source-card');card.style.setProperty('--monitor-accent',STORAGE_COLORS[row.key]||'#788581');
   const head=node('div',undefined,'backup-product-heading'),isPG=row.key==='healthcare_postgres';
   const label=row.reachable?(isPG?'Size measured':'Metadata reachable'):row.fresh?'Metadata unavailable':row.checkedAt?'Stale — unknown':'Awaiting live telemetry';
   head.append(node('h3',row.label),node('span',label,'backup-badge '+(row.reachable?'backup-badge-verified':'backup-badge-unknown')));
   const size=node('div',undefined,'monitor-source-size');size.append(node('span','Database size'),node('strong',fmtSize(row.size)));
   const share=row.size!==null&&total>0?row.size/total*100:null,track=node('div',undefined,'monitor-bar-track');
   if(share!==null){const bar=node('span',undefined,'monitor-bar-fill');bar.style.width=share+'%';bar.style.background=STORAGE_COLORS[row.key]||'#788581';track.append(bar);}else track.classList.add('monitor-bar-unknown');
   card.append(head,size,track,node('p',share===null?'Share unavailable':share.toFixed(1)+'% of measured storage · capacity unknown','backup-detail'),node('p',row.note,'backup-detail'));
   if(!isPG)card.append(node('p','Provider rollback bookmark: '+(row.rollback===true?'Available':row.rollback===false?'Unavailable':'Unknown'),'backup-detail'));
   card.append(checkedTime(row.checkedAt));
   grid.append(card);
  }
  const trend=node('section',undefined,'monitor-trend');trend.append(node('h3','Storage trend over time'));renderStorageTrend(trend,storage);
  panel.replaceChildren(heading,intro,summary,ranking,grid,trend);
 }
 function renderStorageTrend(panel,storage){
  const entries=storageTrendSeries(storage),all=entries.filter(s=>s.points.length),bounds=trendBounds(all);
  const controls=node('div',undefined,'monitor-trend-controls'),label=node('label','Graph format'),select=node('select');
  select.setAttribute('aria-label','Storage graph format');
  for(const [value,text] of Object.entries(TREND_MODES)){const opt=node('option',text);opt.value=value;select.append(opt);}
  select.value=trendMode;label.append(select);controls.append(label);
  const note=node('p','Last 14 days available · measured database size in MiB · timestamps in IST','monitor-trend-meta');
  const display=node('div',undefined,'monitor-trend-display');const legend=node('div',undefined,'monitor-trend-legend');
  for(const item of entries){const tag=node('span'),dot=node('i',undefined,'monitor-color-dot');dot.style.background=item.color;tag.append(dot,node('span',item.short));legend.append(tag);}
  const table=node('details',undefined,'monitor-trend-details'),summary=node('summary','View measured values and timestamps');
  table.open=trendDetails;table.addEventListener('toggle',()=>{trendDetails=table.open;});
  table.append(summary);
  for(const row of entries){const section=node('section');section.append(node('h4',row.label));if(!row.points.length)section.append(node('p','No valid observations yet.','backup-detail'));
   else {const list=node('ul');for(const p of row.points){const li=node('li');li.append(node('span',new Date(p.time).toISOString()+' · '+stampLabel(p.time)+' IST'),node('strong',fmtTrendBytes(p.bytes)+' ('+p.bytes.toLocaleString('en-IN')+' bytes)'));list.append(li);}section.append(list);}table.append(section);
  }
  const svg=(tag,attrs={},value)=>{const el=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [key,val] of Object.entries(attrs))el.setAttribute(key,String(val));if(value!==undefined)el.textContent=value;return el;};
  const titleFor=(s,p)=>s.label+' · '+new Date(p.time).toISOString()+' · '+fmtTrendBytes(p.bytes);
  function graph(series,type,caption){
   const card=node('article',undefined,'monitor-trend-card');
   const head=node('div',undefined,'monitor-trend-card-head');head.append(node('h4',caption));
   if(series.length===1&&series[0].points.length){const row=series[0],p=row.points.at(-1),delta=p.bytes-row.points[0].bytes;head.append(node('strong',fmtTrendBytes(p.bytes)),node('span',row.points.length<2?'One measured observation':delta===0?'No measured change':(delta>0?'+':'−')+fmtTrendBytes(Math.abs(delta))+' measured change','monitor-trend-delta'));}
   else if(series.length>1)head.append(node('strong',series.filter(s=>s.points.length).length+' / '+series.length+' sources'),node('span','Separate database series','monitor-trend-delta'));
   card.append(head);
   if(!series.some(s=>s.points.length)){card.append(node('p','Awaiting storage observations','monitor-trend-empty'));return card;}
   const scale=trendScale(series),isMini=type==='mini',W=410,H=isMini?150:210,left=56,right=14,top=22,bottom=44;
   const w=W-left-right,h=H-top-bottom,range=bounds?bounds[1]-bounds[0]:0;
   const x=t=>left+(range?(t-bounds[0])/range:.5)*w,y=b=>top+h-(b/MiB)/scale*h;
   const chart=svg('svg',{viewBox:'0 0 '+W+' '+H,role:'img','aria-label':caption+' '+type+' chart. Measured database size in MiB, India Standard Time.',class:'monitor-trend-svg'});
   chart.append(svg('title',{},caption+' — actual measured sizes only'));
   for(let i=0;i<=3;i++){const v=scale*i/3,py=y(v*MiB);chart.append(svg('line',{x1:left,y1:py,x2:W-right,y2:py,class:'monitor-trend-gridline'}),svg('text',{x:left-7,y:py+4,'text-anchor':'end',class:'monitor-trend-axis'},tickValue(v)));}
   chart.append(svg('text',{x:left,y:top-7,class:'monitor-trend-unit'},'MiB'));
   const axisTimes=bounds&&bounds[0]!==bounds[1]?bounds:[bounds?.[0]];
   for(const [i,t] of axisTimes.entries())if(Number.isFinite(t)){const px=x(t),d=stampLabel(t,true);chart.append(svg('line',{x1:px,y1:top+h,x2:px,y2:top+h+5,class:'monitor-trend-baseline'}),svg('text',{x:px,y:top+h+20,'text-anchor':axisTimes.length===1?'middle':i===0?'start':'end',class:'monitor-trend-axis'},d));}
   chart.append(svg('text',{x:left+w/2,y:H-4,'text-anchor':'middle',class:'monitor-trend-unit'},'Observed time (IST)'));
   for(const s of series){
    const coords=s.points.map(p=>[x(p.time),y(p.bytes)]);
    if(coords.length>1){
     const line=coords.map(([px,py])=>px+','+py).join(' ');
     if(type==='area')chart.append(svg('polygon',{points:coords[0][0]+','+(top+h)+' '+line+' '+coords.at(-1)[0]+','+(top+h),fill:s.color,'fill-opacity':'0.12'}));
     chart.append(svg('polyline',{points:line,fill:'none',stroke:s.color,'stroke-width':2,'stroke-dasharray':'4 3','stroke-linejoin':'round','vector-effect':'non-scaling-stroke'}));
    }
    for(const [idx,p] of s.points.entries()){
     const [px,py]=coords[idx],circle=svg('circle',{cx:px,cy:py,r:3.4,fill:s.color,stroke:'#fff','stroke-width':1,class:'monitor-trend-point','data-source':s.key,'data-bytes':p.bytes,'data-time':p.time});
     circle.append(svg('title',{},titleFor(s,p)));chart.append(circle);
    }
   }
   card.append(chart);return card;
  }
  function grouped(series,caption){
   const card=node('article',undefined,'monitor-trend-card');card.append(node('h4',caption));
   const scale=trendScale(series);
   card.append(node('p','Scale (MiB) · outline: first · solid: latest','monitor-trend-meta'));
   const groups=node('div',undefined,'monitor-trend-bar-groups');card.append(groups);
   for(const s of series){
    const group=node('div',undefined,'monitor-trend-bar-group');group.append(node('h5',s.label));
    const ticks=node('div',undefined,'monitor-trend-bar-ticks');for(let i=0;i<=3;i++)ticks.append(node('span',tickValue(scale*i/3)));group.append(ticks);
    if(!s.points.length){group.append(node('p','No valid observations yet','backup-detail'));groups.append(group);continue;}
    const selected=s.points.length>1?[['First',s.points[0]],['Latest',s.points.at(-1)]]:[['Only observation',s.points[0]]];
    for(const [type,p] of selected){
     const line=node('div',undefined,'monitor-trend-bar-line'),text=node('span',type+' · '+stampLabel(p.time)),value=node('strong',fmtTrendBytes(p.bytes)),track=node('div',undefined,'monitor-trend-bar-track'),bar=node('span');
     bar.style.width=p.bytes/MiB/scale*100+'%';bar.style.backgroundColor=type==='First'?'transparent':s.color;bar.style.borderColor=s.color;if(p.bytes===0)bar.style.borderWidth='0';bar.className=type==='First'?'is-first':'is-latest';
     track.setAttribute('role','img');track.setAttribute('aria-label',titleFor(s,p));track.append(bar);line.append(text,value,track);group.append(line);
    }groups.append(group);
   }return card;
  }
  function storageCircle(){
   const card=node('article',undefined,'monitor-trend-card storage-circle-card');card.append(node('h4','Latest recorded storage share'));
   const latest=entries.filter(s=>s.points.length),total=latest.reduce((sum,s)=>sum+s.points.at(-1).bytes,0);
   if(!latest.length){card.append(node('p','No measured storage observations yet. Unknown values are not zero.','monitor-trend-empty'));return card;}
   const layout=node('div',undefined,'monitor-chart-layout'),ring=node('div',undefined,'monitor-donut');ring.setAttribute('role','img');ring.setAttribute('aria-label','Latest recorded physical database storage share (not capacity): '+entries.map(s=>s.label+' '+(s.points.length?fmtTrendBytes(s.points.at(-1).bytes):'Unknown')).join(', '));
   let position=0;const slices=[];
   if(total>0)for(const row of latest){const bytes=row.points.at(-1).bytes;if(!bytes)continue;const end=position+bytes/total*100;slices.push(row.color+' '+position+'% '+end+'%');position=end;}
   ring.style.background=slices.length?'conic-gradient('+slices.join(',')+')':'#e3ece9';
   const center=node('div',undefined,'monitor-donut-center');center.append(node('strong',fmtSize(total)),node('span','Measured total'));ring.append(center);
   const list=node('div',undefined,'storage-circle-legend');
   for(const row of entries){const item=node('div',undefined,'storage-circle-item'),top=node('div',undefined,'monitor-bar-top'),dot=node('span',undefined,'monitor-color-dot'),point=row.points.at(-1);dot.style.background=row.color;
    top.append(dot,node('span',row.label),node('strong',point?fmtTrendBytes(point.bytes):'Unknown'));item.append(top);
    if(point){const pct=total>0?(point.bytes/total*100).toFixed(1)+'% of measured total':'Share unavailable for zero total';item.append(node('p',pct+' · '+stampLabel(point.time)+' IST','backup-detail'));}
    else item.append(node('p','No recorded observation · excluded from total','backup-detail'));
    list.append(item);
   }layout.append(ring,list);card.append(layout,node('p','Latest stored observation per physical database ('+latest.length+' of '+entries.length+' measured). Timestamps can differ. This circle is a size distribution, not a time trend, capacity or Drive quota.','monitor-trend-description'));return card;
  }
  function draw(){
   display.replaceChildren();display.dataset.format=trendMode;
   if(trendMode==='circle'){display.append(storageCircle());return;}
   if(!all.length){display.append(node('p','Trend appears after at least two actual storage observations per source. No historical values are invented.','monitor-trend-empty'));return;}
   const descriptions={line:'Line chart · separate scales for Health Care and smaller databases. Dashed connectors link recorded points only.',area:'Area chart · separate zero-based axes per database. Shading is a visual guide between stored points, not a measurement of intervening values.',bar:'Grouped bars · compares the first and latest recorded size per database; no values are assigned to missing observations.',mini:'Workspace mini-trends · individual zero-based scales with a shared observation timeline.'};
   display.append(node('p',descriptions[trendMode],'monitor-trend-description'));
   const grid=node('div',undefined,'monitor-trend-grid');
   if(trendMode==='line'||trendMode==='bar'){
    const parts=[[entries[0]],[...entries.slice(1)]];
    for(const [i,series] of parts.entries())grid.append(trendMode==='bar'?grouped(series,i===0?'Health Care Postgres':'Other physical databases'):graph(series,'line',i===0?'Health Care Postgres':'Other physical databases'));
   }else for(const s of entries)grid.append(graph([s],trendMode,s.label));
   display.append(grid);
   if(entries.some(s=>s.points.length<2))display.append(node('p','Fewer than two actual observations: some sources have no trend line yet.','monitor-trend-description'));
  }
  select.addEventListener('change',()=>{if(!Object.hasOwn(TREND_MODES,select.value))return;trendMode=select.value;try{localStorage.setItem(TREND_PREF,trendMode);}catch{}draw();});
  const foot=node('p','Actual first and last stored measurements per UTC day only; intermediate samples and missing days are not reconstructed. Physical database storage only; not Drive quota, account capacity or verified backup.','backup-detail monitor-trend-foot');
  panel.append(controls,note,legend,display,table,foot);draw();
 }
 async function refreshMetadata(panel,website,seq){
  if(!valid(seq)||metadataBusy||!panel.isConnected)return;metadataBusy=true;
  const [data,site,storage]=await Promise.all([call('kpm_d1_metadata_status').catch(()=>null),call('kpm_website_health_status').catch(()=>null),call('kpm_monitor_storage_status').catch(()=>null)]);
  if(valid(seq)&&panel.isConnected){renderMetadata(panel,data,storage);renderWebsite(website,site);updateAges();metadataBusy=false;}
 }

 async function show(){
  if(!allowed()){hide();return;}
  stopMetadataTimer();active=true;host.hidden=false;const seq=++generation;host.replaceChildren(node('p','Checking verified backup metadata…'));
  const [raw,metadata,site,storage]=await Promise.all([call('kpm_backup_monitor_status').catch(()=>null),call('kpm_d1_metadata_status').catch(()=>null),call('kpm_website_health_status').catch(()=>null),call('kpm_monitor_storage_status').catch(()=>null)]);
  if(!valid(seq))return;
  const state=monitorView(raw);
  const title=node('h2','Monitor');
  const subtitle=node('p','One workspace for backup coverage, live database storage and website availability.','backup-subtitle');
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
  const coverage=node('article',undefined,'backup-quota-card backup-coverage-card');
  const backup=backupCoverageView(state),verified=backup.counts.verified;
  coverage.append(node('h3','Verified Drive coverage'),node('p',String(verified)+' / '+state.sections.length,'backup-quota-value'),
   node('p','Distinct reporting groups with verified Drive metadata; not a count of accounts or a proof of restore.','backup-detail'));
  const coverageMeter=node('meter',undefined,'backup-meter');coverageMeter.min=0;coverageMeter.max=state.sections.length;coverageMeter.value=verified;
  coverageMeter.setAttribute('aria-label','Reporting groups with verified private Drive metadata');
  coverageMeter.setAttribute('aria-valuetext',verified+' of '+state.sections.length+' reporting groups');
  const coverageControls=node('div',undefined,'monitor-trend-controls backup-coverage-controls'),coverageLabel=node('label','Graph format'),coverageSelect=node('select');
  coverageSelect.setAttribute('aria-label','Central backup coverage graph format');
  for(const [value,label] of Object.entries(BACKUP_MODES)){const opt=node('option',label);opt.value=value;coverageSelect.append(opt);}
  coverageSelect.value=backupMode;coverageLabel.append(coverageSelect);coverageControls.append(coverageLabel);
  const coverageGraph=node('div',undefined,'backup-coverage-format');
  const distributionLabel='Backup coverage by reporting group: '+Object.entries(BACKUP_COVERAGE).map(([k,v])=>v.label+' '+backup.counts[k]).join(', ');
  const countName=k=>backup.counts[k]+' / '+backup.total;
  function drawBackupCoverage(){
   coverageGraph.replaceChildren();coverageGraph.dataset.format=backupMode;
   if(backupMode==='meter'){
    coverageGraph.append(coverageMeter);
   }else if(backupMode==='circle'){
    const layout=node('div',undefined,'monitor-chart-layout backup-coverage-donut-layout'),ring=node('div',undefined,'monitor-donut backup-coverage-donut');
    ring.setAttribute('role','img');ring.setAttribute('aria-label',distributionLabel);
    let position=0;const slices=[];
    for(const [key,info] of Object.entries(BACKUP_COVERAGE)){const count=backup.counts[key];if(!count)continue;const end=position+count/backup.total*100;slices.push(info.color+' '+position+'% '+end+'%');position=end;}
    ring.style.background='conic-gradient('+slices.join(',')+')';
    const center=node('div',undefined,'monitor-donut-center');center.append(node('strong',countName('verified')),node('span','Verified groups'));ring.append(center);
    const legend=node('div',undefined,'backup-coverage-legend');
    for(const [key,info] of Object.entries(BACKUP_COVERAGE)){const row=node('div',undefined,'backup-coverage-leg-row'),dot=node('span',undefined,'monitor-color-dot');dot.style.background=info.color;row.append(dot,node('span',info.label),node('strong',countName(key)));legend.append(row);}
    layout.append(ring,legend);coverageGraph.append(layout);
   }else if(backupMode==='horizontal'){
    const chart=node('div',undefined,'backup-coverage-horizontal');chart.setAttribute('role','img');chart.setAttribute('aria-label',distributionLabel);
    for(const [key,info] of Object.entries(BACKUP_COVERAGE)){const line=node('div',undefined,'backup-coverage-bar'),head=node('div',undefined,'backup-coverage-leg-row'),dot=node('span',undefined,'monitor-color-dot');dot.style.background=info.color;head.append(dot,node('span',info.label),node('strong',countName(key)));const track=node('div',undefined,'monitor-bar-track'),fill=node('span',undefined,'monitor-bar-fill');fill.style.width=(backup.counts[key]/backup.total*100)+'%';fill.style.background=info.color;track.append(fill);line.append(head,track);chart.append(line);}coverageGraph.append(chart);
   }else if(backupMode==='vertical'){
    const chart=node('div',undefined,'backup-coverage-columns');chart.setAttribute('role','img');chart.setAttribute('aria-label',distributionLabel);
    for(const [key,info] of Object.entries(BACKUP_COVERAGE)){const col=node('div',undefined,'backup-coverage-column'),track=node('div',undefined,'backup-coverage-column-track'),fill=node('span');fill.style.height=(backup.counts[key]/backup.total*100)+'%';fill.style.background=info.color;track.append(fill);col.append(node('strong',countName(key)),track,node('span',info.short));chart.append(col);}coverageGraph.append(chart);
   }else{
    const tiles=node('div',undefined,'backup-coverage-tiles');
    for(const item of backup.sections){const tile=node('article',undefined,'backup-coverage-tile'),dot=node('span',undefined,'monitor-color-dot'),head=node('div',undefined,'backup-coverage-tile-head');dot.style.background=BACKUP_COVERAGE[item.category].color;tile.style.setProperty('--backup-coverage-accent',BACKUP_COVERAGE[item.category].color);head.append(dot,node('strong',item.label));tile.append(head,node('p',item.status,'backup-coverage-tile-status'));tiles.append(tile);}coverageGraph.append(tiles);
   }
   if(backupMode!=='meter')coverageGraph.append(node('p','Reporting groups, not storage capacity or account count. Unknown includes historical artifacts without verified Drive provenance. This is not proof of restore or rollback availability.','backup-detail backup-coverage-note'));
  }
  coverageSelect.addEventListener('change',()=>{if(Object.hasOwn(BACKUP_MODES,coverageSelect.value)){backupMode=coverageSelect.value;try{localStorage.setItem(BACKUP_PREF,backupMode);}catch{}drawBackupCoverage();}});
  coverage.append(coverageControls,coverageGraph,node('p','Vendor and partner share a reporting group; no duplicate storage totals.','backup-detail'));
  drawBackupCoverage();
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
   }else card.append(node('p',!s.reported?'No current monitor telemetry.':'No verified Drive backup copy reported.','backup-detail'));
   if(s.key==='ecommerce'||s.key==='vendor_partner')card.append(node('p','Live database metadata: see Marketplace database below.','backup-detail'));
   if(s.key==='crm')card.append(node('p','Live database metadata: see CRM database below.','backup-detail'));
   if(shared)card.append(node('p',primary?'Shared reporting group: vendor and partner; snapshot size counted here only.':'Shared reporting group: see Vendor accounts for snapshot size. No individual account storage attribution.','backup-detail'));
   return card;
  };
  for(const s of state.sections){
   if(s.key==='vendor_partner'){section.append(renderCard(s,'Vendor accounts',true),renderCard(s,'Partner accounts',true,false));}
   else section.append(renderCard(s,s.label));
  }
  const backupPanel=node('section',undefined,'monitor-section');backupPanel.id='monitor-central-backup';backupPanel.setAttribute('aria-label','Central backup');
  backupPanel.append(node('h3','Central Backup'),summary,node('h3','Product backup status'),section,
   node('p','Storage quota may include Gmail and Photos. Hospital-specific, vendor-specific and partner-specific storage attribution is unavailable. Backup history is preserved indefinitely by default; no automatic cleanup.','backup-detail'));
  const livePanel=node('section',undefined,'monitor-section');livePanel.id='monitor-production-db';livePanel.setAttribute('aria-label','Live production database monitoring');renderMetadata(livePanel,metadata,storage);
  const website=node('section',undefined,'monitor-section');website.id='monitor-websites';website.setAttribute('aria-label','Website downtime monitor');renderWebsite(website,site);
  const switcher=node('nav',undefined,'monitor-quick-nav');switcher.setAttribute('aria-label','Monitor sections');for(const [name,panel] of [['Central Backup',backupPanel],['Live Production Database',livePanel],['Website & downtime',website]]){const b=btn(name,()=>panel.scrollIntoView({behavior:'smooth',block:'start'}));switcher.append(b);}
  host.replaceChildren(title,subtitle,switcher,backupPanel,livePanel,website);
  metadataTimer=setInterval(()=>{if(typeof document!=='undefined'&&document.visibilityState==='hidden')return;void refreshMetadata(livePanel,website,seq);},60000);
  ageTimer=setInterval(()=>{if(valid(seq))updateAges();},1000);updateAges();
  if(state.warning)backupPanel.append(node('p','Warning: account-wide storage has reached 90%. No data will be removed automatically.','notice'));
  const refresh=btn('Refresh',()=>void show());backupPanel.append(refresh);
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
    area.append(confirm,result);backupPanel.append(area);
   }catch{if(valid(seq))backupPanel.append(node('p','Preview rejected. Verify MFA, telemetry, holds and eligible recovery copies.'));}
  });
  previewBtn.disabled=!state.canPreview;
  backupPanel.append(previewBtn,node('p','Cleanup requires fresh quota at or above 90%, verified recoverable copies, owner-run worker readiness, two-factor verification and explicit confirmation. If unavailable, no request is authorized.'));
 }
 return {show,hide};
}
