-- These rules are opt-in, future-only, and reuse the existing local WhatsApp sender.
alter table public.forjados_event_rules drop constraint forjados_event_rules_id_check,
  drop constraint forjados_event_rules_check;
alter table public.forjados_event_rules add constraint forjados_event_rules_id_check
  check (id in ('registration','payment_confirmed','payment_pending','documents_pending','event_guidance','event_countdown','document_alert','document_correction','document_reviewed')),
  add constraint forjados_event_rules_check check (
    (id in ('registration','payment_confirmed','document_alert','document_correction','document_reviewed') and offset_days=0) or
    (id in ('payment_pending','documents_pending','event_guidance','event_countdown') and offset_days between 1 and 30));
insert into public.forjados_event_rules(id,title,body,offset_days) values
('document_alert','Alerta de triagem à organização','⚠️ Uma análise de documento do FORJADOS precisa de conferência. Acesse a seção Conferência de documentos no painel administrativo para verificar as pendências. A leitura automática não comprova autenticidade nem confirma pagamentos.',0),
('document_correction','Documento precisa de correção','Paz! A organização do FORJADOS conferiu sua ficha e identificou um documento que precisa de correção. Entre em contato com nossa equipe para receber as orientações de reenvio pelo site oficial. Por segurança, não envie documentos ou dados pessoais pelo WhatsApp.',0),
('document_reviewed','Conferência humana concluída','Paz! A organização do FORJADOS concluiu a conferência de um documento da sua inscrição. Continue acompanhando as orientações da equipe. Este aviso não confirma o pagamento nem a vaga.',0);

alter table public.forjados_message_campaigns add column automatic_document_review_id uuid
  references public.forjados_document_reviews(id) on delete set null;
alter table public.forjados_message_campaigns drop constraint forjados_message_campaigns_audience_check;
alter table public.forjados_message_campaigns add constraint forjados_message_campaigns_audience_check
  check (audience in ('test','participants','paid','pending') or (audience='organization' and automatic_rule_id is not null and automatic_rule_id='document_alert'));
drop index public.forjados_event_once_phone;
drop index public.forjados_event_once_registration;
create unique index forjados_event_once_phone on public.forjados_message_campaigns(automatic_rule_id,automatic_recipient_key)
  where automatic_rule_id in ('registration','payment_confirmed','payment_pending','documents_pending','event_guidance','event_countdown');
create unique index forjados_event_once_registration on public.forjados_message_campaigns(automatic_rule_id,automatic_registration_id)
  where automatic_rule_id in ('registration','payment_confirmed','payment_pending','documents_pending','event_guidance','event_countdown');
create unique index forjados_document_notice_once on public.forjados_message_campaigns(automatic_rule_id,automatic_document_review_id)
  where automatic_document_review_id is not null;
create index forjados_document_notice_recipient on public.forjados_message_campaigns(automatic_rule_id,automatic_recipient_key,created_at);

-- The legacy event engine must not interpret new zero-day rules as countdowns.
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
       else case when e.pagamento_status in ('pago','approved') then ((date '2027-03-12'-f.offset_days)::timestamp + interval '10 hours') at time zone 'America/Sao_Paulo' end
     end due_at,
     case when f.id in ('payment_confirmed','event_guidance','event_countdown') then 'paid' when f.id='payment_pending' then 'pending' else 'participants' end audience
   from public.forjados_event_rules f cross join eligible e
   where f.enabled_at is not null and f.id in ('registration','payment_confirmed','payment_pending','documents_pending','event_guidance','event_countdown')
 )
 select d.rule_id,d.registration_id,d.phone,d.recipient_key,d.due_at,d.audience from due d
 where d.due_at between greatest(d.enabled_at,p_now-interval '24 hours') and p_now
 and p_now < ((date '2027-03-12' + time '00:00') at time zone 'America/Sao_Paulo')
 and not exists (select 1 from public.forjados_message_campaigns c where c.automatic_rule_id=d.rule_id and
   (c.automatic_recipient_key=d.recipient_key or c.automatic_registration_id=d.registration_id))
 and (select count(*) from public.forjados_message_campaigns c where c.automatic_rule_id=d.rule_id)<500
 order by d.due_at,d.rule_id,d.registration_id;
$$;

-- Current, non-revoked files only. Never send names, document kind, OCR, amounts,
-- or document links in automated notifications. Payer mismatch alone is NOT an alert.
create function public.forjados_document_notice_candidates(p_now timestamptz)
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
   and p_now < ((date '2027-03-12' + time '00:00') at time zone 'America/Sao_Paulo')
   and not exists(select 1 from public.forjados_message_campaigns c where c.automatic_rule_id=d.rule_id and
     (c.automatic_document_review_id=d.review_id or ((c.automatic_recipient_key=d.recipient_key or c.automatic_registration_id=d.registration_id)
       and (c.created_at>=d.due_at or c.created_at>p_now-interval '30 minutes'))))
   and (select count(*) from public.forjados_message_campaigns c where c.automatic_rule_id=d.rule_id)<500
 order by d.due_at,d.rule_id,d.review_id;
$$;
revoke all on function public.forjados_document_notice_candidates(timestamptz) from public,anon,authenticated;
grant execute on function public.forjados_document_notice_candidates(timestamptz) to service_role;

-- Existing manual and event jobs retain priority. The existing worker contract
-- uses test=true to address the configured administrative WhatsApp, without a phone in the job.
alter function public.forjados_schedule_claim() rename to forjados_schedule_claim_events_v1;
revoke all on function public.forjados_schedule_claim_events_v1() from public,anon,authenticated;
grant execute on function public.forjados_schedule_claim_events_v1() to service_role;
create function public.forjados_schedule_claim()
returns jsonb language plpgsql security invoker set search_path=''
as $$
declare existing_job jsonb; candidate record; rule_row public.forjados_event_rules%rowtype; cid uuid; did uuid;
begin
  if not pg_try_advisory_xact_lock(42831672) then return null; end if;
  existing_job := public.forjados_schedule_claim_events_v1();
  if existing_job is not null then return existing_job; end if;
  if not exists(select 1 from public.forjados_event_rules where id in ('document_alert','document_correction','document_reviewed') and enabled_at is not null) then return null; end if;
  select * into candidate from public.forjados_document_notice_candidates(now()) limit 1;
  if not found then return null; end if;
  select * into rule_row from public.forjados_event_rules where id=candidate.rule_id for update;
  -- Re-check current review, current private attachment and eligible phone after locks.
  perform 1 from public.forjados_document_reviews where id=candidate.review_id for share;
  if not found or rule_row.enabled_at is null or not exists(select 1 from public.forjados_document_notice_candidates(now()) a
    where a.rule_id=candidate.rule_id and a.review_id=candidate.review_id and a.recipient_key=candidate.recipient_key) then return null; end if;
  insert into public.forjados_message_campaigns(title,body,audience,scheduled_at,state,started_at,created_by,
     automatic_rule_id,automatic_recipient_key,automatic_registration_id,automatic_document_review_id)
   values('Automático — '||rule_row.title,rule_row.body,candidate.audience,candidate.due_at,'running',now(),rule_row.enabled_by,
     candidate.rule_id,candidate.recipient_key,candidate.registration_id,candidate.review_id)
   on conflict do nothing returning id into cid;
  if cid is null then return null; end if;
  insert into public.forjados_message_deliveries(campaign_id,registration_id,recipient_key,state,claimed_at)
    values(cid,candidate.registration_id,candidate.recipient_key,'dispatching',now()) returning id into did;
  return jsonb_build_object('id',did,'campaignId',cid,'body',rule_row.body,'test',candidate.audience='organization','phone',candidate.phone);
end;
$$;
revoke all on function public.forjados_schedule_claim() from public,anon,authenticated;
grant execute on function public.forjados_schedule_claim() to service_role;
