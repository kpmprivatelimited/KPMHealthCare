// Only the existing hospital-onboarding response may populate this view.
// Privileged operations stay in the project dashboard, with its own authorization.
const dashboard='https://supabase.com/dashboard/project/whkiqnytlecomiucyyeg/auth/';
const redirect='https://kpm-health-care-portal.pages.dev/auth/production-setup.html';
const tasks={
  logs:['Authentication logs','Choose Logs to review sign-in activity for this user.'],
  mfa:['Remove MFA factors','Verify identity independently first. Removing all factors removes the extra sign-in check. Arrange immediate re-enrollment on the replacement device.'],
  ban:['Ban user','Check the impact on all hospital roles. Choose Ban user and set the duration in Supabase.'],
  delete:['Delete user','Deletion is permanent. Review linked memberships and clinical records first. These links may prevent deletion. To suspend access, use Ban user.']
};
const pending=new Set();

export function closeAccountControls(){
  const dialog=document.getElementById('admin-account');
  if(dialog){dialog.close();dialog.remove();}
}

export function openAccountControls({member,hospital,current,review,auth}){
  if(!current())return;
  closeAccountControls();
  const d=document.createElement('dialog');
  d.id='admin-account';
  d.setAttribute('aria-labelledby','ac-title');
  // Static markup only. All values from the server are assigned through textContent.
  d.innerHTML=`
    <div class="ac-head">
      <div><small id="ac-hospital"></small><h2 id="ac-title"></h2></div>
      <button type="button" class="ac-close" aria-label="Close account controls" autofocus>×</button>
    </div>
    <nav aria-label="Account views">
      <button type="button" data-view="summary">Overview</button>
      <button type="button" data-view="json">Raw JSON</button>
      <button type="button" data-view="logs">Logs</button>
    </nav>
    <section id="ac-summary">
      <div class="ac-group">
        <div class="ac-row"><div><strong>Email</strong><span id="ac-email"></span></div>
          <a id="ac-provider" target="_blank" rel="noopener noreferrer">Configure email provider ↗</a></div>
        <div class="ac-row"><div><strong>Reset password</strong><span>Email a password recovery link.</span></div>
          <button class="secondary" type="button" data-send="recovery">Send password recovery</button></div>
        <div class="ac-row"><div><strong>Magic link</strong><span>Email a one-time sign-in link.</span></div>
          <button class="secondary" type="button" data-send="magic">Send magic link</button></div>
      </div>
      <p role="status" class="ac-message"></p>
      <h3>Danger zone</h3>
      <p>These actions affect the whole account. Review and confirm in Supabase.</p>
      <div class="ac-group ac-danger">
        <div class="ac-row"><div><strong>Remove MFA factors</strong><span id="ac-factor"></span></div>
          <button class="secondary" type="button" data-task="mfa">Remove MFA factors</button></div>
        <div class="ac-row"><div><strong>Ban user</strong><span>Restrict sign-in for a set duration.</span></div>
          <button class="secondary" type="button" data-task="ban">Ban user</button></div>
        <div class="ac-row"><div><strong>Delete user</strong><span>Permanently remove the sign-in account.</span></div>
          <button class="secondary" type="button" data-task="delete">Delete user</button></div>
      </div>
    </section>
    <section id="ac-json" hidden><p>Hospital administrator details only. Private authentication data is excluded.</p><pre></pre></section>
    <section id="ac-task" hidden>
      <h3 tabindex="-1"></h3><p id="ac-warning"></p>
      <p>Open Supabase Users with project access. Search for this user ID and check the email above before continuing.</p>
      <div class="ac-row"><code></code><button class="secondary" type="button" id="ac-copy">Copy user ID</button></div>
      <p id="ac-copy-status" role="status"></p>
      <a id="ac-users" target="_blank" rel="noopener noreferrer">Open Supabase Users ↗</a>
      <p class="ac-note">Return to Hospitals and select Refresh status after any change.</p>
    </section>`;
  const find=s=>d.querySelector(s);
  const {email,user_id,verified,mfa,approved,membership_active}=member;
  const live=()=>current()&&d.isConnected&&d.open;
  find('#ac-hospital').textContent=hospital+' · Hospital administrator';
  find('#ac-title').textContent=email;
  find('#ac-email').textContent=(verified?'Verified':'Verification pending')+' · Provider settings apply to all users.';
  find('#ac-factor').textContent=mfa?'Authenticator enabled':'No verified authenticator reported';
  find('#ac-provider').href=dashboard+'providers';
  find('#ac-users').href=dashboard+'users';
  find('code').textContent=user_id;
  find('pre').textContent=JSON.stringify({user_id,email,verified,mfa,approved,membership_active},null,2);
  find('.ac-close').onclick=()=>d.close();
  d.addEventListener('close',()=>d.remove(),{once:true});
  function view(name){
    const task=tasks[name];
    find('#ac-summary').hidden=name!=='summary';
    find('#ac-json').hidden=name!=='json';
    find('#ac-task').hidden=!task;
    for(const b of d.querySelectorAll('[data-view]'))b.setAttribute('aria-pressed',String(name===b.dataset.view));
    if(task){
      find('#ac-task h3').textContent=task[0];
      find('#ac-warning').textContent=task[1];
      find('#ac-copy-status').textContent='';
      find('#ac-task h3').focus();
    }
    d.scrollTop=0;
  }
  for(const b of d.querySelectorAll('[data-view],[data-task]'))b.onclick=()=>view(b.dataset.view||b.dataset.task);
  find('#ac-copy').onclick=async()=>{
    try{await navigator.clipboard.writeText(user_id);find('#ac-copy-status').textContent='User ID copied.';}
    catch{find('#ac-copy-status').textContent='Select and copy the ID above.';}
  };
  const message=find('.ac-message');
  const sends=d.querySelectorAll('[data-send]');
  const eligible=verified===true&&typeof email==='string'&&email.includes('@')&&!email.endsWith('@staff.kpm.invalid');
  function busy(value){for(const b of sends)b.disabled=value||!eligible;}
  busy(pending.has(user_id));
  if(!eligible)message.textContent='Complete email verification before sending links.';
  else if(pending.has(user_id))message.textContent='A request is in progress. Reopen account controls to check again.';
  for(const b of sends)b.onclick=async()=>{
    if(!live()||!eligible||pending.has(user_id))return;
    const recovery=b.dataset.send==='recovery';
    if(!window.confirm('Send a '+(recovery?'password recovery':'one-time sign-in')+' link to '+email+'?'))return;
    busy(true);pending.add(user_id);message.textContent='Checking the administrator…';
    try{
      const fresh=await review();
      if(!live())return;
      if(!fresh?.some(x=>x.user_id===user_id&&x.email===email&&x.verified===true)){
        message.textContent='Access or account details changed. Close this panel and refresh status.';return;
      }
      message.textContent='Requesting email…';
      const {error}=recovery
        ?await auth.resetPasswordForEmail(email,{redirectTo:redirect})
        :await auth.signInWithOtp({email,options:{shouldCreateUser:false,emailRedirectTo:redirect}});
      if(!live())return;
      if(error?.status===429)message.textContent='Email limit reached. Please wait before trying again.';
      else if(error)message.textContent='Email request failed. Check email settings and try again.';
      else message.textContent='Request accepted. Ask the administrator to check their inbox and spam folder.';
    }catch{if(live())message.textContent='Request could not be confirmed. Check status before retrying.';}
    finally{pending.delete(user_id);if(live())busy(false);}
  };
  view('summary');
  document.body.append(d);d.showModal();
}
