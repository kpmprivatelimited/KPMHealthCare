// Candidate Supabase Edge Function entrypoint, intentionally not deployed.
// Gateway verify_jwt=false only because redeem is server-MAC-only; authorize
// explicitly validates native JWT + self-only AAL2 proof inside the function.
declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void };
import { createHealthAuthority } from './health-authority.mjs';
const authority = createHealthAuthority({schedulePurge(seconds,run){
  // Best-effort physical purge in native runtime; expiry is independently
  // enforced by the private SQL escrow. Never log decrypted access proof.
  EdgeRuntime.waitUntil(new Promise(r=>setTimeout(r,Math.max(0,seconds)*1000)).then(run).catch(()=>{}));
}});
Deno.serve(req=>authority(req,Object.fromEntries([
 'CENTRAL_HEALTH_HANDOFF_ENABLED','CENTRAL_HEALTH_HANDOFF_OPENED_AT','CENTRAL_HEALTH_HANDOFF_EXPIRES_AT','SUPABASE_URL','SUPABASE_ANON_KEY','SUPABASE_SERVICE_ROLE_KEY',
 'CENTRAL_OWNER_REQUEST_KEY','CENTRAL_OWNER_REDEEM_KEY','CENTRAL_OWNER_ESCROW_AES_KEY'
].map(k=>[k,Deno.env.get(k)]))));
