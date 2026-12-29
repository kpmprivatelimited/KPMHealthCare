-- Additive, private public-front-door health telemetry and physical Postgres size.
-- Does not read customer/clinical rows, change old D1 telemetry or touch backups/cleanup.
begin;
create table kpm_private.website_monitor_cursor (
 singleton boolean primary key default true check(singleton),
 last_observed_at timestamptz
);
insert into kpm_private.website_monitor_cursor(singleton) values(true);
create table kpm_private.website_monitor_latest (
 source text primary key check(source in ('healthcare','ecommerce','crm','vendor_partner')),
 checked_at timestamptz not null,
 reachable boolean not null,
 http_status integer check(http_status between 100 and 599),
 latency_ms integer not null check(latency_ms between 0 and 60000),
 reason text not null check(reason in ('ok','http_status','unexpected_redirect','timeout','network_error')),
 consecutive_failures integer not null check(consecutive_failures>=0),
 first_failure_at timestamptz,
 check((reachable and http_status=200 and reason='ok' and consecutive_failures=0 and first_failure_at is null) or
   (not reachable and reason<>'ok' and consecutive_failures>=1 and first_failure_at is not null)),
 check(first_failure_at is null or first_failure_at<=checked_at)
);
create table kpm_private.website_monitor_daily (
 source text not null check(source in ('healthcare','ecommerce','crm','vendor_partner')),
 sample_day date not null, -- IST calendar day; only actual samples, never extrapolated uptime.
 samples bigint not null check(samples>0),
 successes bigint not null check(successes>=0),
 failures bigint not null check(failures>=0),
 latency_total_ms bigint not null check(latency_total_ms>=0),
 check(samples=successes+failures),
 primary key(source,sample_day)
);
create table kpm_private.website_monitor_incidents (
 source text not null check(source in ('healthcare','ecommerce','crm','vendor_partner')),
 started_at timestamptz not null,       -- first failed observation, not exact outage start
 confirmed_at timestamptz not null,     -- second consecutive failed sample <=150s apart
 last_failed_at timestamptz not null,
 recovered_at timestamptz,              -- first successful observation, not exact recovery instant
 sampling_gap boolean not null default false,
 check(confirmed_at>=started_at and last_failed_at>=confirmed_at),
 check(recovered_at is null or recovered_at>=last_failed_at),
 primary key(source,started_at)
);
create unique index website_monitor_one_open_incident on kpm_private.website_monitor_incidents(source) where recovered_at is null;
create index website_monitor_recent_incidents on kpm_private.website_monitor_incidents(started_at desc);
create table kpm_private.healthcare_storage_latest (
 singleton boolean primary key default true check(singleton),
 observed_at timestamptz,
 database_bytes bigint check(database_bytes>=0 and database_bytes<=9007199254740991),
 check((observed_at is null)=(database_bytes is null))
);
insert into kpm_private.healthcare_storage_latest(singleton) values(true);
-- One actual latest observation per physical source per UTC calendar day.
-- No historical data seeding and no per-sample history or cleanup/deletion.
create table kpm_private.production_storage_daily (
 source text not null check(source in ('healthcare_postgres','marketplace','crm','auth','support')),
 utc_day date not null,
 first_observed_at timestamptz not null,
 last_observed_at timestamptz not null,
 first_bytes bigint not null check(first_bytes between 0 and 9007199254740991),
 last_bytes bigint not null check(last_bytes between 0 and 9007199254740991),
 min_bytes bigint not null check(min_bytes between 0 and 9007199254740991),
 max_bytes bigint not null check(max_bytes between 0 and 9007199254740991),
 samples bigint not null check(samples>=1),
 primary key(source,utc_day),
 check(first_observed_at<=last_observed_at),
 check((first_observed_at at time zone 'UTC')::date=utc_day and (last_observed_at at time zone 'UTC')::date=utc_day),
 check(min_bytes<=first_bytes and min_bytes<=last_bytes and max_bytes>=first_bytes and max_bytes>=last_bytes),
 check((samples=1 and first_observed_at=last_observed_at and first_bytes=last_bytes and min_bytes=max_bytes) or
       (samples>1 and first_observed_at<last_observed_at))
);
alter table kpm_private.production_storage_daily enable row level security;
revoke all on kpm_private.production_storage_daily from public,anon,authenticated;
alter table kpm_private.website_monitor_cursor enable row level security;
alter table kpm_private.website_monitor_latest enable row level security;
alter table kpm_private.website_monitor_daily enable row level security;
alter table kpm_private.website_monitor_incidents enable row level security;
alter table kpm_private.healthcare_storage_latest enable row level security;
revoke all on kpm_private.website_monitor_cursor,kpm_private.website_monitor_latest,kpm_private.website_monitor_daily,kpm_private.website_monitor_incidents,kpm_private.healthcare_storage_latest from public,anon,authenticated;

-- A domain-separated signature shares only existing private signing material.
-- It cannot be replayed into the original metadata endpoint or the other RPC.
-- Original signing row is read only, never changed nor locked by these endpoints.
create function kpm_private.monitor_verify_signature(payload text,signature text,domain text) returns void
language plpgsql stable security definer set search_path='' as $$
declare k kpm_private.d1_monitor_signing_key%rowtype;
begin
 if domain not in ('kpm_website_health:v1','kpm_storage:v1') or payload is null or length(payload)>1800 or
   signature is null or signature !~ '^[0-9a-f]{64}$' then
  raise exception 'Monitor report rejected' using errcode='42501';
 end if;
 select * into k from kpm_private.d1_monitor_signing_key where singleton;
 if not found or not k.enabled or k.expires_at<=now() or
    extensions.hmac(convert_to(domain||chr(10)||payload,'UTF8'),k.secret,'sha256') is distinct from decode(signature,'hex') then
  raise exception 'Monitor report rejected' using errcode='42501';
 end if;
end $$;
revoke all on function kpm_private.monitor_verify_signature(text,text,text) from public,anon,authenticated;

create function public.kpm_website_health_report(payload text,signature text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 p jsonb; item jsonb; stamp timestamptz; checked timestamptz; previous_report timestamptz;
 src text; seen text[]:='{}'; ok boolean; code integer; latency integer; why text;
 oldrow kpm_private.website_monitor_latest%rowtype;
 active kpm_private.website_monitor_incidents%rowtype;
 old_exists boolean; open_exists boolean; gap boolean; failures integer; first_fail timestamptz;
begin
 perform kpm_private.monitor_verify_signature(payload,signature,'kpm_website_health:v1');
 select last_observed_at into previous_report from kpm_private.website_monitor_cursor where singleton for update;
 perform kpm_private.monitor_verify_signature(payload,signature,'kpm_website_health:v1');
 p:=payload::jsonb;
 if jsonb_typeof(p)<>'object' or p-array['observed_at','sources']<>'{}'::jsonb or
   not(p?&array['observed_at','sources']) or jsonb_typeof(p->'observed_at')<>'string' or jsonb_typeof(p->'sources')<>'array'
 then raise exception 'Invalid website metadata';end if;
 if jsonb_array_length(p->'sources')<>4 then raise exception 'Invalid website metadata';end if;
 stamp:=(p->>'observed_at')::timestamptz;
 if stamp is null or stamp>now() or stamp<now()-interval '5 minutes' or
   (previous_report is not null and stamp<=previous_report+interval '30 seconds')
 then raise exception 'Stale or repeated website metadata';end if;
 for item in select value from jsonb_array_elements(p->'sources') loop
  if jsonb_typeof(item)<>'object' or item-array['source','checked_at','reachable','http_status','latency_ms','reason']<>'{}'::jsonb or
   not(item?&array['source','checked_at','reachable','http_status','latency_ms','reason']) or
   jsonb_typeof(item->'source')<>'string' or jsonb_typeof(item->'checked_at')<>'string' or
   jsonb_typeof(item->'reachable')<>'boolean' or jsonb_typeof(item->'http_status') not in ('number','null') or
   jsonb_typeof(item->'latency_ms')<>'number' or jsonb_typeof(item->'reason')<>'string'
  then raise exception 'Invalid website sample';end if;
  src:=item->>'source';checked:=(item->>'checked_at')::timestamptz;ok:=(item->>'reachable')::boolean;why:=item->>'reason';
  if src not in ('healthcare','ecommerce','crm','vendor_partner') or src=any(seen) or
   checked is null or checked>stamp or checked<stamp-interval '30 seconds' or
   why not in ('ok','http_status','unexpected_redirect','timeout','network_error') or
   not(item->>'latency_ms')~'^[0-9]{1,5}$' or
   (jsonb_typeof(item->'http_status')='number' and not(item->>'http_status')~'^[0-9]{3}$')
  then raise exception 'Invalid website sample';end if;
  seen:=array_append(seen,src);
  code:=(item->>'http_status')::integer;latency:=(item->>'latency_ms')::integer;
  if latency<0 or latency>60000 or (code is not null and (code<100 or code>599)) or
   (ok and (code is distinct from 200 or why<>'ok')) or (not ok and why='ok') or
   (why in ('timeout','network_error') and code is not null) or
   (why='http_status' and (code is null or code=200))
  then raise exception 'Invalid website result';end if;

  select * into oldrow from kpm_private.website_monitor_latest where source=src;
  old_exists:=found;
  if old_exists and checked<=oldrow.checked_at then raise exception 'Repeated website sample';end if;
  gap:=old_exists and checked>oldrow.checked_at+interval '150 seconds';
  select * into active from kpm_private.website_monitor_incidents where source=src and recovered_at is null;
  open_exists:=found;failures:=0;first_fail:=null;
  if ok then
   if open_exists then
    update kpm_private.website_monitor_incidents set recovered_at=checked,sampling_gap=sampling_gap or gap
     where source=src and started_at=active.started_at;
   end if;
  else
   if open_exists then
    failures:=least(2147483646::bigint, greatest(coalesce(oldrow.consecutive_failures,1),1)::bigint+1)::integer;
    first_fail:=active.started_at;
    update kpm_private.website_monitor_incidents set last_failed_at=checked,sampling_gap=sampling_gap or gap
     where source=src and started_at=active.started_at;
   elsif old_exists and not oldrow.reachable and not gap then
    failures:=least(2147483646::bigint,oldrow.consecutive_failures::bigint+1)::integer;
    first_fail:=oldrow.first_failure_at;
    insert into kpm_private.website_monitor_incidents(source,started_at,confirmed_at,last_failed_at)
     values(src,first_fail,checked,checked);
   else
    failures:=1;first_fail:=checked;
   end if;
  end if;
  insert into kpm_private.website_monitor_latest(source,checked_at,reachable,http_status,latency_ms,reason,consecutive_failures,first_failure_at)
   values(src,checked,ok,code,latency,why,failures,first_fail)
   on conflict(source) do update set checked_at=excluded.checked_at,reachable=excluded.reachable,http_status=excluded.http_status,
    latency_ms=excluded.latency_ms,reason=excluded.reason,consecutive_failures=excluded.consecutive_failures,first_failure_at=excluded.first_failure_at;
  insert into kpm_private.website_monitor_daily(source,sample_day,samples,successes,failures,latency_total_ms)
   values(src,(checked at time zone 'Asia/Kolkata')::date,1,case when ok then 1 else 0 end,case when ok then 0 else 1 end,latency)
   on conflict(source,sample_day) do update set samples=website_monitor_daily.samples+1,
    successes=website_monitor_daily.successes+excluded.successes,failures=website_monitor_daily.failures+excluded.failures,
    latency_total_ms=website_monitor_daily.latency_total_ms+excluded.latency_total_ms;
 end loop;
 update kpm_private.website_monitor_cursor set last_observed_at=stamp where singleton;
 return jsonb_build_object('accepted',true,'observed_at',stamp);
end $$;
revoke all on function public.kpm_website_health_report(text,text) from public,anon,authenticated;
grant execute on function public.kpm_website_health_report(text,text) to anon;

create function public.kpm_website_health_status() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 perform kpm_private.backup_require_admin(false);
 with sources as (select source from (values ('healthcare'),('ecommerce'),('crm'),('vendor_partner')) s(source)),
 rows as (
  select s.source,l.checked_at,l.reachable,l.http_status,l.latency_ms,l.reason,l.consecutive_failures,l.first_failure_at,
    coalesce(l.checked_at<=now() and l.checked_at>=now()-interval '150 seconds',false) as fresh,
    i.started_at,i.confirmed_at,i.last_failed_at,i.sampling_gap
  from sources s left join kpm_private.website_monitor_latest l using(source)
  left join kpm_private.website_monitor_incidents i on i.source=s.source and i.recovered_at is null
 )
 select jsonb_build_object(
  'scope','public_http_sampled',
  'sources',(select jsonb_object_agg(source,jsonb_build_object(
    'checked_at',checked_at,'fresh',fresh,
    'state',case when not fresh then 'unknown' when reachable then 'up' when started_at is not null then 'down' else 'suspect' end,
    'reachable',case when fresh then reachable end,
    'http_status',case when fresh then http_status end,'latency_ms',case when fresh then latency_ms end,
    'reason',case when fresh then reason end,'consecutive_failures',case when fresh then consecutive_failures end,
    'first_failure_at',case when fresh then first_failure_at end,
    'incident_started_at',case when fresh then started_at end,
    'incident_confirmed_at',case when fresh then confirmed_at end,
    'incident_last_failed_at',case when fresh then last_failed_at end,
    'incident_sampling_gap',case when fresh then sampling_gap end
   )) from rows),
  'today',(select jsonb_object_agg(s.source,jsonb_build_object(
    'samples',coalesce(d.samples,0),'successes',coalesce(d.successes,0),'failures',coalesce(d.failures,0),
    'mean_latency_ms',case when d.samples>0 then round(d.latency_total_ms::numeric/d.samples)::integer end
   )) from sources s left join kpm_private.website_monitor_daily d on d.source=s.source and d.sample_day=(now() at time zone 'Asia/Kolkata')::date),
  'recent_incidents',(select coalesce(jsonb_agg(to_jsonb(z) order by z.started_at desc),'[]'::jsonb) from
    (select source,started_at,confirmed_at,last_failed_at,recovered_at,sampling_gap from kpm_private.website_monitor_incidents
     order by started_at desc limit 100) z)
 ) into result;
 return result;
end $$;
revoke all on function public.kpm_website_health_status() from public,anon,authenticated;
grant execute on function public.kpm_website_health_status() to authenticated;

create function public.kpm_monitor_storage_report(payload text,signature text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare p jsonb;stamp timestamptz;prior timestamptz;size_bytes bigint;
begin
 perform kpm_private.monitor_verify_signature(payload,signature,'kpm_storage:v1');
 select observed_at into prior from kpm_private.healthcare_storage_latest where singleton for update;
 perform kpm_private.monitor_verify_signature(payload,signature,'kpm_storage:v1');
 p:=payload::jsonb;
 if jsonb_typeof(p)<>'object' or p-array['observed_at']<>'{}'::jsonb or
  not(p?'observed_at') or jsonb_typeof(p->'observed_at')<>'string' then raise exception 'Invalid storage metadata';end if;
 stamp:=(p->>'observed_at')::timestamptz;
 if stamp is null or stamp>now() or stamp<now()-interval '10 minutes' or (prior is not null and stamp<=prior+interval '30 seconds')
  then raise exception 'Stale or repeated storage metadata';end if;
 -- Authoritative physical DB statistic only. No table, row or customer data reads.
 size_bytes:=pg_catalog.pg_database_size(pg_catalog.current_database());
 if size_bytes is null or size_bytes<0 or size_bytes>9007199254740991 then raise exception 'Storage metadata unavailable';end if;
 update kpm_private.healthcare_storage_latest set observed_at=stamp,database_bytes=size_bytes where singleton;
 -- Snapshot only genuine accepted, fresh metadata measurements, never backup
 -- file size or per-workspace attribution. D1 and this auxiliary report run
 -- independently on the same schedule; a D1 measurement may have arrived
 -- on the previous tick. Preserve its own timestamp, skip stale/missing/failed
 -- readings, and do not count the same observation twice.
 insert into kpm_private.production_storage_daily(
  source,utc_day,first_observed_at,last_observed_at,first_bytes,last_bytes,min_bytes,max_bytes,samples
 )
 select measured.source,(measured.observed_at at time zone 'UTC')::date,
  measured.observed_at,measured.observed_at,measured.database_bytes,measured.database_bytes,
  measured.database_bytes,measured.database_bytes,1
 from (
  select 'healthcare_postgres'::text as source,stamp as observed_at,size_bytes as database_bytes
  union all
  select d.source,d.observed_at,d.database_bytes from kpm_private.d1_monitor_latest d
   where d.metadata_reachable and d.database_bytes is not null
   and d.observed_at<=now() and d.observed_at>=now()-interval '20 minutes'
 ) measured
 on conflict(source,utc_day) do update set
  last_observed_at=excluded.last_observed_at,last_bytes=excluded.last_bytes,
  min_bytes=least(production_storage_daily.min_bytes,excluded.last_bytes),
  max_bytes=greatest(production_storage_daily.max_bytes,excluded.last_bytes),
  samples=production_storage_daily.samples+1
 where excluded.last_observed_at>production_storage_daily.last_observed_at;
 return jsonb_build_object('accepted',true,'observed_at',stamp);
end $$;
revoke all on function public.kpm_monitor_storage_report(text,text) from public,anon,authenticated;
grant execute on function public.kpm_monitor_storage_report(text,text) to anon;

create function public.kpm_monitor_storage_status() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare result jsonb;
begin
 perform kpm_private.backup_require_admin(false);
 select jsonb_build_object('scope','healthcare_physical_postgres_storage','healthcare_postgres',jsonb_build_object(
  'checked_at',observed_at,'fresh',coalesce(observed_at<=now() and observed_at>=now()-interval '20 minutes',false),
  'database_bytes',case when observed_at<=now() and observed_at>=now()-interval '20 minutes' then database_bytes end,
  'limit_bytes',null
 ),'trend_period_days',14,'trend_timezone','UTC','trends',(
  select jsonb_object_agg(s.source,(
   select coalesce(jsonb_agg(jsonb_build_object(
    'utc_day',d.utc_day,'first_observed_at',d.first_observed_at,'last_observed_at',d.last_observed_at,
    'first_bytes',d.first_bytes,'last_bytes',d.last_bytes,'min_bytes',d.min_bytes,'max_bytes',d.max_bytes,'samples',d.samples
   ) order by d.utc_day),'[]'::jsonb)
   from kpm_private.production_storage_daily d
   where d.source=s.source and d.utc_day between ((now() at time zone 'UTC')::date-13) and (now() at time zone 'UTC')::date
  )) from (values ('healthcare_postgres'),('marketplace'),('crm'),('auth'),('support')) s(source)
 )) into result from kpm_private.healthcare_storage_latest where singleton;
 return result;
end $$;
revoke all on function public.kpm_monitor_storage_status() from public,anon,authenticated;
grant execute on function public.kpm_monitor_storage_status() to authenticated;
commit;
