-- Central public edition dates; writes require the existing active MFA admin session.
create table public.edition_settings (
  id integer primary key check(id=1),
  start_date date not null check(start_date between date '2020-01-01' and date '2100-12-31'),
  end_date date not null check(end_date between date '2020-01-01' and date '2100-12-31' and end_date>=start_date),
  revision uuid not null default gen_random_uuid(),
  changed_at timestamptz
);
insert into public.edition_settings(id,start_date,end_date) values(1,'2027-03-12','2027-03-14');
alter table public.edition_settings enable row level security;
revoke all on public.edition_settings from public,anon,authenticated;
grant select(id,start_date,end_date,revision) on public.edition_settings to anon,authenticated;
grant update(start_date,end_date,revision) on public.edition_settings to authenticated;
grant select on public.edition_settings to service_role;
create policy edition_public_read on public.edition_settings for select to anon,authenticated using(id=1);
create policy edition_admin_update on public.edition_settings for update to authenticated
 using(id=1 and (select private.site_admin_active_session()))
 with check(id=1 and (select private.site_admin_active_session()));

-- Serialize a date correction with the existing claim lock. Existing dispatched
-- or manual scheduled messages are not rewritten; future event rules use the new date.
create function public.forjados_edition_changed() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  perform pg_advisory_xact_lock(42831672);
  if new.start_date is distinct from old.start_date or new.end_date is distinct from old.end_date then
    new.changed_at=now();
    new.revision=gen_random_uuid();
  end if;
  return new;
end;
$$;
revoke all on function public.forjados_edition_changed() from public,anon,authenticated;
create trigger forjados_edition_changed before update on public.edition_settings
for each row execute function public.forjados_edition_changed();

-- Keep the familiar default copy, but render the current dates at reservation time.
update public.forjados_event_rules
set body=replace(body,'de 12 a 14 de março de 2027','em {{data_forjados}}'), revision=gen_random_uuid()
where id='event_guidance' and body like '%de 12 a 14 de março de 2027%';

alter table public.forjados_event_rules add constraint forjados_event_rendered_body_limit
check (id not in ('event_guidance','event_countdown') or char_length(replace(body,'{{data_forjados}}','00/00/0000 a 00/00/0000'))<=1200);

create function public.forjados_render_edition_message(p_body text) returns text
language sql stable security invoker set search_path='' as $$
 select replace(p_body,'{{data_forjados}}',to_char(start_date,'DD/MM/YYYY')||
   case when start_date=end_date then '' else ' a '||to_char(end_date,'DD/MM/YYYY') end)
 from public.edition_settings where id=1;
$$;
revoke all on function public.forjados_render_edition_message(text) from public,anon,authenticated;
grant execute on function public.forjados_render_edition_message(text) to service_role;

create or replace function public.forjados_event_candidates(p_now timestamptz)
returns table(rule_id text,registration_id uuid,phone text,recipient_key text,due_at timestamptz,audience text)
language sql stable security invoker set search_path=''
as $$
 with eligible as (
   select r.registration_id,r.phone,r.recipient_key,i.created_at,i.pagamento_status,i.pagamento_atualizado_em,
          i.data_nascimento,i.igreja,i.foto_url,i.autorizacao_menor_url,i.autorizacao_pastoral_url
   from public.forjados_schedule_recipients('participants') r join public.inscritos i on i.id=r.registration_id
 ), due as (
   select f.id rule_id,e.registration_id,e.phone,e.recipient_key,f.enabled_at,
     case f.id
       when 'registration' then e.created_at at time zone 'UTC'
       when 'payment_confirmed' then case when e.pagamento_status in ('pago','approved') then e.pagamento_atualizado_em end
       when 'payment_pending' then case when coalesce(e.pagamento_status,'pendente') in ('pendente','pending') then (e.created_at at time zone 'UTC')+make_interval(days=>f.offset_days) end
       when 'documents_pending' then case when public.forjados_event_missing_documents(e.data_nascimento,e.created_at,e.igreja,e.foto_url,e.autorizacao_menor_url,e.autorizacao_pastoral_url) then (e.created_at at time zone 'UTC')+make_interval(days=>f.offset_days) end
       else case when e.pagamento_status in ('pago','approved') then (((select start_date from public.edition_settings where id=1)-f.offset_days)::timestamp + interval '10 hours') at time zone 'America/Sao_Paulo' end
     end due_at,
     case when f.id in ('payment_confirmed','event_guidance','event_countdown') then 'paid' when f.id='payment_pending' then 'pending' else 'participants' end audience
   from public.forjados_event_rules f cross join eligible e
   where f.enabled_at is not null and f.id in ('registration','payment_confirmed','payment_pending','documents_pending','event_guidance','event_countdown')
 )
 select d.rule_id,d.registration_id,d.phone,d.recipient_key,d.due_at,d.audience from due d
 where d.due_at between greatest(d.enabled_at,p_now-interval '24 hours',case when d.rule_id in ('event_guidance','event_countdown') then (select changed_at from public.edition_settings where id=1) else null end) and p_now
 and p_now < (((select start_date from public.edition_settings where id=1) + time '00:00') at time zone 'America/Sao_Paulo')
 and not exists (select 1 from public.forjados_message_campaigns c where c.automatic_rule_id=d.rule_id and
   (c.automatic_recipient_key=d.recipient_key or c.automatic_registration_id=d.registration_id))
 and (select count(*) from public.forjados_message_campaigns c where c.automatic_rule_id=d.rule_id)<500
 order by d.due_at,d.rule_id,d.registration_id;
$$;

create or replace function public.forjados_document_notice_candidates(p_now timestamptz)
returns table(rule_id text,review_id uuid,registration_id uuid,phone text,recipient_key text,due_at timestamptz,audience text)
language sql stable security invoker set search_path=''
as $$
 with docs as (
   select r.id,r.registration_id,r.kind,r.state,r.decision,r.review_attested,r.reviewed_at,r.analyzed_at,r.created_at,
     case when r.state='failed' then true
       when r.state<>'analyzed' then false
       when r.result ? 'issue' then true
       when r.kind='comprovante' then
         coalesce(r.result->>'recipientCheck','')<>'match' or coalesce(r.result->>'amountCheck','')<>'match'
         or coalesce(r.result->>'dateCheck','')<>'match' or coalesce(r.result->>'transactionStatus','')<>'completed'
         or exists(select 1 from public.forjados_document_reviews other join public.forjados_document_current() cur on cur.file_token=other.file_token
           where other.kind='comprovante' and other.registration_id<>r.registration_id and
             ((r.content_hash is not null and r.content_hash=other.content_hash) or (r.transaction_hash is not null and r.transaction_hash=other.transaction_hash)))
       else coalesce(r.result->>'nameCheck','')<>'match' or (r.kind='pastoral' and coalesce(r.result->>'churchCheck','')<>'match')
     end as needs_attention
   from public.forjados_document_reviews r join public.forjados_document_current() c on c.file_token=r.file_token and c.registration_id=r.registration_id and c.kind=r.kind
 ), due as (
   select f.id rule_id,d.id review_id,d.registration_id,
     case when f.id='document_alert' then null else p.phone end phone,
     case when f.id='document_alert' then 'org:'||encode(sha256(convert_to(d.registration_id::text,'UTF8')),'hex') else p.recipient_key end recipient_key,
     case when f.id='document_alert' then coalesce(d.analyzed_at,d.created_at) else d.reviewed_at end due_at,
     case when f.id='document_alert' then 'organization' else 'participants' end audience,f.enabled_at
   from docs d join public.forjados_event_rules f on f.enabled_at is not null and (
     (f.id='document_alert' and d.decision='pending' and d.needs_attention) or
     (f.id='document_correction' and d.decision='needs_correction') or
     (f.id='document_reviewed' and d.decision='approved' and d.review_attested))
   left join public.forjados_schedule_recipients('participants') p on p.registration_id=d.registration_id
   where f.id='document_alert' or p.registration_id is not null
 )
 select d.rule_id,d.review_id,d.registration_id,d.phone,d.recipient_key,d.due_at,d.audience from due d
 where d.due_at between greatest(d.enabled_at,p_now-interval '24 hours') and p_now
   and p_now < (((select start_date from public.edition_settings where id=1) + time '00:00') at time zone 'America/Sao_Paulo')
   and not exists(select 1 from public.forjados_message_campaigns c where c.automatic_rule_id=d.rule_id and
     (c.automatic_document_review_id=d.review_id or ((c.automatic_recipient_key=d.recipient_key or c.automatic_registration_id=d.registration_id)
       and (c.created_at>=d.due_at or c.created_at>p_now-interval '30 minutes'))))
   and (select count(*) from public.forjados_message_campaigns c where c.automatic_rule_id=d.rule_id)<500
 order by d.due_at,d.rule_id,d.review_id;
$$;

create or replace function public.forjados_schedule_claim_events_v1()
returns jsonb language plpgsql security invoker set search_path=''
as $$
declare manual_job jsonb; candidate record; rule_row public.forjados_event_rules%rowtype; cid uuid; did uuid;
begin
  if not pg_try_advisory_xact_lock(42831672) then return null; end if;
  manual_job := public.forjados_schedule_claim_manual_v1();
  if manual_job is not null then return manual_job; end if;
  if not exists (select 1 from public.forjados_event_rules where enabled_at is not null) then return null; end if;
  select * into candidate from public.forjados_event_candidates(now()) limit 1;
  if not found then return null; end if;
  select * into rule_row from public.forjados_event_rules where id=candidate.rule_id for update;
  -- A concurrent configuration change must not dispatch an old candidate.
  if rule_row.enabled_at is null or not exists(select 1 from public.forjados_event_candidates(now()) a
    where a.rule_id=candidate.rule_id and a.registration_id=candidate.registration_id and a.recipient_key=candidate.recipient_key) then return null; end if;
  insert into public.forjados_message_campaigns(title,body,audience,scheduled_at,state,started_at,created_by,
     automatic_rule_id,automatic_recipient_key,automatic_registration_id)
   values('Automático · '||rule_row.title,case when candidate.rule_id in ('event_guidance','event_countdown') then public.forjados_render_edition_message(rule_row.body) else rule_row.body end,candidate.audience,candidate.due_at,'running',now(),rule_row.enabled_by,
     candidate.rule_id,candidate.recipient_key,candidate.registration_id)
   on conflict do nothing returning id into cid;
  if cid is null then return null; end if;
  insert into public.forjados_message_deliveries(campaign_id,registration_id,recipient_key,state,claimed_at)
    values(cid,candidate.registration_id,candidate.recipient_key,'dispatching',now()) returning id into did;
  return jsonb_build_object('id',did,'campaignId',cid,'body',case when candidate.rule_id in ('event_guidance','event_countdown') then public.forjados_render_edition_message(rule_row.body) else rule_row.body end,'test',false,'phone',candidate.phone);
end;
$$;
