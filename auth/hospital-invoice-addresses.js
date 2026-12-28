// Tenant-scoped invoice address settings; no patient data and no external services.
const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
const button=(text,action,primary=false)=>{const b=el('button',text,primary?'primary':'secondary');b.type='button';b.onclick=action;return b;};
async function rpc(client,h,op,payload={}){const {data,error}=await client.rpc('kpm_invoice_addresses',{h,op,payload});if(error)throw Error(error.message||'Invoice addresses unavailable');return data;}
const labelFor=x=>x.name+' — '+(x.address||'Address not configured');
const defaultMain={id:null,name:'Main branch',address:null,is_main:true,revision:null};
export async function invoiceBranchChoices(client,h){
 const data=await rpc(client,h,'options');if(!Array.isArray(data?.addresses))throw Error('Invoice addresses unavailable');
 const rows=[...data.addresses],main=rows.find(x=>x.is_main)||defaultMain,ordered=[main,...rows.filter(x=>!x.is_main)];
 const options=ordered.map(x=>[x.id||'main-default',labelFor(x)]);
 return {options,defaultValue:options[0][0],branch(value){const found=ordered.find(x=>(x.id||'main-default')===value);if(!found)throw Error('Select an invoice branch');return {branch:found.id,branch_revision:found.revision};}};
}
function addressField(parent,text,value='',multiline=false){const l=el('label',text),input=el(multiline?'textarea':'input');if(!multiline)input.type='text';input.required=true;input.maxLength=multiline?500:120;input.value=value||'';if(multiline)input.rows=3;l.append(input);parent.append(l);return input;}
export async function mountInvoiceAddresses(parent,client,h,{isCurrent,confirm}){
 parent.querySelector('#invoice-address-settings')?.remove();const card=el('section',undefined,'panel');card.id='invoice-address-settings';const status=el('p','Loading hospital invoice addresses…','notice');status.setAttribute('role','status');card.append(el('h3','Hospital invoice addresses'),el('p','The main address is used by default on new hospital invoices. Add named branches so authorized billing staff can choose the correct address before issuing an invoice. Existing invoice addresses are not changed.','muted'),status);parent.append(card);
 const valid=()=>isCurrent()&&card.isConnected;let changing=false;
 async function refresh(message){
  try{const result=await rpc(client,h,'list');if(!valid())return;if(!Array.isArray(result?.addresses))throw Error('Invoice addresses unavailable');const old=card.querySelector('.invoice-address-body');old?.remove();const body=el('div',undefined,'invoice-address-body');card.append(body);const main=result.addresses.find(x=>x.is_main),mainForm=el('form');mainForm.append(el('h4','Main / common invoice address'));const address=addressField(mainForm,'Address',main?.address,true);const save=el('button','Save main address','primary');save.type='submit';mainForm.append(save);mainForm.onsubmit=async e=>{e.preventDefault();if(changing||!valid()||!mainForm.reportValidity())return;await write('save_main',{address:address.value.trim(),expected_revision:main?.revision||0},save,'Main invoice address saved.');};body.append(mainForm);
   const branchList=el('section');branchList.append(el('h4','Branch addresses'));body.append(branchList);
   for(const branch of result.addresses.filter(x=>!x.is_main)){
    const row=el('article',undefined,'plan-request-row');row.append(el('strong',branch.name),el('p',branch.address));const controls=el('div',undefined,'account-actions'),edit=button('Edit branch',()=>openEdit(branch,row)),archive=button('Archive branch',async()=>{if(changing||!valid()||!await confirm('Archive '+branch.name+'? It will no longer be selectable for new invoices. Existing invoice copies retain their original address.',{title:'Archive invoice branch',button:'Archive',danger:true})||!valid())return;await write('archive',{id:branch.id,expected_revision:branch.revision},archive,'Branch archived.');});controls.append(edit,archive);row.append(controls);branchList.append(row);
   }
   if(!result.addresses.some(x=>!x.is_main))branchList.append(el('p','No additional branches configured.','muted'));
   const add=button('Add branch address',()=>openEdit(null,branchList),true);branchList.append(add);status.textContent=message||'Invoice addresses loaded.';
  }catch(e){if(valid())status.textContent='Unable to load invoice addresses: '+e.message;}
 }
 async function write(op,payload,control,message){if(changing||!valid())return;changing=true;control.disabled=true;status.textContent='Saving invoice address…';try{await rpc(client,h,op,payload);if(valid())await refresh(message);}catch(e){if(valid())status.textContent='Unable to save address: '+e.message;}finally{changing=false;control.disabled=false;}}
 function openEdit(branch,host){
  if(changing||!valid())return;card.querySelector('.invoice-address-edit')?.remove();const f=el('form',undefined,'invoice-address-edit');f.append(el('h4',branch?'Edit branch address':'Add branch address'));const name=addressField(f,'Branch name',branch?.name),address=addressField(f,'Branch invoice address',branch?.address,true);const save=el('button',branch?'Save branch':'Add branch','primary');save.type='submit';f.append(save,button('Cancel',()=>f.remove()));f.onsubmit=async e=>{e.preventDefault();if(!valid()||!f.reportValidity())return;await write(branch?'edit':'create',{...(branch?{id:branch.id,expected_revision:branch.revision}:{}),name:name.value.trim(),address:address.value.trim()},save,branch?'Branch saved.':'Branch added.');};host.append(f);name.focus();}
 await refresh();
}
