create table public.forjados_message_campaigns (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 100),
  body text not null check (char_length(body) between 1 and 1200),
  audience text not null check (audience in ('test','participants','paid','pending')),
  scheduled_at timestamptz not null,
  state text not null default 'scheduled' check (state in ('scheduled','running','finished','cancelled','expired','needs_review')),
  created_by uuid not null,
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz
);
create index forjados_message_campaign_due on public.forjados_message_campaigns(state,scheduled_at);
create table public.forjados_message_deliveries (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.forjados_message_campaigns(id) on delete cascade,
  registration_id uuid references public.inscritos(id) on delete set null,
  recipient_key text not null,
  state text not null default 'pending' check (state in ('pending','dispatching','sent','skipped','uncertain','cancelled')),
  claimed_at timestamptz,
  finished_at timestamptz,
  reason text,
  message_id text,
  unique(campaign_id,recipient_key)
);
create index forjados_message_delivery_queue on public.forjados_message_deliveries(campaign_id,state);
alter table public.forjados_message_campaigns enable row level security;
alter table public.forjados_message_deliveries enable row level security;
revoke all on public.forjados_message_campaigns,public.forjados_message_deliveries from public,anon,authenticated;
grant select,insert,update on public.forjados_message_campaigns,public.forjados_message_deliveries to service_role;

create function public.forjados_schedule_recipients(p_audience text)
returns table(registration_id uuid,phone text,recipient_key text)
language sql stable security invoker set search_path=''
as $$
  with digits as (
    select id, regexp_replace(coalesce(telefone,''),'[^0-9]','','g') n
    from public.inscritos
    where categoria='participante' and aceitou_politica is true and coalesce(pagamento_status,'pendente')<>'cancelado'
       and (p_audience='participants' or (p_audience='paid' and pagamento_status in ('pago','approved'))
         or (p_audience='pending' and coalesce(pagamento_status,'pendente') not in ('pago','approved','cancelado')))
  ), normalized as (
    select id,case when length(n) in (10,11) then '55'||n when length(n) in (12,13) and left(n,2)='55' then n else '' end pn
    from digits
  )
  select distinct on (pn) id,pn,encode(sha256(convert_to(pn,'UTF8')),'hex')
  from normalized where pn ~ '^55[1-9][0-9]{9,10}$' order by pn,id
$$;
revoke all on function public.forjados_schedule_recipients(text) from public,anon,authenticated;
grant execute on function public.forjados_schedule_recipients(text) to service_role;

create function public.forjados_schedule_list()
returns jsonb language sql stable security invoker set search_path=''
as $$
 select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc),'[]'::jsonb)
 from (
   select c.id,c.title,c.body,c.audience,c.scheduled_at,c.state,c.created_at,c.started_at,c.finished_at,
      (select jsonb_build_object('total',count(*),
        'pending',count(*) filter(where state='pending'),
        'dispatching',count(*) filter(where state='dispatching'),
        'sent',count(*) filter(where state='sent'),
        'skipped',count(*) filter(where state='skipped'),
        'uncertain',count(*) filter(where state='uncertain'),
        'cancelled',count(*) filter(where state='cancelled'))
       from public.forjados_message_deliveries d where d.campaign_id=c.id) counts
   from public.forjados_message_campaigns c order by created_at desc limit 50
 ) x
$$;
revoke all on function public.forjados_schedule_list() from public,anon,authenticated;
grant execute on function public.forjados_schedule_list() to service_role;

create function public.forjados_schedule_cancel(p_id uuid)
returns boolean language plpgsql security invoker set search_path=''
as $$
begin
  update public.forjados_message_campaigns set state='cancelled',finished_at=now() where id=p_id and state in ('scheduled','running','needs_review');
  if not found then return false; end if;
  update public.forjados_message_deliveries set state='cancelled',finished_at=now(),reason='cancelled_by_admin'
    where campaign_id=p_id and state='pending';
  return true;
end
$$;
revoke all on function public.forjados_schedule_cancel(uuid) from public,anon,authenticated;
grant execute on function public.forjados_schedule_cancel(uuid) to service_role;

create function public.forjados_schedule_claim()
returns jsonb language plpgsql security invoker set search_path=''
as $$
declare c public.forjados_message_campaigns%rowtype; d public.forjados_message_deliveries%rowtype; dest text;
begin
  update public.forjados_message_deliveries set state='uncertain',finished_at=now(),reason='confirmation_timeout'
    where state='dispatching' and claimed_at < now()-interval '10 minutes';
  update public.forjados_message_deliveries d0 set state='cancelled',finished_at=now(),reason='expired'
    from public.forjados_message_campaigns c0 where c0.id=d0.campaign_id and c0.state='running'
      and c0.scheduled_at<now()-interval '24 hours' and d0.state='pending';
  update public.forjados_message_campaigns set state='expired',finished_at=now()
    where state in ('scheduled','running') and scheduled_at<now()-interval '24 hours';
  update public.forjados_message_campaigns c0 set state='finished',finished_at=now()
    where c0.state='running' and not exists(select 1 from public.forjados_message_deliveries d0 where d0.campaign_id=c0.id and d0.state in ('pending','dispatching'));
  select * into c from public.forjados_message_campaigns c0
    where c0.scheduled_at<=now() and c0.scheduled_at>=now()-interval '24 hours' and
      (c0.state='scheduled' or (c0.state='running' and exists(select 1 from public.forjados_message_deliveries d0 where d0.campaign_id=c0.id and d0.state='pending')))
    order by c0.scheduled_at,c0.id for update skip locked limit 1;
  if not found then return null; end if;
  if c.state='scheduled' then
    if c.audience='test' then
      insert into public.forjados_message_deliveries(campaign_id,recipient_key) values(c.id,'test');
    else
      if (select count(*) from public.forjados_schedule_recipients(c.audience))>500 then
        update public.forjados_message_campaigns set state='needs_review' where id=c.id;
        return null;
      end if;
      insert into public.forjados_message_deliveries(campaign_id,registration_id,recipient_key)
        select c.id,r.registration_id,r.recipient_key from public.forjados_schedule_recipients(c.audience) r;
    end if;
    update public.forjados_message_campaigns set state='running',started_at=now() where id=c.id;
  end if;
  select * into d from public.forjados_message_deliveries d0 where d0.campaign_id=c.id and d0.state='pending'
    order by d0.id for update skip locked limit 1;
  if not found then
    update public.forjados_message_campaigns set state='finished',finished_at=now() where id=c.id
      and not exists(select 1 from public.forjados_message_deliveries d0 where d0.campaign_id=c.id and d0.state in ('pending','dispatching'));
    return null;
  end if;
  if c.audience<>'test' then
    select r.phone into dest from public.forjados_schedule_recipients(c.audience) r
      where r.registration_id=d.registration_id and r.recipient_key=d.recipient_key;
    if not found then
      update public.forjados_message_deliveries set state='skipped',finished_at=now(),reason='no_longer_eligible' where id=d.id;
      return null;
    end if;
  end if;
  update public.forjados_message_deliveries set state='dispatching',claimed_at=now() where id=d.id;
  return jsonb_build_object('id',d.id,'campaignId',c.id,'body',c.body,'test',c.audience='test','phone',dest);
end
$$;
revoke all on function public.forjados_schedule_claim() from public,anon,authenticated;
grant execute on function public.forjados_schedule_claim() to service_role;
