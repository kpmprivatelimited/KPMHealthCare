import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './config.js';
const el = id => document.getElementById(id);
const status = message => { el('status').textContent = message; };
let client;
const configured = /^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(SUPABASE_URL) &&
  /^sb_publishable_[A-Za-z0-9_-]+$/.test(SUPABASE_PUBLISHABLE_KEY);
function clearWorkspace() {
  el('roles').replaceChildren(); el('workspace').hidden = true; el('login').hidden = false;
}
if (!configured) {
  status('Development backend not connected. Configure the project URL and publishable key first.');
} else {
  try {
    const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2.49.4');
    client = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
    });
    status('Sign in with a provisioned test account.'); el('login').hidden = false;
    client.auth.onAuthStateChange(event => { if (event === 'SIGNED_OUT') clearWorkspace(); });
  } catch { status('Authentication service unavailable. Try again later.'); }
}
el('login').addEventListener('submit', async event => {
  event.preventDefault(); if (!client) return;
  el('submit').disabled = true;
  const password = el('password').value; el('password').value = '';
  try {
    const { data, error } = await client.auth.signInWithPassword({email: el('email').value.trim(), password});
    if (error || !data.user) throw Error('login failed');
    const {data: memberships,error: mError} = await client.from('memberships')
      .select('hospital_id,role,hospitals!inner(name,active)').eq('user_id',data.user.id)
      .eq('active',true).eq('hospitals.active',true);
    const {data: admin,error: aError} = await client.from('platform_admins').select('user_id').eq('user_id',data.user.id);
    if (mError || aError) throw Error('access lookup failed');
    if (!memberships.length && !admin.length) throw Error('no access');
    el('roles').replaceChildren();
    for (const role of memberships) {
      const li = document.createElement('li'); li.textContent = role.hospitals.name + ' — ' + role.role.replaceAll('_',' '); el('roles').append(li);
    }
    if (admin.length) { const li = document.createElement('li'); li.textContent='KPM Super Admin'; el('roles').append(li); }
    el('login').hidden=true; el('workspace').hidden=false; status('Signed in. This starter shows authorized roles only.');
  } catch {
    await client.auth.signOut({scope:'local'}).catch(()=>{}); clearWorkspace();
    status('Unable to sign in or no active hospital access is assigned.');
  } finally { el('submit').disabled = false; }
});
el('logout').addEventListener('click', async ()=>{
  el('logout').disabled=true;
  try { const {error}=await client.auth.signOut(); if (error) throw error; clearWorkspace(); status('Signed out.'); }
  catch { clearWorkspace(); status('Sign-out could not be confirmed. Reload this page to clear the local session.'); el('login').hidden=true; }
  finally { el('logout').disabled=false; }
});
