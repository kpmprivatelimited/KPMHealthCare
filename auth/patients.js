// Development-only patient workflow. Database RLS remains the authority for access.
export function createPatientModule(getClient){
 const el=id=>document.getElementById(id);
 let hospitals=[],records=[],generation=0,busy=false;
 const status=message=>{el('patient-status').textContent=message;};
 const selected=()=>el('patient-hospital').value;
 function render(){
   const q=el('patient-search').value.trim().toLowerCase();
   const rows=records.filter(r=>(r.mrn+' '+r.full_name).toLowerCase().includes(q));
   el('patient-rows').replaceChildren();
   for(const record of rows){
     const row=document.createElement('tr');
     for(const value of [record.mrn,record.full_name,record.date_of_birth||'—']){
       const cell=document.createElement('td');cell.textContent=value;row.append(cell);
     }
     el('patient-rows').append(row);
   }
   el('patient-empty').hidden=rows.length>0;
 }
 function reset(){
   generation++;hospitals=[];records=[];busy=false;
   el('patients-nav').hidden=true;el('patients-panel').hidden=true;
   el('patient-hospital').replaceChildren();el('patient-hospital').disabled=false;el('patient-form').reset();el('patient-search').value='';
   el('patient-save').disabled=true;el('patient-refresh').disabled=true;status('');render();
 }
 function configure(memberships,directory){
   const prior=selected();
   const allowed=new Set(memberships.filter(m=>['hospital_admin','receptionist'].includes(m.role)).map(m=>m.hospital_id));
   generation++;records=[];busy=false;
   hospitals=directory.filter(h=>h.active&&allowed.has(h.id));
   el('patients-nav').hidden=!hospitals.length;
   el('patient-hospital').replaceChildren();
   for(const hospital of hospitals){
     const option=document.createElement('option');option.value=hospital.id;option.textContent=hospital.name;el('patient-hospital').append(option);
   }
   if(hospitals.some(h=>h.id===prior))el('patient-hospital').value=prior;
   el('patient-save').disabled=!hospitals.length;el('patient-refresh').disabled=!hospitals.length;
   el('patient-dob').max=new Date().toISOString().slice(0,10);status('');render();
   if(!hospitals.length)el('patients-panel').hidden=true;
 }
 async function load(){
   if(busy)return;
   const hospital=selected(),ticket=++generation;records=[];render();
   if(!hospitals.some(h=>h.id===hospital))return;
   status('Loading patient directory…');
   try{
     const {data,error}=await getClient().from('patients').select('id,mrn,full_name,date_of_birth').eq('hospital_id',hospital).order('mrn').limit(1000);
     if(ticket!==generation)return;
     if(error)throw Error('directory');
     records=data;render();status('Patient directory updated ('+records.length+' shown).');
   }catch{if(ticket===generation)status('Unable to load patient records. Check your active hospital access.');}
 }
 el('patient-hospital').addEventListener('change',load);
 el('patient-refresh').addEventListener('click',load);
 el('patient-example').addEventListener('click',()=>{
   if(busy)return;
   el('patient-name').value='Demo Patient One';el('patient-dob').value='1995-06-15';
   status('Example filled. Click Register test patient to save.');el('patient-save').focus();
 });
 el('patient-name').addEventListener('invalid',()=>status('Enter a fictional name or click Fill demo details.'));
 el('patient-dob').addEventListener('invalid',()=>status('Choose a valid fictional date of birth or leave it blank.'));
 el('patient-search').addEventListener('input',render);
 el('patient-form').addEventListener('submit',async event=>{
   event.preventDefault();if(busy)return;
   const hospital=hospitals.find(h=>h.id===selected()),name=el('patient-name').value.trim(),dob=el('patient-dob').value;
   if(!hospital)return;
   if(!/^demo\s+\S/i.test(name)){status('Use a fictional name beginning with Demo, for example Demo Patient One.');return;}
   if(dob&&dob>new Date().toISOString().slice(0,10)){status('Date of birth cannot be in the future.');return;}
   busy=true;el('patient-save').disabled=true;el('patient-hospital').disabled=true;el('patient-refresh').disabled=true;
   const ticket=++generation;
   status('Saving test patient…');el('patient-example').disabled=true;
   try{
     const mrn=hospital.code+'-'+crypto.randomUUID().toUpperCase();
     const {error}=await getClient().from('patients').insert({hospital_id:hospital.id,mrn,full_name:name,date_of_birth:dob||null});
     if(ticket!==generation)return;
     if(error)throw Error('insert');
     el('patient-name').value='';el('patient-dob').value='';
     busy=false;await load();if(hospitals.some(h=>h.id===hospital.id)&&selected()===hospital.id)status('Registered test patient: '+mrn);
   }catch{if(ticket===generation)status('Registration could not be confirmed. Refresh the directory before retrying.');}
   finally{busy=false;el('patient-save').disabled=!hospitals.length;el('patient-hospital').disabled=false;el('patient-refresh').disabled=!hospitals.length;el('patient-example').disabled=false;}
 });
 reset();return {configure,reset,load};
}
