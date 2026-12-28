// Tenant theme: bounded presets or a validated six-digit custom HEX. No CSS,
// arbitrary strings, local storage or global state from another hospital.
export const hospitalThemePresets=Object.freeze({
 teal:{label:'Classic teal',color:'#086b63'},blue:{label:'Medical blue',color:'#255b86'},
 forest:{label:'Forest green',color:'#267049'},plum:{label:'Plum',color:'#765083'},
 slate:{label:'Slate',color:'#526376'},amber:{label:'Warm copper',color:'#995b2c'}
});
export const validThemeHex=v=>typeof v==='string'&&/^#[0-9a-fA-F]{6}$/.test(v.trim());
const hex=v=>v.trim().toLowerCase(),rgb=v=>[1,3,5].map(i=>parseInt(v.slice(i,i+2),16));
const toHex=arr=>'#'+arr.map(x=>Math.max(0,Math.min(255,Math.round(x))).toString(16).padStart(2,'0')).join('');
const mix=(a,b,t)=>toHex(rgb(a).map((v,i)=>v*(1-t)+rgb(b)[i]*t));
const lum=v=>rgb(v).map(x=>{const s=x/255;return s<=.04045?s/12.92:((s+.055)/1.055)**2.4;}).reduce((sum,x,i)=>sum+x*[.2126,.7152,.0722][i],0);
export function themeContrast(a,b){const x=lum(a),y=lum(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
function darkFor(bg,desired,ratio=4.8){let x=desired;for(let i=0;i<30&&themeContrast(x,bg)<ratio;i++)x=mix(x,'#000000',.12);return x;}
export function resolveHospitalTheme(value='teal'){
 const raw=typeof value==='string'?{key:validThemeHex(value)?'custom':value,customColor:validThemeHex(value)?value:null}:value||{};
 const key=Object.hasOwn(hospitalThemePresets,raw.key)?raw.key:raw.key==='custom'&&validThemeHex(raw.customColor||raw.custom_color)?'custom':'teal';
 const base=key==='custom'?hex(raw.customColor||raw.custom_color):hospitalThemePresets[key].color;
 const pale=mix(base,'#ffffff',.90),bg=mix(base,'#ffffff',.965);
 const accent=darkFor(pale,base,5.0),navy=mix(accent,'#111827',.70),ink=mix(accent,'#111827',.80),muted=darkFor(bg,mix(accent,'#465362',.62),4.8);
 const sidebar=mix(accent,'#0b1420',.72),sidebarActive=darkFor('#ffffff',mix(accent,'#0b1420',.28),4.8),sidebarMuted=mix(base,'#ffffff',.85);
 return Object.freeze({key,base,accent,navy,ink,muted,pale,bg,line:mix(base,'#d5d9dc',.84),sidebar,sidebarActive,sidebarMuted,focus:accent,adjusted:accent!==base});
}
export async function fetchHospitalTheme(client,h){
 if(!h||!client?.rpc)throw Error('Hospital theme unavailable');
 const {data,error}=await client.rpc('kpm_hospital_theme',{h,op:'get',payload:{}});if(error||!data)throw Error(error?.message||'Hospital theme unavailable');
 const p=resolveHospitalTheme({key:data.theme_key,customColor:data.custom_color});
 return {key:p.key,customColor:p.key==='custom'?p.base:null,editable:data.editable===true};
}
const propertyNames=['--teal','--dark','--muted','--line','--bg','--ink','--theme-accent','--theme-navy','--theme-muted','--theme-pale','--theme-sidebar','--theme-sidebar-active','--theme-sidebar-muted','--theme-focus'];
export function resetHospitalTheme(root=document.documentElement){for(const k of propertyNames)root.style.removeProperty(k);delete root.dataset.hospitalTheme;}
export function applyHospitalTheme(theme,root=document.documentElement){
 const t=resolveHospitalTheme(theme);const vars={'--teal':t.accent,'--dark':t.navy,'--muted':t.muted,'--line':t.line,'--bg':t.bg,'--ink':t.ink,'--theme-accent':t.accent,'--theme-navy':t.navy,'--theme-muted':t.muted,'--theme-pale':t.pale,'--theme-sidebar':t.sidebar,'--theme-sidebar-active':t.sidebarActive,'--theme-sidebar-muted':t.sidebarMuted,'--theme-focus':t.focus};
 for(const [k,v] of Object.entries(vars))root.style.setProperty(k,v);root.dataset.hospitalTheme=t.key;return t;
}
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
export async function mountHospitalTheme(parent,client,h,{isCurrent=()=>true,onSaved=()=>{},onLoaded=()=>{}}={}){
 parent.replaceChildren();if(!h)return;const heading=el('h3','Hospital color theme'),intro=el('p','Choose a professional color preset or paste your own HEX color. The portal and all newly generated PDFs use the same accessible palette. Existing uploaded and generated PDF files are not rewritten.','muted'),status=el('p','Loading hospital theme…','muted');status.setAttribute('role','status');parent.append(heading,intro,status);
 let saved;try{saved=await fetchHospitalTheme(client,h);}catch(e){if(isCurrent())status.textContent='Unable to load hospital theme. Refresh to try again.';return;}if(!isCurrent())return;
 onLoaded(saved);
 if(!saved.editable){status.textContent='Theme is managed by the authorized Hospital Admin.';return;}
 const form=el('form'),select=el('select'),sl=el('label','Theme preset'),custom=el('div'),picker=el('input'),pl=el('label','Pick custom color'),input=el('input'),il=el('label','Or paste HEX color'),preview=el('div',undefined,'hospital-theme-preview'),previewNav=el('div','Hospital portal navigation'),previewPaper=el('div'),previewTitle=el('strong','New PDF preview'),previewLine=el('div'),previewButton=el('span','Primary action'),save=el('button','Save hospital theme','primary');
 select.id='hospital-theme-preset';sl.htmlFor=select.id;for(const [key,p] of Object.entries(hospitalThemePresets)){const o=el('option',p.label);o.value=key;select.append(o);}const customOption=el('option','Custom color');customOption.value='custom';select.append(customOption);
 picker.type='color';picker.id='hospital-theme-picker';pl.htmlFor=picker.id;input.type='text';input.id='hospital-theme-hex';input.maxLength=7;input.placeholder='#086b63';input.pattern='#[0-9a-fA-F]{6}';input.autocomplete='off';il.htmlFor=input.id;custom.append(pl,picker,il,input);
 previewPaper.append(previewTitle,previewLine,previewButton);preview.append(previewNav,previewPaper);preview.setAttribute('aria-label','Portal and PDF color preview');save.type='submit';form.append(sl,select,custom,preview,save);parent.insertBefore(form,status);
 select.value=saved.key;input.value=saved.customColor||hospitalThemePresets.teal.color;picker.value=input.value;
 const current=()=>select.value==='custom'?{key:'custom',customColor:input.value.trim()}:{key:select.value,customColor:null};
 function draw(){
  custom.hidden=select.value!=='custom';input.required=!custom.hidden;input.disabled=custom.hidden;picker.disabled=custom.hidden;const valid=custom.hidden||validThemeHex(input.value);save.disabled=!valid;input.setAttribute('aria-invalid',String(!valid));if(!valid){status.textContent='Enter a six-digit HEX color, such as #255b86.';return;}
  const t=resolveHospitalTheme(current());previewNav.style.backgroundColor=t.sidebar;previewNav.style.color='#ffffff';previewPaper.style.borderColor=t.line;previewTitle.style.color=t.navy;previewLine.style.backgroundColor=t.pale;previewLine.style.borderColor=t.line;previewButton.style.backgroundColor=t.accent;previewButton.style.color='#ffffff';status.textContent=t.adjusted?'Preview uses a darker accessible version of '+t.base+' for readable text ('+t.accent+'). Save to apply.':'Preview color '+t.base+' — save to apply.';
 }
 select.onchange=draw;picker.oninput=()=>{input.value=picker.value;draw();};input.oninput=()=>{if(validThemeHex(input.value))picker.value=hex(input.value);draw();};draw();
 form.onsubmit=async e=>{e.preventDefault();if(!isCurrent()||!form.reportValidity())return;const v=current();if(v.key==='custom'&&!validThemeHex(v.customColor))return;save.disabled=true;status.textContent='Saving theme…';try{const {data,error}=await client.rpc('kpm_hospital_theme',{h,op:'save',payload:{theme_key:v.key,custom_color:v.key==='custom'?hex(v.customColor):null}});if(error||!data)throw Error(error?.message||'Theme could not be saved');if(!isCurrent())return;saved={key:data.theme_key,customColor:data.custom_color,editable:data.editable===true};onSaved(saved);status.textContent='Hospital theme saved. New documents will use these colors.';}catch(err){if(isCurrent())status.textContent='Unable to save theme: '+err.message;}finally{if(isCurrent())save.disabled=false;}};
}
