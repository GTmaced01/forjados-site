-- Structured address fields preserve existing free-form address and city.
alter table public.inscritos
  add column cep text check (cep is null or cep ~ '^[0-9]{5}-[0-9]{3}$'),
  add column logradouro text check (logradouro is null or char_length(logradouro)<=120),
  add column numero_endereco text check (numero_endereco is null or char_length(numero_endereco)<=25),
  add column bairro text check (bairro is null or char_length(bairro)<=65),
  add column uf text check (uf is null or uf in ('AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO')),
  add column complemento text check (complemento is null or char_length(complemento)<=80);

-- The trust record is not a bypass: only an existing genuine AAL2/TOTP session
-- can use it. It is inaccessible to public clients.
create table private.site_admin_device_trust (
  session_id uuid primary key references auth.sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  trusted_until timestamptz,
  revoked_at timestamptz
);
alter table private.site_admin_device_trust enable row level security;
revoke all on private.site_admin_device_trust from public, anon, authenticated, service_role;

create function private.site_admin_totp_at(p_user uuid, p_session uuid)
returns timestamptz language sql stable security definer set search_path = '' as $$
  select min(m.created_at)
  from auth.sessions s
  join public.site_admins a on a.user_id = s.user_id
  join auth.mfa_factors f on f.id=s.factor_id and f.user_id=s.user_id and f.status='verified' and f.factor_type='totp'
  join auth.mfa_amr_claims m on m.session_id=s.id and m.authentication_method='totp'
  where s.id=p_session and s.user_id=p_user and s.aal='aal2'
    and (s.not_after is null or s.not_after>now());
$$;
revoke all on function private.site_admin_totp_at(uuid,uuid) from public, anon, authenticated, service_role;

create function private.site_admin_session_deadline(p_user uuid, p_session uuid)
returns timestamptz language sql stable security definer set search_path = '' as $$
  select case when d.revoked_at is not null then null
    when d.trusted_until is not null then least(d.trusted_until, t.mfa_at+interval '30 days')
    else t.mfa_at+interval '12 hours' end
  from (select private.site_admin_totp_at(p_user,p_session) as mfa_at) t
  left join private.site_admin_device_trust d on d.session_id=p_session and d.user_id=p_user
  where t.mfa_at is not null;
$$;
revoke all on function private.site_admin_session_deadline(uuid,uuid) from public, anon, authenticated, service_role;

create function private.site_admin_active_session()
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare sid text := auth.jwt()->>'session_id';
begin
  if auth.jwt()->>'aal' is distinct from 'aal2' or sid is null or sid !~ '^[0-9a-fA-F-]{36}$' then return false; end if;
  return coalesce(private.site_admin_session_deadline(auth.uid(), sid::uuid)>now(),false);
exception when invalid_text_representation then return false;
end;
$$;
revoke all on function private.site_admin_active_session() from public, anon, authenticated, service_role;
grant execute on function private.site_admin_active_session() to authenticated;
create policy site_admin_require_active_session on public.inscritos as restrictive for all to authenticated
using ((select private.site_admin_active_session())) with check ((select private.site_admin_active_session()));

create function public.site_admin_session_control(p_user_id uuid,p_session_id uuid,p_action text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare mfa_at timestamptz; deadline timestamptz; trusted timestamptz;
begin
  mfa_at := private.site_admin_totp_at(p_user_id,p_session_id);
  if mfa_at is null then return jsonb_build_object('active',false); end if;
  if p_action='trust' then
    if mfa_at < now()-interval '5 minutes' then return jsonb_build_object('active',false); end if;
    insert into private.site_admin_device_trust as d(session_id,user_id,trusted_until)
      values(p_session_id,p_user_id,mfa_at+interval '30 days')
      on conflict(session_id) do update set trusted_until=excluded.trusted_until
      where d.revoked_at is null and d.user_id=p_user_id;
  elsif p_action='revoke' then
    insert into private.site_admin_device_trust as d(session_id,user_id,revoked_at)
      values(p_session_id,p_user_id,now())
      on conflict(session_id) do update set revoked_at=now(),trusted_until=null
      where d.user_id=p_user_id;
    return jsonb_build_object('active',false);
  elsif p_action <> 'status' then return jsonb_build_object('active',false);
  end if;
  deadline := private.site_admin_session_deadline(p_user_id,p_session_id);
  select trusted_until into trusted from private.site_admin_device_trust where session_id=p_session_id and user_id=p_user_id and revoked_at is null;
  return jsonb_build_object('active',coalesce(deadline>now(),false),'expires_at',deadline,'trusted_until',trusted);
end;
$$;
revoke all on function public.site_admin_session_control(uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.site_admin_session_control(uuid,uuid,text) to service_role;
