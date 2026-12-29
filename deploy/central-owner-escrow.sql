-- Additive, private ephemeral verification escrow only. Read no clinical tables.
-- Execute only after exact production schema/ACL and release approval.
begin;
create table kpm_private.central_owner_used_state (
 state_hash text primary key, expires_at bigint not null
);
create table kpm_private.central_owner_code (
 code_hash text primary key, state_hash text unique not null,
 nonce_hash text not null, challenge text not null,
 ciphertext text not null, expires_at bigint not null
);
alter table kpm_private.central_owner_used_state enable row level security;
alter table kpm_private.central_owner_code enable row level security;
revoke all on table kpm_private.central_owner_used_state,kpm_private.central_owner_code from public,anon,authenticated,service_role;
create index central_owner_code_expiry on kpm_private.central_owner_code(expires_at);
create index central_owner_state_expiry on kpm_private.central_owner_used_state(expires_at);
create function public.kpm_central_owner_code_purge()
returns boolean language plpgsql volatile security definer set search_path='' as $$
declare t bigint:=extract(epoch from clock_timestamp())::bigint;
begin
 delete from kpm_private.central_owner_code where expires_at<=t;
 delete from kpm_private.central_owner_used_state where expires_at<=t;
 return true;
end $$;
create function public.kpm_central_owner_code_issue(code_key text,state_key text,nonce_key text,pkce_challenge text,sealed_proof text,code_expiry bigint,state_expiry bigint)
returns boolean language plpgsql volatile security definer set search_path='' as $$
declare t bigint:=extract(epoch from clock_timestamp())::bigint;
begin
 if code_key !~ '^[a-f0-9]{64}$' or state_key !~ '^[a-f0-9]{64}$' or nonce_key !~ '^[a-f0-9]{64}$' or pkce_challenge !~ '^[A-Za-z0-9_-]{43}$' or length(sealed_proof) not between 20 and 32768 or code_expiry<=t or code_expiry>t+30 or state_expiry<code_expiry or state_expiry>t+120 then return false; end if;
 perform public.kpm_central_owner_code_purge();
 insert into kpm_private.central_owner_used_state(state_hash,expires_at) values(state_key,state_expiry) on conflict do nothing;
 if not found then return false; end if;
 insert into kpm_private.central_owner_code(code_hash,state_hash,nonce_hash,challenge,ciphertext,expires_at) values(code_key,state_key,nonce_key,pkce_challenge,sealed_proof,code_expiry);
 return true;
end $$;
create function public.kpm_central_owner_code_take(code_key text,state_key text,nonce_key text,pkce_challenge text)
returns jsonb language plpgsql volatile security definer set search_path='' as $$
declare t bigint:=extract(epoch from clock_timestamp())::bigint; r kpm_private.central_owner_code%rowtype;
begin
 if code_key !~ '^[a-f0-9]{64}$' or state_key !~ '^[a-f0-9]{64}$' or nonce_key !~ '^[a-f0-9]{64}$' or pkce_challenge !~ '^[A-Za-z0-9_-]{43}$' then return null; end if;
 perform public.kpm_central_owner_code_purge();
 delete from kpm_private.central_owner_code where code_hash=code_key and state_hash=state_key and nonce_hash=nonce_key and challenge=pkce_challenge and expires_at>t returning * into r;
 if not found then return null; end if;
 return jsonb_build_object('ciphertext',r.ciphertext,'expiresAt',r.expires_at);
end $$;
revoke all on function public.kpm_central_owner_code_purge(),public.kpm_central_owner_code_issue(text,text,text,text,text,bigint,bigint),public.kpm_central_owner_code_take(text,text,text,text) from public,anon,authenticated,service_role;
grant execute on function public.kpm_central_owner_code_purge(),public.kpm_central_owner_code_issue(text,text,text,text,text,bigint,bigint),public.kpm_central_owner_code_take(text,text,text,text) to service_role;
commit;
-- Rollback: disable Edge Function first; drop ONLY these functions and tables.
