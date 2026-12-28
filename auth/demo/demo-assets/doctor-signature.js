// Private doctor signature settings. No reusable mark is stored in browser storage.
const E=(tag,text,cls)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=text;if(cls)x.className=cls;return x;};
export async function decodeSignatureMark(base64){
 if(!base64||base64.length>120000||!/^[A-Za-z0-9+/]+={0,2}$/.test(base64))return null;
 const image=new Image();image.src='data:image/png;base64,'+base64;
 await new Promise((resolve,reject)=>{if(image.complete){image.naturalWidth?resolve():reject(Error('Signature image unavailable'));return;}image.onload=resolve;image.onerror=()=>reject(Error('Signature image unavailable'));});
 if(image.naturalWidth!==600||image.naturalHeight!==200)throw Error('Invalid captured signature image');
 return image;
}
async function normalize(file){
 if(!file||file.size>2097152||!['image/png','image/jpeg'].includes(file.type))throw Error('Choose a PNG or JPEG signature image under 2 MB.');
 const bytes=new Uint8Array(await file.slice(0,8).arrayBuffer());if(file.type==='image/png'&&bytes.join(',')!=='137,80,78,71,13,10,26,10'||file.type==='image/jpeg'&&(bytes[0]!==255||bytes[1]!==216||bytes[2]!==255))throw Error('The signature file does not match its image format.');
 const url=URL.createObjectURL(file),img=new Image();
 try{await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error('Unable to read signature image'));img.src=url;});if(!img.naturalWidth||!img.naturalHeight||img.naturalWidth>4096||img.naturalHeight>4096)throw Error('Use an image no larger than 4096 pixels.');
 const canvas=E('canvas');canvas.width=600;canvas.height=200;const ctx=canvas.getContext('2d');if(!ctx)throw Error('Image processing is not available');const scale=Math.min(580/img.naturalWidth,180/img.naturalHeight,1),w=img.naturalWidth*scale,h=img.naturalHeight*scale;ctx.drawImage(img,(600-w)/2,(200-h)/2,w,h);
 const base64=canvas.toDataURL('image/png').split(',')[1];canvas.width=canvas.height=1;if(!base64||base64.length>120000)throw Error('Signature image is too detailed. Choose a simple image of your own handwritten mark.');return base64;}finally{URL.revokeObjectURL(url);}
}
export async function renderDoctorSignatureSettings(parent,items,client,isCurrent,confirm){
 parent.querySelector('#doctor-signature-panel')?.remove();
 const doctors=[...new Map(items.filter(x=>x.role==='doctor'&&x.hospital_active&&x.membership_active&&x.approved&&!x.plan_unavailable).map(x=>[x.id,x])).values()];
 if(!doctors.length||!isCurrent())return;
 const panel=E('section',undefined,'panel');panel.id='doctor-signature-panel';panel.append(E('h2','My clinical e-signature'),E('p','Optional visual signature mark for your own clinical documents. It is captured only when you explicitly confirm signing or release. Your verified clinician name remains the official identity; this is not a cryptographic digital signature.','muted'));
 const hLabel=E('label','Doctor workspace'),select=E('select');select.id='doctor-signature-hospital';hLabel.htmlFor=select.id;for(const x of doctors){const o=E('option',x.name);o.value=x.id;select.append(o);}
 const status=E('p','Loading your signature…','muted');status.setAttribute('role','status');const preview=E('img');preview.alt='Your private signature preview';preview.hidden=true;preview.style.maxWidth='100%';preview.style.width='300px';preview.style.background='#fff';preview.style.border='1px solid var(--line,#cfdad8)';const input=E('input');input.type='file';input.accept='image/png,image/jpeg';input.id='doctor-signature-file';const fileLabel=E('label','Choose your own signature image (PNG or JPEG)');fileLabel.htmlFor=input.id;
 const check=E('input');check.type='checkbox';const consent=E('label');consent.append(check,document.createTextNode(' I confirm this is my own signature mark and authorize it only for my future explicitly signed clinical documents.'));
 const save=E('button','Save my signature','primary'),disable=E('button','Disable signature mark','secondary');save.type=disable.type='button';save.disabled=disable.disabled=true;panel.append(hLabel,select,status,preview,fileLabel,input,consent,save,disable);parent.append(panel);
 let seq=0,base64='',has=false,busy=false;const current=(token,h)=>isCurrent()&&panel.isConnected&&token===seq&&select.value===h;
 const refreshButtons=()=>{save.disabled=busy||!base64||!check.checked;disable.disabled=busy||!has;};
 const clear=()=>{base64='';input.value='';check.checked=false;preview.removeAttribute('src');preview.hidden=true;};
 async function load(){const token=++seq,h=select.value;clear();has=false;busy=true;refreshButtons();try{const {data,error}=await client.rpc('kpm_doctor_signature',{h,op:'get',payload:{}});if(!current(token,h))return;if(error)throw Error('Signature settings are unavailable for this doctor workspace.');has=!!data?.has_signature;if(has&&data.png_base64){const img=await decodeSignatureMark(data.png_base64);if(!current(token,h))return;if(img){preview.src=img.src;preview.hidden=false;}}status.textContent=has?'Own signature mark saved. The update affects future explicitly signed records only.':'No visual signature is configured.';}catch(e){if(current(token,h))status.textContent=e.message;}finally{if(current(token,h)){busy=false;refreshButtons();}}}
 input.onchange=async()=>{const token=++seq,h=select.value;const file=input.files?.[0];base64='';check.checked=false;busy=true;preview.hidden=true;preview.removeAttribute('src');refreshButtons();try{const normalized=await normalize(file);if(!current(token,h))return;base64=normalized;preview.src='data:image/png;base64,'+base64;preview.hidden=false;status.textContent='Preview only. Confirm your own mark before saving.';}catch(e){if(current(token,h))status.textContent=e.message;}finally{if(current(token,h)){busy=false;refreshButtons();}}};
 async function write(op){const token=seq,h=select.value,mark=base64;if(!current(token,h)||busy||(op==='save'&&(!check.checked||!mark)))return;if(!await confirm(op==='save'?'Confirm this is your own signature mark for future explicitly signed clinical records. Existing documents will not change.':'Disable your own mark for future clinical documents? Existing signed snapshots remain unchanged.'))return;if(!current(token,h))return;busy=true;refreshButtons();try{const {error}=await client.rpc('kpm_doctor_signature',{h,op,payload:{consent:true,...(op==='save'?{png_base64:mark}:{})}});if(error)throw Error(error.message||'Signature update rejected');if(current(token,h))await load();}catch(e){if(current(token,h)){status.textContent=e.message;busy=false;refreshButtons();}}}
 select.onchange=()=>void load();check.onchange=refreshButtons;save.onclick=()=>void write('save');disable.onclick=()=>void write('disable');await load();
}
