// Development configuration; no real banking data or individual account provisioning.
export function createSetupModule(getClient){
 const root=document.getElementById('setup-content'),nav=document.getElementById('setup-nav');
 let memberships=[],hospitals=[],platform=false,selected='',generation=0;
 const n=(t,v,cl)=>{const e=document.createElement(t);if(v!==undefined)e.textContent=v;if(cl)e.className=cl;return e;};
 const check=({data,error})=>{if(error)throw Error(error.message);return data;};
 const days=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
 const has=(h,...roles)=>memberships.some(m=>m.hospital_id===h&&roles.includes(m.role));
 function configure(m,h,a){memberships=m;hospitals=h;platform=a;nav.hidden=!a&&!m.some(x=>['hospital_admin','receptionist','doctor'].includes(x.role));}
 function reset(){generation++;root.replaceChildren();memberships=[];hospitals=[];platform=false;selected='';nav.hidden=true;}
 async function load(){
  const token=++generation;root.replaceChildren();const c=getClient();
  const top=n('section',undefined,'panel'),status=n('p','Loading setup…');status.setAttribute('role','status');status.setAttribute('aria-live','polite');top.append(n('h2','Hospital setup'),n('p','Development only. Use fictional names and non-payable demo UPI labels.','notice'),status);root.append(top);
  let idx=0;function panel(title,description){const s=n('section',undefined,'panel');s.append(n('h2',title));if(description)s.append(n('p',description,'muted'));root.append(s);return s;}
  function form(s,title,fields,submit,fn){const f=n('form');f.append(n('h3',title));const a={};for(const [k,label,type,choices] of fields){const x=n(type==='select'?'select':'input');x.id='setup-field-'+(++idx);if(type!=='select')x.type=type;x.required=true;if(type==='number'){x.min='0';x.max='100000';x.step='0.01';}if(type==='text')x.maxLength=100;if(type==='select'){const o=n('option','Select…');o.value='';x.append(o);for(const [v,t] of choices){let item=n('option',t);item.value=v;x.append(item);}}const l=n('label',label);l.htmlFor=x.id;f.append(l,x);a[k]=x;}const b=n('button',submit,'primary');b.type='submit';f.append(b);f.onsubmit=async e=>{e.preventDefault();b.disabled=true;try{await fn(Object.fromEntries(Object.entries(a).map(([k,x])=>[k,x.value.trim()])));if(token===generation)await load();}catch(e){if(token===generation)status.textContent='Action not completed: '+e.message;}finally{b.disabled=false;}};s.append(f);}
  function table(s,heads,rows){if(!rows.length){s.append(n('p','No authorized records.','muted'));return;}const wrap=n('div',undefined,'table-wrap'),t=n('table'),head=n('thead'),tr=n('tr');for(const h of heads){let th=n('th',h);th.scope='col';tr.append(th);}head.append(tr);t.append(head);const body=n('tbody');for(const row of rows){let tr=n('tr');for(const v of row)tr.append(n('td',v??'—'));body.append(tr);}t.append(body);wrap.append(t);s.append(wrap);}
  try{
   if(platform){const r=check(await c.from('hospitals').select('id,name,code,active').order('name').limit(1000));if(token!==generation)return;const s=panel('Platform hospital onboarding','Create fictional hospital tenants. Staff invitations and membership assignment still require a trusted operator.');
   form(s,'New demo hospital',[['name','Name beginning Demo','text'],['code','Code beginning DEMO-','text']],'Create demo hospital',v=>c.from('hospitals').insert({name:v.name,code:v.code.toUpperCase()}).then(check));table(s,['Hospital','Code','Status'],r.map(x=>[x.name,x.code,x.active?'Active':'Inactive']));}
   const allowed=hospitals.filter(h=>has(h.id,'hospital_admin','receptionist','doctor'));
   if(!allowed.length){status.textContent=platform?'Platform setup loaded.':'No hospital setup roles.';return;}
   if(!allowed.some(h=>h.id===selected))selected=allowed[0].id;const h=selected;
   const l=n('label','Hospital'),picker=n('select');picker.id='setup-hospital';l.htmlFor=picker.id;for(const x of allowed){const o=n('option',x.name);o.value=x.id;picker.append(o);}picker.value=h;picker.onchange=()=>{selected=picker.value;load();};top.append(l,picker);
   const admin=has(h,'hospital_admin');const q=(t,f='*')=>c.from(t).select(f).eq('hospital_id',h).limit(1000);
   const [d,b,a,doc,u]=await Promise.all([q('departments','id,name'),q('hospital_branches','id,name,code'),q('doctor_availability'),q('staff_profiles','user_id,display_name,role').eq('role','doctor'),admin?q('demo_upi_settings','display_handle'):Promise.resolve({data:[]})]);
   const departments=check(d),branches=check(b),availability=check(a),doctors=check(doc),upi=check(u);if(token!==generation)return;
   const insert=(t,row)=>c.from(t).insert({hospital_id:h,...row}).then(check);
   let s=panel('Departments');if(admin)form(s,'Add department',[['name','Fictional department name beginning Demo','text']],'Add department',v=>insert('departments',{name:v.name}));table(s,['Department'],departments.map(x=>[x.name]));
   s=panel('Branches');if(admin)form(s,'Add branch',[['name','Fictional branch name beginning Demo','text'],['code','Code beginning DEMO-','text']],'Add branch',v=>insert('hospital_branches',{name:v.name,code:v.code.toUpperCase()}));table(s,['Branch name','Code'],branches.map(x=>[x.name,x.code]));
   s=panel('Doctor availability & fees','Planning reference only. Weekly hours in local hospital time; booking conflict checks are not enforced. Fees do not automatically create invoices.');
   if(admin)form(s,'Add recurring availability',[['branch','Branch','select',branches.map(x=>[x.id,x.name])],['doctor','Doctor profile','select',doctors.map(x=>[x.user_id,x.display_name])],['weekday','Day','select',days.map((d,i)=>[String(i),d])],['start','Start time','time'],['end','End time','time'],['fee','Fictional consultation fee (INR)','number']],'Save availability',v=>{if(v.end<=v.start)throw Error('End time must be after start.');return insert('doctor_availability',{branch_id:v.branch,doctor_id:v.doctor,weekday:Number(v.weekday),starts_at:v.start,ends_at:v.end,fee_minor:Math.round(Number(v.fee)*100)});});
   table(s,['Doctor','Branch','Day','Hours','Fee'],availability.map(x=>[doctors.find(y=>y.user_id===x.doctor_id)?.display_name||'Doctor profile',branches.find(y=>y.id===x.branch_id)?.name||'Branch',days[x.weekday],x.starts_at.slice(0,5)+' – '+x.ends_at.slice(0,5),(Number(x.fee_minor)/100).toLocaleString('en-IN',{style:'currency',currency:'INR'})]));
   if(admin){s=panel('Manual UPI demo setting','Only a non-payable demo label is accepted, for example demo-hospital-a@invalid. No QR or real bank account is configured.');s.append(n('p',upi[0]?.display_handle||'Not set'));form(s,'Save demo label',[['handle','Non-payable demo UPI label','text']],'Save label',async v=>{if(upi.length){const rows=check(await c.from('demo_upi_settings').update({display_handle:v.handle}).eq('hospital_id',h).select('display_handle'));if(rows.length!==1)throw Error('Setting unavailable.');}else await insert('demo_upi_settings',{display_handle:v.handle});});}
   status.textContent='Authorized hospital settings loaded.';
  }catch(e){if(token===generation)status.textContent='Unable to load setup: '+e.message;}
 }
 return {configure,reset,load};
}
