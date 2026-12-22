// Tenant access enforced by existing Supabase RLS; no client role grants.
export function createStaffModule(getClient){
 const el=id=>document.getElementById(id),text=(id,msg)=>el(id).textContent=msg;
 let admins=[],doctors=[],directory=[],members=[],profiles=[],patients=[],assignments=[],epoch=0,busy=false;
 const role=r=>r.replaceAll('_',' ').replace(/\b\w/g,c=>c.toUpperCase());
 const label=m=>profiles.find(p=>p.user_id===m.user_id&&p.role===m.role)?.display_name||role(m.role)+' '+m.user_id.slice(0,8);
 const option=(select,value,caption)=>{const o=document.createElement('option');o.value=value;o.textContent=caption;select.append(o);};
 const row=(body,items)=>{const tr=document.createElement('tr');for(const item of items){const td=document.createElement('td');if(typeof item==='string')td.textContent=item;else td.append(item);tr.append(td);}body.append(tr);};
 const selected=()=>el('staff-hospital').value;
 const ok=r=>{if(r.error)throw Error('request');return r.data||[];};
 function reset(){
  epoch++;busy=false;admins=[];doctors=[];directory=[];members=[];profiles=[];patients=[];assignments=[];
  for(const id of ['staff-nav','doctor-nav','staff-panel','doctor-panel'])el(id).hidden=true;
  for(const id of ['staff-rows','assignment-rows','doctor-rows','staff-hospital','staff-member','assign-patient','assign-doctor'])el(id).replaceChildren();
  el('staff-profile-form').reset();el('assignment-form').reset();text('staff-status','');text('doctor-status','');
 }
 function configure(m,d){
  reset();directory=d;admins=m.filter(x=>x.role==='hospital_admin').map(x=>x.hospital_id);
  doctors=m.filter(x=>x.role==='doctor').map(x=>x.hospital_id);
  for(const h of d.filter(x=>x.active&&admins.includes(x.id)))option(el('staff-hospital'),h.id,h.name);
  el('staff-nav').hidden=!admins.length;el('doctor-nav').hidden=!doctors.length;
 }
 function render(){
  const current=el('staff-member').value,body=el('staff-rows');body.replaceChildren();
  for(const m of members)row(body,[label(m),m.user_id.slice(0,8),role(m.role),profiles.find(p=>p.user_id===m.user_id&&p.role===m.role)?.specialty||'—',m.active?'Active':'Inactive']);
  const ms=el('staff-member'),ps=el('assign-patient'),ds=el('assign-doctor');ms.replaceChildren();ps.replaceChildren();ds.replaceChildren();
  for(const m of members.filter(x=>x.active)){option(ms,m.user_id+'|'+m.role,label(m)+' · '+role(m.role));if(m.role==='doctor')option(ds,m.user_id,label(m));}
  if([...ms.options].some(o=>o.value===current))ms.value=current;
  for(const p of patients)option(ps,p.id,p.full_name+' · '+p.mrn);
  el('staff-save').disabled=!ms.options.length;el('assign-save').disabled=!ps.options.length||!ds.options.length;
  const ar=el('assignment-rows');ar.replaceChildren();
  for(const x of assignments){
   const p=patients.find(y=>y.id===x.patient_id),m=members.find(y=>y.user_id===x.user_id&&y.role==='doctor');
   const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent=x.active?'Remove assignment':'Inactive';b.disabled=!x.active;
   b.addEventListener('click',()=>mutate(async()=>ok(await getClient().from('care_assignments').update({active:false}).eq('hospital_id',x.hospital_id).eq('patient_id',x.patient_id).eq('user_id',x.user_id)),'Assignment removed.'));
   row(ar,[p?.full_name||'Test patient',m?label(m):'Doctor',x.active?'Active':'Inactive',b]);
  }
  fillProfile();
 }
 function fillProfile(){
  const [uid,r]=el('staff-member').value.split('|'),p=profiles.find(x=>x.user_id===uid&&x.role===r);
  el('staff-name').value=p?.display_name||'';el('staff-specialty').value=p?.specialty||'';
 }
 async function load(){
  if(busy)return;const h=selected(),token=++epoch;if(!admins.includes(h))return;
  for(const id of ['staff-rows','assignment-rows','staff-member','assign-patient','assign-doctor'])el(id).replaceChildren();
  el('staff-save').disabled=true;el('assign-save').disabled=true;text('staff-status','Loading staff and assignments…');
  try{
   const client=getClient(),r=await Promise.all([
    client.from('memberships').select('user_id,role,active').eq('hospital_id',h).neq('role','patient').order('role').limit(1000),
    client.from('staff_profiles').select('user_id,role,display_name,specialty').eq('hospital_id',h).limit(1000),
    client.from('patients').select('id,full_name,mrn').eq('hospital_id',h).order('full_name').limit(1000),
    client.from('care_assignments').select('hospital_id,patient_id,user_id,active').eq('hospital_id',h).limit(1000)
   ]);
   if(token!==epoch)return;[members,profiles,patients,assignments]=r.map(ok);render();text('staff-status','Staff and assignments updated.');
  }catch{if(token===epoch)text('staff-status','Unable to load staff records. Check hospital access.');}
 }
 async function mutate(operation,message){
  if(busy||!admins.includes(selected()))return;
  busy=true;const token=epoch;el('staff-hospital').disabled=true;el('staff-save').disabled=true;el('assign-save').disabled=true;text('staff-status','Saving…');
  try{await operation();if(token!==epoch)return;busy=false;await load();if(admins.includes(selected()))text('staff-status',message);}
  catch{if(token===epoch)text('staff-status','Change could not be confirmed. Refresh before retrying.');}
  finally{busy=false;el('staff-hospital').disabled=false;el('staff-save').disabled=!el('staff-member').options.length;el('assign-save').disabled=!el('assign-patient').options.length||!el('assign-doctor').options.length;}
 }
 el('staff-hospital').addEventListener('change',load);el('staff-refresh').addEventListener('click',load);el('staff-member').addEventListener('change',fillProfile);
 el('staff-profile-form').addEventListener('submit',e=>{
  e.preventDefault();const h=selected(),[u,r]=el('staff-member').value.split('|'),name=el('staff-name').value.trim(),specialty=el('staff-specialty').value.trim();
  if(!/^demo\s+\S/i.test(name)){text('staff-status','Use a fictional name beginning with Demo.');return;}
  if(!members.some(m=>m.user_id===u&&m.role===r&&m.active))return;
  mutate(async()=>{const c=getClient(),p=profiles.find(x=>x.user_id===u&&x.role===r),v={display_name:name,specialty:specialty||null};
   if(p)ok(await c.from('staff_profiles').update(v).eq('hospital_id',h).eq('user_id',u).eq('role',r));else ok(await c.from('staff_profiles').insert({hospital_id:h,user_id:u,role:r,...v}));},'Staff profile saved.');
 });
 el('assignment-form').addEventListener('submit',e=>{
  e.preventDefault();const h=selected(),p=el('assign-patient').value,u=el('assign-doctor').value;
  if(!patients.some(x=>x.id===p)||!members.some(x=>x.user_id===u&&x.active&&x.role==='doctor'))return;
  const previous=assignments.find(x=>x.patient_id===p&&x.user_id===u);if(previous?.active){text('staff-status','This doctor is already assigned.');return;}
  mutate(async()=>{const c=getClient();if(previous)ok(await c.from('care_assignments').update({active:true}).eq('hospital_id',h).eq('patient_id',p).eq('user_id',u));else ok(await c.from('care_assignments').insert({hospital_id:h,patient_id:p,user_id:u}));},'Doctor assigned.');
 });
 async function loadDoctor(){
  if(!doctors.length)return;const token=++epoch;el('doctor-rows').replaceChildren();text('doctor-status','Loading assigned patients…');
  try{const c=getClient(),{data:user,error:uError}=await c.auth.getUser();if(uError||!user.user)throw Error('session');
   const {data:a,error:aError}=await c.from('care_assignments').select('hospital_id,patient_id').eq('user_id',user.user.id).eq('active',true).in('hospital_id',doctors).limit(1000);
   if(aError)throw Error('assignments');const {data:p,error:pError}=await c.from('patients').select('hospital_id,id,mrn,full_name,date_of_birth').in('hospital_id',doctors).limit(1000);
   if(pError)throw Error('patients');if(token!==epoch)return;const allowed=new Set(a.map(x=>x.hospital_id+'|'+x.patient_id)),rows=p.filter(x=>allowed.has(x.hospital_id+'|'+x.id));
   for(const x of rows)row(el('doctor-rows'),[directory.find(h=>h.id===x.hospital_id)?.name||'Hospital',x.mrn,x.full_name,x.date_of_birth||'—']);
   el('doctor-empty').hidden=rows.length>0;text('doctor-status','Assigned patient directory updated.');
  }catch{if(token===epoch)text('doctor-status','Unable to load assigned patients.');}
 }
 el('doctor-refresh').addEventListener('click',loadDoctor);reset();return {reset,configure,load,loadDoctor};
}
