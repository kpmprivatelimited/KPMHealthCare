-- Metadata only: no production D1 records, exports, backup snapshots or cleanup.
begin;
create table kpm_private.d1_monitor_signing_key (
 singleton boolean primary key default true check(singleton),
 secret bytea not null check(octet_length(secret)=32),
 enabled boolean not null default false,
 expires_at timestamptz not null,
 last_observed_at timestamptz
);
create table kpm_private.d1_monitor_latest (
 source text primary key check(source in ('marketplace','crm','auth','support')),
 observed_at timestamptz not null,
 metadata_reachable boolean not null,
 database_bytes bigint check(database_bytes>=0 and database_bytes<=9007199254740991),
 rollback_available boolean,
 check(metadata_reachable or (database_bytes is null and rollback_available is null))
);
alter table kpm_private.d1_monitor_signing_key enable row level security;
alter table kpm_private.d1_monitor_latest enable row level security;
revoke all on kpm_private.d1_monitor_signing_key,kpm_private.d1_monitor_latest from public,anon,authenticated;

create function public.kpm_d1_metadata_report(payload text,signature text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare k kpm_private.d1_monitor_signing_key%rowtype; p jsonb; item jsonb; stamp timestamptz;
 src text; seen text[]:='{}'; flag boolean; size_bytes bigint; rollback_flag boolean;
begin
 if payload is null or length(payload)>1800 or signature is null or signature !~ '^[0-9a-f]{64}$' then
  raise exception 'Metadata report rejected' using errcode='42501';
 end if;
 select * into k from kpm_private.d1_monitor_signing_key where singleton;
 if not found or not k.enabled or k.expires_at<=now() or
   extensions.hmac(convert_to(payload,'UTF8'),k.secret,'sha256') is distinct from decode(signature,'hex') then
  raise exception 'Metadata report rejected' using errcode='42501';
 end if;
 select * into k from kpm_private.d1_monitor_signing_key where singleton for update;
 if not found or not k.enabled or k.expires_at<=now() or
   extensions.hmac(convert_to(payload,'UTF8'),k.secret,'sha256') is distinct from decode(signature,'hex') then
  raise exception 'Metadata report rejected' using errcode='42501';
 end if;
 p:=payload::jsonb;
 if jsonb_typeof(p)<>'object' or p-array['observed_at','sources']<>'{}'::jsonb or
   not(p?&array['observed_at','sources']) or jsonb_typeof(p->'observed_at')<>'string' or jsonb_typeof(p->'sources')<>'array' then
  raise exception 'Invalid metadata';
 end if;
 if jsonb_array_length(p->'sources')<>4 then raise exception 'Invalid metadata';end if;
 stamp:=(p->>'observed_at')::timestamptz;
 if stamp is null or stamp>now() or stamp<now()-interval '10 minutes'
   or (k.last_observed_at is not null and stamp<=k.last_observed_at+interval '30 seconds') then
  raise exception 'Stale or repeated metadata';
 end if;
 for item in select value from jsonb_array_elements(p->'sources') loop
  if jsonb_typeof(item)<>'object' or item-array['source','metadata_reachable','database_bytes','rollback_available']<>'{}'::jsonb or
    not(item?&array['source','metadata_reachable','database_bytes','rollback_available']) or
    jsonb_typeof(item->'source')<>'string' or jsonb_typeof(item->'metadata_reachable')<>'boolean' or
    jsonb_typeof(item->'database_bytes') not in ('number','null') or jsonb_typeof(item->'rollback_available') not in ('boolean','null') then
   raise exception 'Invalid metadata source';
  end if;
  src:=item->>'source';
  if src not in ('marketplace','crm','auth','support') or src=any(seen) then raise exception 'Unapproved metadata source';end if;
  seen:=array_append(seen,src);
  flag:=(item->>'metadata_reachable')::boolean;
  if jsonb_typeof(item->'database_bytes')='number' and not (item->>'database_bytes')~'^[0-9]{1,16}$' then raise exception 'Invalid byte count';end if;
  size_bytes:=(item->>'database_bytes')::bigint;
  rollback_flag:=(item->>'rollback_available')::boolean;
  if size_bytes<0 or size_bytes>9007199254740991 or (not flag and (size_bytes is not null or rollback_flag is not null)) then
   raise exception 'Invalid metadata status';
  end if;
  insert into kpm_private.d1_monitor_latest(source,observed_at,metadata_reachable,database_bytes,rollback_available)
   values(src,stamp,flag,size_bytes,rollback_flag)
  on conflict(source) do update set observed_at=excluded.observed_at,metadata_reachable=excluded.metadata_reachable,
   database_bytes=excluded.database_bytes,rollback_available=excluded.rollback_available
   where d1_monitor_latest.observed_at<excluded.observed_at;
 end loop;
 update kpm_private.d1_monitor_signing_key set last_observed_at=stamp where singleton;
 return jsonb_build_object('accepted',true,'observed_at',stamp);
end $$;
revoke all on function public.kpm_d1_metadata_report(text,text) from public,anon,authenticated;
grant execute on function public.kpm_d1_metadata_report(text,text) to anon;

create function public.kpm_d1_metadata_status() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 perform kpm_private.backup_require_admin(false);
 return jsonb_build_object('scope','d1_metadata_only','sources',(
  select jsonb_object_agg(s.source,jsonb_build_object(
   'checked_at',r.observed_at,
   'fresh',coalesce(r.observed_at<=now() and r.observed_at>now()-interval '20 minutes',false),
   'metadata_reachable',case when r.observed_at<=now() and r.observed_at>now()-interval '20 minutes' then r.metadata_reachable end,
   'database_bytes',case when r.observed_at<=now() and r.observed_at>now()-interval '20 minutes' then r.database_bytes end,
   'rollback_available',case when r.observed_at<=now() and r.observed_at>now()-interval '20 minutes' then r.rollback_available end
  )) from (values ('marketplace'),('crm'),('auth'),('support')) s(source)
  left join kpm_private.d1_monitor_latest r using(source)
 ));
end $$;
revoke all on function public.kpm_d1_metadata_status() from public,anon,authenticated;
grant execute on function public.kpm_d1_metadata_status() to authenticated;
commit;
