-- Individual event reminders reuse the existing authenticated n8n worker and delivery ledger.
-- Every rule is initially disabled. Only due events on/after activation are eligible.
create table public.forjados_event_rules (
  id text primary key check (id in ('registration','payment_confirmed','payment_pending','documents_pending','event_guidance','event_countdown')),
  title text not null check (char_length(title) between 1 and 90),
  body text not null check (char_length(body) between 1 and 1200),
  offset_days integer not null check (offset_days between 0 and 30),
  enabled_at timestamptz,
  enabled_by uuid,
  revision uuid not null default gen_random_uuid(),
  updated_at timestamptz not null default now(),
  check ((id in ('registration','payment_confirmed') and offset_days=0) or
         (id not in ('registration','payment_confirmed') and offset_days between 1 and 30)),
  check (enabled_at is null or enabled_by is not null)
);
alter table public.forjados_event_rules enable row level security;
revoke all on public.forjados_event_rules from public,anon,authenticated;
grant select,update on public.forjados_event_rules to service_role;

insert into public.forjados_event_rules(id,title,body,offset_days) values
('registration','Inscrição recebida','Paz! Recebemos sua inscrição no FORJADOS. 🔥 Obrigado por dar esse passo! A organização analisará a ficha e enviará as próximas orientações. O recebimento da ficha não confirma a vaga.',0),
('payment_confirmed','Pagamento confirmado','Paz! A organização registrou a confirmação do seu pagamento para o FORJADOS. 🔥 Aguarde as próximas orientações da equipe. Estamos à disposição!',0),
('payment_pending','Lembrete de pagamento','Paz! Este é um lembrete da organização do FORJADOS: o pagamento da sua inscrição ainda consta como pendente. Se já realizou o pagamento, aguarde a conferência ou fale com nossa equipe pelo canal oficial.',3),
('documents_pending','Lembrete de documentação','Paz! A organização do FORJADOS identificou que há itens da ficha que precisam ser conferidos. Fale com nossa equipe para receber orientações. Por segurança, não envie documentos ou informações pessoais por este atendimento automático.',2),
('event_guidance','Orientações antes do retiro','Paz! O FORJADOS está se aproximando! 🔥 Nossa edição acontecerá de 12 a 14 de março de 2027. Fique atento às orientações oficiais da organização sobre horários, local e preparação. Estamos orando por esse momento!',7),
('event_countdown','Contagem regressiva','Paz! O FORJADOS está chegando! 🔥 Confira as orientações oficiais que a organização enviou e prepare-se para viver esses dias conosco. Que Deus abençoe sua jornada!',1);

alter table public.forjados_message_campaigns
  add column automatic_rule_id text references public.forjados_event_rules(id),
  add column automatic_recipient_key text,
  add column automatic_registration_id uuid references public.inscritos(id) on delete set null;
create unique index forjados_event_once_phone on public.forjados_message_campaigns(automatic_rule_id,automatic_recipient_key)
  where automatic_rule_id is not null;
create unique index forjados_event_once_registration on public.forjados_message_campaigns(automatic_rule_id,automatic_registration_id)
  where automatic_rule_id is not null;

-- Only known missing uploads, not verification of the contents of a document.
create function public.forjados_event_missing_documents(p_birth date,p_created timestamp,p_church text,p_photo text,p_minor text,p_pastoral text)
returns boolean language sql immutable security invoker set search_path=''
as $$
  with church as (
    select trim(regexp_replace(translate(lower(coalesce(p_church,'')),
      'áàâãäéèêëíìîïóòôõöúùûüç','aaaaaeeeeiiiiooooouuuuc'),'[^a-z0-9]+',' ','g')) n
  )
  select nullif(btrim(coalesce(p_photo,'')),'') is null
    or (p_birth is not null and p_created is not null and p_birth > (p_created::date - interval '18 years')::date and nullif(btrim(coalesce(p_minor,'')),'') is null)
    or (n not in ('','nao congrega','nao congrego','nao possui igreja','nenhuma','sem igreja')
        and replace(n,' ','') not in ('iest','saldaterra','igrejasaldaterra','igrejaevangelicasaldaterra')
        and n !~ '^(iest|i e s t)( |$)'
        and n !~ '^((igreja|ig|evangelica|ev|ministerio|comunidade) +)*sal +da +terra( |$)'
        and nullif(btrim(coalesce(p_pastoral,'')),'') is null)
  from church;
$$;
revoke all on function public.forjados_event_missing_documents(date,timestamp,text,text,text,text) from public,anon,authenticated;
grant execute on function public.forjados_event_missing_documents(date,timestamp,text,text,text,text) to service_role;

-- Dynamic candidate evaluation; no pre-created jobs or personal content in history.
create function public.forjados_event_candidates(p_now timestamptz)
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
       else case when e.pagamento_status in ('pago','approved') then ((date '2027-03-12'-f.offset_days)::timestamp + interval '10 hours') at time zone 'America/Sao_Paulo' end
     end due_at,
     case when f.id in ('payment_confirmed','event_guidance','event_countdown') then 'paid' when f.id='payment_pending' then 'pending' else 'participants' end audience
   from public.forjados_event_rules f cross join eligible e
   where f.enabled_at is not null
 )
 select d.rule_id,d.registration_id,d.phone,d.recipient_key,d.due_at,d.audience from due d
 where d.due_at between greatest(d.enabled_at,p_now-interval '24 hours') and p_now
 and p_now < ((date '2027-03-12' + time '00:00') at time zone 'America/Sao_Paulo')
 and not exists (select 1 from public.forjados_message_campaigns c where c.automatic_rule_id=d.rule_id and
   (c.automatic_recipient_key=d.recipient_key or c.automatic_registration_id=d.registration_id))
 and (select count(*) from public.forjados_message_campaigns c where c.automatic_rule_id=d.rule_id)<500
 order by d.due_at,d.rule_id,d.registration_id;
$$;
revoke all on function public.forjados_event_candidates(timestamptz) from public,anon,authenticated;
grant execute on function public.forjados_event_candidates(timestamptz) to service_role;

create function public.forjados_event_rules_list()
returns jsonb language sql stable security invoker set search_path=''
as $$
 select coalesce(jsonb_agg(to_jsonb(x) order by x.position),'[]'::jsonb) from (
   select f.id,f.title,f.body,f.offset_days,f.enabled_at,f.revision,
     case f.id when 'registration' then 1 when 'payment_confirmed' then 2 when 'payment_pending' then 3 when 'documents_pending' then 4 when 'event_guidance' then 5 else 6 end position,
     (select count(*) from public.forjados_message_campaigns c where c.automatic_rule_id=f.id) as reserved,
     (select count(*) from public.forjados_message_campaigns c join public.forjados_message_deliveries d on d.campaign_id=c.id where c.automatic_rule_id=f.id and d.state='sent') as sent
   from public.forjados_event_rules f
 ) x;
$$;
revoke all on function public.forjados_event_rules_list() from public,anon,authenticated;
grant execute on function public.forjados_event_rules_list() to service_role;

create function public.forjados_event_rule_save(p_id text,p_revision uuid,p_body text,p_offset integer,p_enabled boolean,p_admin uuid)
returns boolean language plpgsql security invoker set search_path=''
as $$
begin
 update public.forjados_event_rules set
 body=btrim(p_body),offset_days=p_offset,
 enabled_at=case when not p_enabled then null when enabled_at is null or body<>btrim(p_body) or offset_days<>p_offset then now() else enabled_at end,
 enabled_by=case when p_enabled then p_admin else null end,
 revision=gen_random_uuid(),updated_at=now()
 where id=p_id and revision=p_revision;
 return found;
end;
$$;
revoke all on function public.forjados_event_rule_save(text,uuid,text,integer,boolean,uuid) from public,anon,authenticated;
grant execute on function public.forjados_event_rule_save(text,uuid,text,integer,boolean,uuid) to service_role;

-- Preserve precisely the existing manual scheduler. The public worker RPC name is unchanged.
alter function public.forjados_schedule_claim() rename to forjados_schedule_claim_manual_v1;
revoke all on function public.forjados_schedule_claim_manual_v1() from public,anon,authenticated;
grant execute on function public.forjados_schedule_claim_manual_v1() to service_role;
create function public.forjados_schedule_claim()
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
   values('Automático · '||rule_row.title,rule_row.body,candidate.audience,candidate.due_at,'running',now(),rule_row.enabled_by,
     candidate.rule_id,candidate.recipient_key,candidate.registration_id)
   on conflict do nothing returning id into cid;
  if cid is null then return null; end if;
  insert into public.forjados_message_deliveries(campaign_id,registration_id,recipient_key,state,claimed_at)
    values(cid,candidate.registration_id,candidate.recipient_key,'dispatching',now()) returning id into did;
  return jsonb_build_object('id',did,'campaignId',cid,'body',rule_row.body,'test',false,'phone',candidate.phone);
end;
$$;
revoke all on function public.forjados_schedule_claim() from public,anon,authenticated;
grant execute on function public.forjados_schedule_claim() to service_role;
