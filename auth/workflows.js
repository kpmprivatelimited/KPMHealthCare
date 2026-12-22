// Role-specific demo workflows. Every query is tenant-filtered and protected by RLS.
export function createWorkflowModule(getClient) {
 const root=document.getElementById('workflow-content'), nav=document.getElementById('workflow-nav');
 const supported=['hospital_admin','receptionist','doctor','nurse','lab_technician','pharmacist','accountant','patient'];
 let memberships=[], hospitals=[], userId='', generation=0, selected='';
 const node=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
 const roles=()=>memberships.filter(m=>m.hospital_id===selected).map(m=>m.role);
 const has=(...r)=>r.some(x=>roles().includes(x));
 const check=({data,error})=>{if(error)throw Error(error.message);return data;};
 const date=x=>x?new Date(x).toLocaleString('en-IN'):'—';
 const money=n=>new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR'}).format(Number(n)/100);
 const query=(table,fields='*')=>getClient().from(table).select(fields).eq('hospital_id',selected).limit(1000);
 function configure(m,h,u){memberships=m;hospitals=h;userId=u;nav.hidden=!m.some(x=>supported.includes(x.role));if(!m.some(x=>x.hospital_id===selected))selected='';}
 function reset(){generation++;memberships=[];hospitals=[];userId='';selected='';root.replaceChildren();nav.hidden=true;}
 async function load(){
  let token=++generation;root.replaceChildren();
  const allowed=hospitals.filter(h=>memberships.some(m=>m.hospital_id===h.id&&supported.includes(m.role)));
  if(!allowed.length){root.append(node('p','No accessible workflows.'));return;}
  if(!allowed.some(h=>h.id===selected))selected=allowed[0].id;
  const head=node('div',undefined,'panel'), label=node('label','Hospital'), picker=node('select');picker.id='workflow-hospital';label.htmlFor=picker.id;
  for(const h of allowed){let o=node('option',h.name);o.value=h.id;picker.append(o);}picker.value=selected;picker.onchange=()=>{selected=picker.value;load();};
  const status=node('p','Loading authorized records…');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  const reload=node('button','Refresh','secondary');reload.type='button';reload.onclick=load;
  head.append(node('h2',has('patient')?'My care':'Care & billing'),node('p','Fictional demo records only. No real payments or external notifications.','muted'),label,picker,reload,status);root.append(head);
  const h=selected, c=getClient();let patients=[],doctors=[];
  function panel(title,description){let e=node('section',undefined,'panel');e.append(node('h2',title));if(description)e.append(node('p',description,'muted'));root.append(e);return e;}
  function action(label,fn){let b=node('button',label,'secondary');b.type='button';b.onclick=async()=>{b.disabled=true;try{await fn();if(token===generation){await load();}}catch(e){if(token===generation)status.textContent='Action did not complete: '+e.message;}finally{b.disabled=false;}};return b;}
  async function update(table,id,field,value){const rows=check(await c.from(table).update({[field]:value}).eq('hospital_id',h).eq('id',id).select('id'));if(rows.length!==1)throw Error('Record unavailable or already updated.');}
  function table(parent,headers,rows){if(!rows.length){parent.append(node('p','No authorized records.','muted'));return;}let wrap=node('div',undefined,'table-wrap'), t=node('table'),th=node('thead'),tr=node('tr');for(let label of headers){let e=node('th',label);e.scope='col';tr.append(e);}th.append(tr);t.append(th);let tb=node('tbody');for(let values of rows){let r=node('tr');for(let value of values){let cell=node('td');if(value instanceof Node)cell.append(value);else cell.textContent=value??'—';r.append(cell);}tb.append(r);}t.append(tb);wrap.append(t);parent.append(wrap);}
  let fi=0;
  function form(parent,title,fields,submit,fn){let f=node('form');f.append(node('h3',title));let inputs={};for(let [key,label,type,choices] of fields){let e=node(type==='select'?'select':'input');if(type!=='select')e.type=type;if(type==='file')e.accept='application/pdf,.pdf';if(type==='number'){e.min='0.01';e.max='1000000';e.step='0.01';}if(type==='text')e.maxLength=150;e.required=true;e.id='workflow-field-'+(++fi);let l=node('label',label);l.htmlFor=e.id;if(type==='select'){let blank=node('option','Choose…');blank.value='';e.append(blank);for(let [val,name] of choices){let o=node('option',name);o.value=val;e.append(o);}}inputs[key]=e;f.append(l,e);}let b=node('button',submit,'primary');b.type='submit';f.append(b);f.onsubmit=async event=>{event.preventDefault();b.disabled=true;try{let vals=Object.fromEntries(Object.entries(inputs).map(([k,e])=>[k,e.type==='file'?e.files[0]:e.value]));await fn(vals);if(token===generation)await load();}catch(e){if(token===generation)status.textContent='Action did not complete: '+e.message;}finally{b.disabled=false;}};parent.append(f);}
  try{
   const [p,d]=await Promise.all([query('patients','id,mrn,full_name'),query('staff_profiles','user_id,display_name,role').eq('role','doctor')]);
   patients=check(p);doctors=check(d);if(token!==generation)return;
   const pname=id=>patients.find(x=>x.id===id)?.full_name??'Patient unavailable';
   const dname=id=>doctors.find(x=>x.user_id===id)?.display_name??'Doctor profile not set';
   const pfield=['p','Test patient','select',patients.map(x=>[x.id,x.full_name+' · '+x.mrn])];
   const patientRole=has('patient'), schedule=has('hospital_admin','receptionist'), clinical=has('doctor','nurse'), reportWriter=has('doctor','lab_technician');
   const inserts=(table,row)=>c.from(table).insert({hospital_id:h,...row}).then(check);
   const specs=[];
   if(schedule||clinical||patientRole)specs.push(['appointments',query('appointments').order('scheduled_at')]);
   if(clinical||patientRole)specs.push(['followups',query('followups').order('due_at')]);
   if(clinical||has('pharmacist')||patientRole)specs.push(['prescriptions',query('prescriptions').order('starts_on')]);
   if(clinical||reportWriter||patientRole)specs.push(['reports',query('reports').order('created_at',{ascending:false})]);
   if(has('accountant')||patientRole){specs.push(['invoices',query('invoices')],['invoice_items',query('invoice_items')],['payments',query('payments')]);}
   const results=await Promise.all(specs.map(async ([k,q])=>[k,check(await q)]));if(token!==generation)return;
   const data=Object.fromEntries(results);
   if(patientRole){const s=panel('Reminders','In-app schedule only, generated from your visible records. Not SMS, push, or email.');const reminders=[...(data.appointments||[]).filter(x=>x.status==='scheduled').map(x=>[date(x.scheduled_at),'Appointment · '+dname(x.doctor_id)]),...(data.followups||[]).filter(x=>!x.completed).map(x=>[date(x.due_at),'Follow-up']),...(data.prescriptions||[]).filter(x=>x.released).map(x=>[x.starts_on,'Medication plan · '+x.medicine])];table(s,['Scheduled date','Reminder'],reminders);}
   if(data.appointments){let s=panel('Appointments','Schedule a test visit after the hospital administrator has assigned the patient to an active doctor.');
    if(schedule)form(s,'Schedule visit',[pfield,['doctor','Assigned doctor','select',doctors.map(x=>[x.user_id,x.display_name])],['at','Visit date and time (local)','datetime-local'],['reason','Fictional visit reason','text']],'Schedule test visit',v=>inserts('appointments',{patient_id:v.p,doctor_id:v.doctor,scheduled_at:new Date(v.at).toISOString(),reason:v.reason}));
    table(s,['Patient','Doctor','Date and time','Status','Action'],data.appointments.map(x=>[pname(x.patient_id),dname(x.doctor_id),date(x.scheduled_at),x.status,x.status==='scheduled'&&(schedule||(has('doctor')&&x.doctor_id===userId))?(()=>{let div=node('div');div.append(action('Complete',()=>update('appointments',x.id,'status','completed')),action('Cancel',()=>update('appointments',x.id,'status','cancelled')));return div;})():'—']));}
   if(data.followups){let s=panel('Follow-ups');if(clinical)form(s,'New follow-up',[pfield,['at','Due date and time','datetime-local'],['instructions','Fictional instructions','text']],'Save follow-up',v=>inserts('followups',{patient_id:v.p,due_at:new Date(v.at).toISOString(),instructions:v.instructions}));
   table(s,['Patient','Due','Instructions','Status','Action'],data.followups.map(x=>[pname(x.patient_id),date(x.due_at),x.instructions,x.completed?'Completed':'Open',clinical&&!x.completed?action('Complete',()=>update('followups',x.id,'completed',true)):'—']));}
   if(data.prescriptions){let s=panel('Medication plans','Clinician-entered fictional medication plans only. No clinical recommendations.');if(has('doctor'))form(s,'New medication plan',[pfield,['medicine','Fictional medicine label','text'],['instructions','Fictional instructions','text'],['start','Start date','date'],['end','End date','date']],'Save draft',v=>{if(v.end<v.start)throw Error('End date must follow start date.');return inserts('prescriptions',{patient_id:v.p,prescriber_id:userId,medicine:v.medicine,instructions:v.instructions,starts_on:v.start,ends_on:v.end});});
   table(s,['Patient','Medicine','Instructions','Dates','Status','Action'],data.prescriptions.map(x=>[pname(x.patient_id),x.medicine,x.instructions,x.starts_on+' – '+x.ends_on,x.released?'Released':'Draft',has('doctor')&&!x.released&&x.prescriber_id===userId?action('Release',()=>update('prescriptions',x.id,'released',true)):'—']));}
   if(data.reports){let s=panel('Private reports','Use a fictional PDF only. Files are stored privately; release makes the report accessible to its linked patient.');
    if(reportWriter)form(s,'Upload report',[pfield,['title','Fictional report title','text'],['file','Demo PDF','file']],'Upload draft PDF',async v=>{if(!v.file||v.file.type!=='application/pdf'||v.file.size>5*1024*1024)throw Error('Select a PDF of at most 5 MB.');let id=crypto.randomUUID(),path=h+'/'+v.p+'/'+id+'.pdf';await inserts('reports',{id,patient_id:v.p,title:v.title,object_path:path,uploaded_by:userId});check(await c.storage.from('kpm-medical-reports').upload(path,v.file,{contentType:'application/pdf',upsert:false}));});
    table(s,['Patient','Report','Status','Actions'],data.reports.map(x=>[pname(x.patient_id),x.title,x.released?'Released':'Draft',(()=>{let div=node('div');div.append(action('Download',async()=>{let blob=check(await c.storage.from('kpm-medical-reports').download(x.object_path));if(token!==generation)return;let url=URL.createObjectURL(blob),a=node('a');a.href=url;a.download='demo-report.pdf';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000); }));if(reportWriter&&!x.released&&x.uploaded_by===userId)div.append(action('Release',()=>update('reports',x.id,'released',true)));return div;})()]));}
   if(data.invoices){let s=panel('Billing & demo payments','Amounts in INR. Recording a method does not transfer money or validate a payment.');const total=id=>data.invoice_items.filter(x=>x.invoice_id===id).reduce((a,x)=>a+x.quantity*Number(x.unit_amount_minor),0);const paid=id=>data.payments.filter(x=>x.invoice_id===id&&x.status==='confirmed').reduce((a,x)=>a+Number(x.amount_minor),0);
    if(has('accountant')){form(s,'Issue demo invoice',[pfield,['description','Fictional service','text'],['amount','Amount (INR)','number']],'Issue demo invoice',v=>c.rpc('create_demo_invoice',{h,p:v.p,description:v.description,amount:Math.round(Number(v.amount)*100)}).then(check));form(s,'Record simulated payment',[['invoice','Unpaid demo invoice','select',data.invoices.filter(x=>x.status==='issued'&&x.invoice_no.startsWith('DEMO-')&&total(x.id)>paid(x.id)).map(x=>[x.id,pname(x.patient_id)+' · '+money(total(x.id)-paid(x.id))])],['amount','Amount (INR)','number'],['method','Simulated method','select',['cash','upi','card','bank','insurance'].map(m=>[m,m.toUpperCase()])]],'Record test payment',v=>c.rpc('record_demo_payment',{h,i:v.invoice,amount:Math.round(Number(v.amount)*100),payment_method:v.method}).then(check));}
    table(s,['Invoice','Patient','Total','Paid','Balance','Status'],data.invoices.map(x=>[x.invoice_no,pname(x.patient_id),money(total(x.id)),money(paid(x.id)),money(total(x.id)-paid(x.id)),x.status]));
    table(s,['Service','Quantity','Unit price'],data.invoice_items.map(x=>[x.description,x.quantity,money(x.unit_amount_minor)]));
    table(s,['Payment method','Amount','Status'],data.payments.map(x=>[x.method,money(x.amount_minor),x.status]));}
   status.textContent='Authorized records loaded. Up to 1,000 per table.';
  }catch(e){if(token===generation)status.textContent='Unable to load workflows: '+e.message;}
 }
 return {configure,reset,load};
}
