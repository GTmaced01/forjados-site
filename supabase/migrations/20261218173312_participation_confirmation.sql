-- First-edition team participation is independent of payment and registration.
alter table public.inscritos
  add column participacao_status text check (participacao_status in ('sim','nao','indefinido')),
  add column participacao_atualizada_em timestamptz,
  add column participacao_origem text check (participacao_origem in ('ficha','confirmacao')),
  add constraint inscritos_participacao_consistente check (
    (participacao_status is null and participacao_atualizada_em is null and participacao_origem is null)
    or (categoria='equipe' and participacao_status is not null and participacao_atualizada_em is not null and participacao_origem is not null)
  );
create index inscritos_participacao_status_idx on public.inscritos(participacao_status) where categoria='equipe';

create table public.participation_settings (
  id integer primary key check (id=1),
  deadline date not null check (deadline between date '2020-01-01' and date '2100-12-31')
);
insert into public.participation_settings(id,deadline) values (1,date '2027-03-05');
alter table public.participation_settings enable row level security;
revoke all on public.participation_settings from public,anon,authenticated;
grant select on public.participation_settings to anon,authenticated;
grant select,update on public.participation_settings to service_role;
create policy participation_settings_public_read on public.participation_settings for select to anon,authenticated using (id=1);

-- Temporary lookup tickets. These are NOT evidence of identity; a CPF is only an identifier.
create table public.participation_challenges (
  id uuid primary key,
  registration_id uuid references public.inscritos(id) on delete cascade,
  ip_hash text not null check (ip_hash ~ '^[a-f0-9]{64}$'),
  identity_hash text not null check (identity_hash ~ '^[a-f0-9]{64}$'),
  token_hash text check (token_hash ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now()+interval '10 minutes',
  observed_version timestamptz,
  consumed_at timestamptz
);
alter table public.participation_challenges enable row level security;
revoke all on public.participation_challenges from public,anon,authenticated;
grant select,insert,update,delete on public.participation_challenges to service_role;
create index participation_challenges_created_idx on public.participation_challenges(created_at);
create index participation_challenges_reg_idx on public.participation_challenges(registration_id,created_at);
create index participation_challenges_identity_idx on public.participation_challenges(identity_hash,created_at);
create index participation_challenges_ip_idx on public.participation_challenges(ip_hash,created_at);

-- Internal history, deleted with the registration. No raw IPs, CPF or lookup tokens.
create table public.participation_history (
  id uuid primary key default gen_random_uuid(),
  registration_id uuid not null references public.inscritos(id) on delete cascade,
  previous_status text check (previous_status in ('sim','nao','indefinido')),
  new_status text not null check (new_status in ('sim','nao','indefinido')),
  source text not null check(source in ('ficha','confirmacao')),
  ip_hash text check (ip_hash ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now()
);
alter table public.participation_history enable row level security;
revoke all on public.participation_history from public,anon,authenticated;
grant select,insert on public.participation_history to service_role;
create index participation_history_registration_idx on public.participation_history(registration_id,created_at desc);
create function public.participation_history_on_insert() returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if new.participacao_status is not null then
    insert into public.participation_history(registration_id,new_status,source,created_at)
      values(new.id,new.participacao_status,'ficha',new.participacao_atualizada_em);
  end if;
  return new;
end;
$$;
revoke all on function public.participation_history_on_insert() from public,anon,authenticated;
grant execute on function public.participation_history_on_insert() to service_role;
create trigger inscritos_participacao_insert after insert on public.inscritos for each row execute function public.participation_history_on_insert();

create function public.participation_begin(p_id uuid,p_cpf text,p_token_hash text,p_ip_hash text,p_identity_hash text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare rid uuid; answer text; version timestamptz; matches integer;
begin
  if p_id is null or p_cpf is null or p_cpf !~ '^[0-9]{11}$'
    or p_token_hash is null or p_token_hash !~ '^[a-f0-9]{64}$'
    or p_ip_hash is null or p_ip_hash !~ '^[a-f0-9]{64}$'
    or p_identity_hash is null or p_identity_hash !~ '^[a-f0-9]{64}$' then return jsonb_build_object('accepted',false); end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('forjados_participation_begin',0));
  delete from public.participation_challenges where created_at < now()-interval '1 day';
  if (select count(*) from public.participation_challenges where created_at>=now()-interval '10 minutes')>=300
    or (select count(*) from public.participation_challenges where ip_hash=p_ip_hash and created_at>=now()-interval '1 hour')>=12
    or (select count(*) from public.participation_challenges where identity_hash=p_identity_hash and created_at>=now()-interval '1 hour')>=5 then
    return jsonb_build_object('accepted',false);
  end if;
  select count(*) into matches from public.inscritos i where i.categoria='equipe' and regexp_replace(i.cpf,'[^0-9]','','g')=p_cpf;
  if matches=1 then
    select i.id,i.participacao_status,i.participacao_atualizada_em into rid,answer,version
    from public.inscritos i where i.categoria='equipe' and regexp_replace(i.cpf,'[^0-9]','','g')=p_cpf;
  end if;
  -- Include unsuccessful lookups in limits; never return registration ID or other personal fields.
  insert into public.participation_challenges(id,registration_id,ip_hash,identity_hash,token_hash,observed_version)
    values(p_id,rid,p_ip_hash,p_identity_hash,case when rid is null then null else p_token_hash end,version);
  return jsonb_build_object('accepted',true,'found',rid is not null,'answer',answer);
end;
$$;

create function public.participation_save(p_id uuid,p_token_hash text,p_answer text,p_ip_hash text)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare c public.participation_challenges%rowtype; prior text; updated timestamptz;
begin
  if p_answer is null or p_answer not in ('sim','nao') or p_token_hash is null or p_token_hash !~ '^[a-f0-9]{64}$'
    or p_ip_hash is null or p_ip_hash !~ '^[a-f0-9]{64}$' then return jsonb_build_object('ok',false); end if;
  select * into c from public.participation_challenges where id=p_id for update;
  if not found or c.registration_id is null or c.consumed_at is not null or c.expires_at<=now()
    or c.token_hash is distinct from p_token_hash then return jsonb_build_object('ok',false); end if;
  update public.participation_challenges set consumed_at=now(),token_hash=null where id=p_id;
  select participacao_status into prior from public.inscritos where id=c.registration_id and categoria='equipe'
    and participacao_atualizada_em is not distinct from c.observed_version for update;
  if not found then return jsonb_build_object('ok',false,'conflict',true); end if;
  update public.inscritos set participacao_status=p_answer,participacao_atualizada_em=clock_timestamp(),participacao_origem='confirmacao'
    where id=c.registration_id returning participacao_atualizada_em into updated;
  insert into public.participation_history(registration_id,previous_status,new_status,source,ip_hash,created_at)
    values(c.registration_id,prior,p_answer,'confirmacao',p_ip_hash,updated);
  return jsonb_build_object('ok',true,'answer',p_answer,'updated_at',updated);
end;
$$;
revoke all on function public.participation_begin(uuid,text,text,text,text), public.participation_save(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.participation_begin(uuid,text,text,text,text), public.participation_save(uuid,text,text,text) to service_role;
