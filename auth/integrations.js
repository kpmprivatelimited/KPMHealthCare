// Synthetic integration evaluation only: no external requests or real payment/message data.
export const CHANNELS = Object.freeze([
 {id:'payment',title:'UPI payments',desc:'Choose a demo checkout route. No money moves; bank confirmation is not simulated as success.',options:[['manual_demo','Manual UPI demo'],['youpi_demo','YouPI-PG (experimental)']],link:'https://github.com/youpi-pg/YouPI-PG',resource:'YouPI-PG repository'},
 {id:'whatsapp',title:'WhatsApp',desc:'Choose a simulated message route. No phone number or patient details are collected.',options:[['manual_demo','Manual sharing demo'],['waha_demo','WAHA'],['evolution_demo','Evolution API'],['openwa_demo','OpenWA']],link:'https://github.com/devlikeapro/waha',resource:'WAHA repository'},
 {id:'sms',title:'SMS gateway',desc:'Choose a simulated reminder route. Actual SMS needs an Android device, SIM, and authorized delivery.',options:[['in_app_demo','In-app reminder demo'],['android_sms_demo','Android SMS Gateway'],['textbee_demo','TextBee']],link:'https://github.com/capcom6/android-sms-gateway',resource:'Android SMS Gateway repository'}
]);
export function createIntegrationModule(getClient){
 const el=id=>document.getElementById(id), root=el('integration-content'), nav=el('integration-nav');
 let hospitals=[],selected='',generation=0;
 const n=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
 const check=({data,error})=>{if(error)throw Error(error.message);return data;};
 const names=Object.fromEntries(CHANNELS.flatMap(c=>c.options.map(([v,label])=>[c.id+':'+v,label])));
 function configure(memberships,all){generation++;root.replaceChildren();hospitals=all.filter(h=>memberships.some(m=>m.hospital_id===h.id&&m.role==='hospital_admin'));nav.hidden=!hospitals.length;if(!hospitals.some(h=>h.id===selected))selected='';}
 function reset(){generation++;root.replaceChildren();hospitals=[];selected='';nav.hidden=true;}
 async function load(){
  const token=++generation;root.replaceChildren();
  if(!hospitals.length){root.append(n('p','No hospital administration access.'));return;}
  if(!hospitals.some(h=>h.id===selected))selected=hospitals[0].id;
  const h=selected,c=getClient(),header=n('section',undefined,'panel'),label=n('label','Hospital'),picker=n('select');
  picker.id='integration-hospital';label.htmlFor=picker.id;for(const hospital of hospitals){let option=n('option',hospital.name);option.value=hospital.id;picker.append(option);}picker.value=h;picker.onchange=()=>{selected=picker.value;load();};
  const status=n('p','Loading demo settings…');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  const refresh=n('button','Refresh','secondary');refresh.type='button';refresh.onclick=load;
  header.append(n('h2','Free integration settings'),n('p','DEVELOPMENT ONLY · No paid subscriptions, API keys, phone numbers, actual transactions or external messages.','notice'),label,picker,refresh,status);root.append(header);
  async function mutate(button,fn,message){button.disabled=true;try{await fn();if(token===generation){await load();const e=el('integration-result');if(e)e.textContent=message;}}catch(e){if(token===generation)status.textContent='Could not complete: '+e.message;}finally{button.disabled=false;}}
  try{
   const [s,e]=await Promise.all([c.from('hospital_integration_settings').select('channel,provider').eq('hospital_id',h),c.from('integration_demo_events').select('channel,provider,outcome,created_at').eq('hospital_id',h).order('created_at',{ascending:false}).limit(50)]);
   const settings=check(s),events=check(e);if(token!==generation)return;
   const byChannel=Object.fromEntries(settings.map(x=>[x.channel,x.provider]));
   const result=n('p','');result.id='integration-result';result.setAttribute('role','status');header.append(result);
   for(const channel of CHANNELS){
    const panel=n('section',undefined,'panel');panel.append(n('h2',channel.title),n('p',channel.desc,'muted'));
    const tag=n('p',byChannel[channel.id]?'Saved demo provider · external delivery disabled':'Not configured · choose a demo provider','muted');panel.append(tag);
    const field=n('select');field.id='integration-'+channel.id;const l=n('label','Demo provider');l.htmlFor=field.id;
    for(const [key,value] of channel.options){const o=n('option',value);o.value=key;field.append(o);}
    field.value=byChannel[channel.id]||channel.options[0][0];
    const save=n('button','Save demo setting','primary');save.type='button';save.onclick=()=>mutate(save,async()=>{
     if(byChannel[channel.id]){const updated=check(await c.from('hospital_integration_settings').update({provider:field.value}).eq('hospital_id',h).eq('channel',channel.id).select('provider'));if(updated.length!==1)throw Error('Setting unavailable.');}
     else check(await c.from('hospital_integration_settings').insert({hospital_id:h,channel:channel.id,provider:field.value}));
    },'Demo provider saved. Nothing connected externally.');
    const test=n('button','Record simulation','secondary');test.type='button';test.disabled=!byChannel[channel.id];test.onclick=()=>mutate(test,()=>c.from('integration_demo_events').insert({hospital_id:h,channel:channel.id,provider:byChannel[channel.id]}).then(check),'Synthetic event recorded. No payment or message was sent.');
    const a=n('a',channel.resource);a.href=channel.link;a.target='_blank';a.rel='noopener noreferrer';
    const p=n('p');p.append(a);
    panel.append(l,field,save,test,p);root.append(panel);
   }
   const log=n('section',undefined,'panel');log.append(n('h2','Simulation history'),n('p','Latest 50 tenant-specific events. These are not delivery receipts or payment confirmations.','muted'));
   if(!events.length)log.append(n('p','No simulated events yet.'));
   else {const wrap=n('div',undefined,'table-wrap'),t=n('table'),head=n('thead'),tr=n('tr');for(const title of ['Date','Channel','Provider','Outcome']){const th=n('th',title);th.scope='col';tr.append(th);}head.append(tr);t.append(head);const body=n('tbody');for(const e of events){const row=n('tr');for(const v of [new Date(e.created_at).toLocaleString('en-IN'),e.channel,names[e.channel+':'+e.provider]||e.provider,'Simulated only'])row.append(n('td',v));body.append(row);}t.append(body);wrap.append(t);log.append(wrap);}root.append(log);
   status.textContent='Demo settings loaded. External services are disabled.';
  }catch(e){if(token===generation)status.textContent='Unable to load demo settings: '+e.message;}
 }
 return {configure,reset,load};
}
