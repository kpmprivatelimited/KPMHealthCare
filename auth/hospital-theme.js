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
 const key=Object.hasOwn(hospitalThemePresets,raw.key)?raw.key:raw.key==='custom'&&validThemeHex(raw.customColor||raw.custom_color||raw.base)?'custom':'teal';
 const base=key==='custom'?hex(raw.customColor||raw.custom_color||raw.base):hospitalThemePresets[key].color;
 const secondaryColor=key==='custom'&&validThemeHex(raw.secondaryColor||raw.secondary_color)?hex(raw.secondaryColor||raw.secondary_color):null,secondaryBase=secondaryColor||base;
 const pale=mix(base,'#ffffff',.90),bg=mix(base,'#ffffff',.965);
 const accent=darkFor(pale,base,5.0),navy=mix(secondaryBase,'#111827',.70),ink=mix(secondaryBase,'#111827',.80),muted=darkFor(bg,mix(secondaryBase,'#465362',.62),4.8),surface=mix(base,'#ffffff',.975),controlBorder=darkFor('#ffffff',mix(base,'#b5bfc5',.40),3.1),hover=mix(accent,'#111827',.20);
 const sidebar=mix(secondaryBase,'#0b1420',.72),sidebarActive=darkFor('#ffffff',mix(secondaryBase,'#0b1420',.45),4.8),sidebarMuted=mix(secondaryBase,'#ffffff',.85);
 return Object.freeze({key,base,secondaryColor,accent,navy,ink,muted,pale,bg,surface,controlBorder,hover,line:mix(base,'#d5d9dc',.84),sidebar,sidebarActive,sidebarMuted,shadow:navy+'22',backdrop:navy+'a6',focus:accent,adjusted:accent!==base});
}
export async function fetchHospitalTheme(client,h){
 if(!h||!client?.rpc)throw Error('Hospital theme unavailable');
 const {data,error}=await client.rpc('kpm_hospital_theme',{h,op:'get',payload:{}});if(error||!data)throw Error(error?.message||'Hospital theme unavailable');
 const p=resolveHospitalTheme({key:data.theme_key,customColor:data.custom_color,secondaryColor:data.secondary_color});
 return {key:p.key,customColor:p.key==='custom'?p.base:null,secondaryColor:p.secondaryColor,editable:data.editable===true};
}
const propertyNames=['--teal','--dark','--muted','--line','--bg','--ink','--theme-accent','--theme-navy','--theme-muted','--theme-pale','--theme-sidebar','--theme-sidebar-active','--theme-sidebar-muted','--theme-focus','--theme-surface','--theme-control-border','--theme-hover','--theme-shadow','--theme-backdrop'];
export function resetHospitalTheme(root=document.documentElement){for(const k of propertyNames)root.style.removeProperty(k);delete root.dataset.hospitalTheme;delete root.dataset.hospitalThemeFallback;root.ownerDocument?.getElementById?.('hospital-theme-fallback-notice')?.remove();root.ownerDocument?.querySelector('meta[name="theme-color"]')?.setAttribute('content',root.dataset.hospitalThemePending?'#eef2f5':'#0f2a2e');}
export function applyHospitalTheme(theme,root=document.documentElement){
 const t=resolveHospitalTheme(theme);const vars={'--teal':t.accent,'--dark':t.navy,'--muted':t.muted,'--line':t.line,'--bg':t.bg,'--ink':t.ink,'--theme-accent':t.accent,'--theme-navy':t.navy,'--theme-muted':t.muted,'--theme-pale':t.pale,'--theme-sidebar':t.sidebar,'--theme-sidebar-active':t.sidebarActive,'--theme-sidebar-muted':t.sidebarMuted,'--theme-focus':t.focus,'--theme-surface':t.surface,'--theme-control-border':t.controlBorder,'--theme-hover':t.hover,'--theme-shadow':t.shadow,'--theme-backdrop':t.backdrop};
 for(const [k,v] of Object.entries(vars))root.style.setProperty(k,v);root.dataset.hospitalTheme=t.key;delete root.dataset.hospitalThemeFallback;root.ownerDocument?.getElementById?.('hospital-theme-fallback-notice')?.remove();root.ownerDocument?.querySelector('meta[name="theme-color"]')?.setAttribute('content',t.sidebar);return t;
}

// One portal theme controller per ES module instance. The cache only exists in
// this verified login session and is cleared on logout/access reset. It never
// stores patient/staff names, persisted credentials or themes in localStorage.
// PDF renderers continue to fetch the exact authorized hospital independently.
let themeGeneration=0,activeHospital='',pendingHospital='';
const sessionThemes=new Map();
function pending(root,on){delete root.dataset.hospitalThemeError;root.ownerDocument?.getElementById?.('hospital-theme-load-error')?.remove();if(on){root.dataset.hospitalThemePending='true';root.ownerDocument?.querySelector('meta[name="theme-color"]')?.setAttribute('content','#eef2f5');}else delete root.dataset.hospitalThemePending;}

function themeFailure(root,retry,continueNeutral){
 root.dataset.hospitalThemeError='true';
 const doc=root.ownerDocument,card=doc?.querySelector?.('.kpm-loading-card');if(!card?.append||!doc.createElement)return;
 doc.getElementById('hospital-theme-load-error')?.remove();
 const box=doc.createElement('div');box.id='hospital-theme-load-error';box.className='hospital-theme-load-error';box.setAttribute('role','alert');
 const msg=doc.createElement('p');msg.textContent='The hospital theme could not be verified. Retry, or explicitly continue with neutral colors.';
 const button=doc.createElement('button'),fallback=doc.createElement('button');button.type=fallback.type='button';button.textContent='Retry hospital theme';fallback.textContent='Continue with neutral colors';button.onclick=retry;fallback.onclick=continueNeutral;box.append(msg,button,fallback);card.append(box);
}
function neutralFallbackNotice(root,retry){
 root.dataset.hospitalThemeFallback='true';
 const doc=root.ownerDocument;if(!doc?.createElement||!doc.body?.append)return;
 doc.getElementById('hospital-theme-fallback-notice')?.remove();
 const box=doc.createElement('div');box.id='hospital-theme-fallback-notice';box.setAttribute('role','status');const msg=doc.createElement('span');msg.textContent='Hospital colors unavailable. Using neutral colors temporarily.';const b=doc.createElement('button');b.type='button';b.textContent='Retry theme';b.onclick=retry;box.append(msg,b);doc.body.append(box);
}

function normalizeTheme(value){const t=resolveHospitalTheme(value);return {key:t.key,customColor:t.key==='custom'?t.base:null,secondaryColor:t.secondaryColor,editable:value?.editable===true};}
export function currentThemeHospital(){return activeHospital;}
export function neutralHospitalTheme(root=document.documentElement){
 themeGeneration++;activeHospital='';pendingHospital='';pending(root,false);resetHospitalTheme(root);
}
export function clearHospitalThemeSession(root=document.documentElement){sessionThemes.clear();neutralHospitalTheme(root);}
export function rememberHospitalTheme(h,theme,root=document.documentElement){
 if(!h)return;const value=normalizeTheme(theme);sessionThemes.set(h,value);
 // A settings response for a previous hospital must not style the current one.
 if(activeHospital===h||pendingHospital===h){themeGeneration++;activeHospital=h;pendingHospital='';applyHospitalTheme(value,root);pending(root,false);}
 return value;
}
export async function selectHospitalTheme(client,h,{isCurrent=()=>true,root=document.documentElement,force=false}={}){
 if(!isCurrent())return null;if(!h){neutralHospitalTheme(root);return null;}
 const cached=sessionThemes.get(h),same=activeHospital===h&&!!root.dataset.hospitalTheme;
 if(cached&&!force){
  if(same&&pendingHospital){themeGeneration++;pendingHospital='';pending(root,false);}
  if(!same){themeGeneration++;pending(root,true);resetHospitalTheme(root);activeHospital=h;pendingHospital='';applyHospitalTheme(cached,root);pending(root,false);}
  return cached;
 }
 const token=++themeGeneration;pendingHospital=h;
 // Hide the authenticated shell before removing any previous tenant's colors.
 // Same-hospital refresh retains its current palette until a new valid value.
 if(!same){pending(root,true);resetHospitalTheme(root);activeHospital='';}
 try{
  let timer;const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Hospital theme request timed out')),5000);});let fetched;try{fetched=await Promise.race([fetchHospitalTheme(client,h),timeout]);}finally{clearTimeout(timer);}const value=normalizeTheme(fetched);
  if(token!==themeGeneration||!isCurrent())return null;
  sessionThemes.set(h,value);activeHospital=h;pendingHospital='';applyHospitalTheme(value,root);pending(root,false);return value;
 }catch{
  if(token===themeGeneration&&isCurrent()){
   if(same){pendingHospital='';pending(root,false);}
   else{activeHospital='';resetHospitalTheme(root);const retry=()=>{if(token===themeGeneration&&isCurrent())void selectHospitalTheme(client,h,{isCurrent,root,force:true});};const fallback=()=>{if(token!==themeGeneration||!isCurrent())return;themeGeneration++;activeHospital=h;pendingHospital='';applyHospitalTheme('slate',root);root.dataset.hospitalTheme='neutral';pending(root,false);neutralFallbackNotice(root,()=>{if(activeHospital===h&&isCurrent())void selectHospitalTheme(client,h,{isCurrent,root,force:true});});};themeFailure(root,retry,fallback);}
  }
  return null;
 }finally{
  if(token===themeGeneration&&!isCurrent()){activeHospital='';pendingHospital='';resetHospitalTheme(root);pending(root,false);}
 }
}

const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
export async function mountHospitalTheme(parent,client,h,{isCurrent=()=>true,onSaved=()=>{},onLoaded=()=>{}}={}){
 parent.replaceChildren();if(!h)return;const heading=el('h3','Hospital color theme'),intro=el('p','Choose a professional color preset or paste your own HEX color. The portal and general PDF layouts use the selected accessible palette. The approved physiotherapy report template keeps its blue-green layout. Existing uploaded and generated PDF files are not rewritten.','muted'),status=el('p','Loading hospital theme…','muted');status.setAttribute('role','status');parent.append(heading,intro,status);
 let saved;try{saved=await fetchHospitalTheme(client,h);}catch(e){if(isCurrent())status.textContent='Unable to load hospital theme. Refresh to try again.';return;}if(!isCurrent())return;
 onLoaded(saved);
 if(!saved.editable){status.textContent='Theme is managed by the authorized Hospital Admin.';return;}
 const form=el('form'),select=el('select'),sl=el('label','Theme preset'),custom=el('div'),picker=el('input'),pl=el('label','Pick primary color'),input=el('input'),il=el('label','Or paste primary HEX color'),secondaryPicker=el('input'),spl=el('label','Pick optional secondary color'),secondaryInput=el('input'),sil=el('label','Or paste secondary HEX (optional)'),preview=el('div',undefined,'hospital-theme-preview'),previewNav=el('div','Hospital portal navigation'),previewPaper=el('div'),previewTitle=el('strong','New PDF preview'),previewLine=el('div'),previewButton=el('span','Primary action'),save=el('button','Save hospital theme','primary');
 select.id='hospital-theme-preset';sl.htmlFor=select.id;for(const [key,p] of Object.entries(hospitalThemePresets)){const o=el('option',p.label);o.value=key;select.append(o);}const customOption=el('option','Custom color');customOption.value='custom';select.append(customOption);
 picker.type='color';picker.id='hospital-theme-picker';pl.htmlFor=picker.id;input.type='text';input.id='hospital-theme-hex';input.maxLength=7;input.placeholder='#086b63';input.pattern='#[0-9a-fA-F]{6}';input.autocomplete='off';il.htmlFor=input.id;secondaryPicker.type='color';secondaryPicker.id='hospital-theme-secondary-picker';spl.htmlFor=secondaryPicker.id;secondaryInput.type='text';secondaryInput.id='hospital-theme-secondary-hex';secondaryInput.maxLength=7;secondaryInput.placeholder='Auto-derived if blank';secondaryInput.pattern='#[0-9a-fA-F]{6}';secondaryInput.autocomplete='off';sil.htmlFor=secondaryInput.id;custom.append(pl,picker,il,input,spl,secondaryPicker,sil,secondaryInput);
 previewPaper.append(previewTitle,previewLine,previewButton);preview.append(previewNav,previewPaper);preview.setAttribute('aria-label','Portal and PDF color preview');save.type='submit';form.append(sl,select,custom,preview,save);parent.insertBefore(form,status);
 select.value=saved.key;input.value=saved.customColor||hospitalThemePresets.teal.color;picker.value=input.value;secondaryInput.value=saved.secondaryColor||'';secondaryPicker.value=saved.secondaryColor||'#20364d';
 const current=()=>select.value==='custom'?{key:'custom',customColor:input.value.trim(),secondaryColor:secondaryInput.value.trim()||null}:{key:select.value,customColor:null,secondaryColor:null};
 function draw(){
  custom.hidden=select.value!=='custom';input.required=!custom.hidden;input.disabled=custom.hidden;picker.disabled=custom.hidden;secondaryInput.disabled=custom.hidden;secondaryPicker.disabled=custom.hidden;const valid=custom.hidden||(validThemeHex(input.value)&&(!secondaryInput.value.trim()||validThemeHex(secondaryInput.value)));save.disabled=!valid;input.setAttribute('aria-invalid',String(!custom.hidden&&!validThemeHex(input.value)));secondaryInput.setAttribute('aria-invalid',String(!custom.hidden&&!!secondaryInput.value.trim()&&!validThemeHex(secondaryInput.value)));if(!valid){status.textContent='Enter a six-digit HEX color, such as #255b86.';return;}
  const t=resolveHospitalTheme(current());previewNav.style.backgroundColor=t.sidebar;previewNav.style.color='#ffffff';previewPaper.style.borderColor=t.line;previewTitle.style.color=t.navy;previewLine.style.backgroundColor=t.pale;previewLine.style.borderColor=t.line;previewButton.style.backgroundColor=t.accent;previewButton.style.color='#ffffff';status.textContent=t.adjusted?'Preview uses a darker accessible version of '+t.base+' for readable text ('+t.accent+'). Save to apply.':'Preview color '+t.base+' — save to apply.';
 }
 select.onchange=draw;picker.oninput=()=>{input.value=picker.value;draw();};input.oninput=()=>{if(validThemeHex(input.value))picker.value=hex(input.value);draw();};secondaryPicker.oninput=()=>{secondaryInput.value=secondaryPicker.value;draw();};secondaryInput.oninput=()=>{if(validThemeHex(secondaryInput.value))secondaryPicker.value=hex(secondaryInput.value);draw();};draw();
 form.onsubmit=async e=>{e.preventDefault();if(!isCurrent()||!form.reportValidity())return;const v=current();if(v.key==='custom'&&(!validThemeHex(v.customColor)||(v.secondaryColor&&!validThemeHex(v.secondaryColor))))return;save.disabled=true;status.textContent='Saving theme…';try{const {data,error}=await client.rpc('kpm_hospital_theme',{h,op:'save',payload:{theme_key:v.key,custom_color:v.key==='custom'?hex(v.customColor):null,secondary_color:v.key==='custom'&&v.secondaryColor?hex(v.secondaryColor):null}});if(error||!data)throw Error(error?.message||'Theme could not be saved');if(!isCurrent())return;saved={key:data.theme_key,customColor:data.custom_color,secondaryColor:data.secondary_color,editable:data.editable===true};onSaved(saved);status.textContent='Hospital theme saved. New documents will use these colors.';}catch(err){if(isCurrent())status.textContent='Unable to save theme: '+err.message;}finally{if(isCurrent())save.disabled=false;}};
}
