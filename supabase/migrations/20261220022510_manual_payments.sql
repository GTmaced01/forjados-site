-- The checkout is opt-in. The existing registration remains usable without it.
create table public.manual_payment_settings (
  id int primary key check (id=1),
  enabled boolean not null default false,
  pix text not null default '' check(length(pix)<=77),
  recipient text not null default '' check(length(recipient)<=100),
  city text not null default '' check(length(city)<=60),
  equipe int not null default 8990 check(equipe between 1 and 99999999),
  participante int not null default 17990 check(participante between 1 and 99999999),
  equipe_link text not null default '',
  participante_link text not null default '',
  installments text not null default 'Confira as condições de parcelamento no link de pagamento.' check(length(installments)<=180),
  revision uuid not null default gen_random_uuid(),
  check (not enabled or (pix<>'' and recipient<>'' and city<>'')),
  check (equipe_link='' or equipe_link ~ '^https://[^[:space:]]+$'),
  check (participante_link='' or participante_link ~ '^https://[^[:space:]]+$')
);
insert into public.manual_payment_settings(id) values(1);
alter table public.manual_payment_settings enable row level security;
revoke all on public.manual_payment_settings from public,anon,authenticated;
grant select,update on public.manual_payment_settings to authenticated;
grant select,update on public.manual_payment_settings to service_role;
create policy manual_admin on public.manual_payment_settings for all to authenticated
 using ((select private.is_site_admin()) and (select private.site_admin_active_session()))
 with check ((select private.is_site_admin()) and (select private.site_admin_active_session()));

create table public.manual_payment_history (
 id bigint generated always as identity primary key,
 registration_id uuid not null references public.inscritos(id) on delete cascade,
 created_at timestamptz not null default now(),
 actor uuid,
 previous_status text,
 status text not null,
 receipt text,
 amount int
);
create index manual_payment_history_reg on public.manual_payment_history(registration_id,id desc);
alter table public.manual_payment_history enable row level security;
revoke all on public.manual_payment_history from public,anon,authenticated;
grant select on public.manual_payment_history to authenticated;
create policy manual_admin_read on public.manual_payment_history for select to authenticated
 using ((select private.is_site_admin()) and (select private.site_admin_active_session()));

-- Only the trigger can append history. Never expose INSERT to the browser.
create function private.audit_payment_change() returns trigger language plpgsql security definer set search_path='' as $$
declare amount_due int;
begin
  if new.pagamento_status is distinct from old.pagamento_status then
    if new.pagamento_status='em_analise' and (new.comprovante_url is null or new.comprovante_url is not distinct from old.comprovante_url) then
      raise exception 'Missing receipt';
    end if;
    select case new.categoria when 'equipe' then s.equipe else s.participante end into amount_due from public.manual_payment_settings s;
    if old.pagamento_status='em_analise' then
      select h.amount into amount_due from public.manual_payment_history h where h.registration_id=new.id order by h.id desc limit 1;
    end if;
    insert into public.manual_payment_history(registration_id,actor,previous_status,status,receipt,amount)
      values (new.id,auth.uid(),old.pagamento_status,new.pagamento_status,new.comprovante_url,amount_due);
  end if;
  return new;
end; $$;
revoke all on function private.audit_payment_change() from public,anon,authenticated;
create trigger audit_payment_change after update of pagamento_status on public.inscritos
for each row execute function private.audit_payment_change();

create table public.manual_payment_tickets (
 token_hash text primary key,
 ip_hash text not null,
 identity_hash text not null,
 registration_id uuid references public.inscritos(id) on delete cascade,
 revision uuid not null,
 created_at timestamptz not null default now(),
 consumed boolean not null default false
);
alter table public.manual_payment_tickets enable row level security;
revoke all on public.manual_payment_tickets from public,anon,authenticated;
grant select,insert,update,delete on public.manual_payment_tickets to service_role;
create index manual_ticket_time on public.manual_payment_tickets(created_at);
create index manual_ticket_reg on public.manual_payment_tickets(registration_id);

create function public.manual_payment_lookup(p_cpf text,p_recent uuid,p_token text,p_ip text,p_identity text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare r record; s public.manual_payment_settings%rowtype; state text;
begin
 select * into strict s from public.manual_payment_settings where id=1;
 if not s.enabled then return jsonb_build_object('status','disabled'); end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('manual_payments',0));
 delete from public.manual_payment_tickets where created_at<now()-interval '1 hour';
 if (select count(*) from public.manual_payment_tickets where created_at>now()-interval '10 minutes')>=500
 or (select count(*) from public.manual_payment_tickets where ip_hash=p_ip)>=24
 or (select count(*) from public.manual_payment_tickets where identity_hash=p_identity)>=8 then
   return jsonb_build_object('status','limited');
 end if;
 select id,categoria,pagamento_status into r from public.inscritos
 where (p_recent is null and regexp_replace(cpf,'[^0-9]','','g')=p_cpf)
 or (id=p_recent and created_at>now()-interval '20 minutes');
 state:=case when r.id is null then 'missing'
   when r.pagamento_status in ('pago','approved') then 'pago'
   when r.pagamento_status='em_analise' then 'em_analise'
   when exists(select 1 from public.site_payment_order_items where inscrito_id=r.id and active) then 'blocked'
   when r.pagamento_status in ('pendente','recusado') then r.pagamento_status else 'blocked' end;
 insert into public.manual_payment_tickets(token_hash,ip_hash,identity_hash,registration_id,revision)
 values(p_token,p_ip,p_identity,case when state in ('pendente','recusado') then r.id end,s.revision);
 if state not in ('pendente','recusado') then return jsonb_build_object('status',state); end if;
 return jsonb_build_object('status',state,'category',r.categoria,'pix',s.pix,'recipient',s.recipient,'city',s.city,
 'cents',case r.categoria when 'equipe' then s.equipe else s.participante end,
 'link',case r.categoria when 'equipe' then s.equipe_link else s.participante_link end,'installments',s.installments);
end; $$;

create function public.manual_payment_attach(p_hash text,p_path text,p_token text,p_base text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare rid uuid; current_revision uuid;
begin
 select revision into current_revision from public.manual_payment_settings where id=1 and enabled for share;
 update public.manual_payment_tickets set consumed=true where token_hash=p_hash and not consumed
   and revision=current_revision and created_at>now()-interval '30 minutes' returning registration_id into rid;
 if rid is null then return false; end if;
 perform 1 from public.inscritos where id=rid and pagamento_status in ('pendente','recusado') for update;
 if not found or exists(select 1 from public.site_payment_order_items where inscrito_id=rid and active) then return false; end if;
 insert into public.registration_file_tokens(token,registration_id,bucket_id,object_name,file_kind)
   values(p_token,rid,'comprovantes',p_path,'comprovante');
 update public.inscritos set pagamento_status='em_analise',comprovante_url=p_base||p_token,
   pagamento_atualizado_em=now(),pagamento_origem='manual' where id=rid;
 update public.manual_payment_tickets set consumed=true where registration_id=rid and not consumed;
 return true;
end; $$;
revoke all on function public.manual_payment_lookup(text,uuid,text,text,text),public.manual_payment_attach(text,text,text,text) from public,anon,authenticated;
grant execute on function public.manual_payment_lookup(text,uuid,text,text,text),public.manual_payment_attach(text,text,text,text) to service_role;

-- Registration forms read only the availability flag, never payment details.
grant select(enabled) on public.manual_payment_settings to anon;
create policy public_availability on public.manual_payment_settings for select to anon using(true);
