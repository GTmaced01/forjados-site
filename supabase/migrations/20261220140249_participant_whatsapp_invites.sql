-- The existing inscritos RLS requires an active admin session with MFA.
alter table public.inscritos
  add column whatsapp_aberto_em timestamptz,
  add column whatsapp_confirmado_em timestamptz,
  add constraint whatsapp_participante_only check (
    categoria = 'participante' or (whatsapp_aberto_em is null and whatsapp_confirmado_em is null)
  );

create table public.participant_group_settings (
  id smallint primary key check (id = 1),
  invite_url text check (invite_url ~ '^https://chat[.]whatsapp[.]com/[A-Za-z0-9_-]{16,64}$'),
  enabled boolean not null default false,
  revision uuid not null default gen_random_uuid(),
  check (not enabled or invite_url is not null)
);
insert into public.participant_group_settings(id) values (1);

-- Never return the group URL or these bearer tokens in registration lists/backups.
create table public.participant_group_invites (
  registration_id uuid primary key references public.inscritos(id) on delete cascade,
  ticket uuid unique not null default gen_random_uuid(),
  revision uuid not null,
  expires_at timestamptz not null
);
alter table public.participant_group_settings enable row level security;
alter table public.participant_group_invites enable row level security;
revoke all on public.participant_group_settings, public.participant_group_invites from public, anon, authenticated;
grant select, update on public.participant_group_settings to service_role;
grant select, insert, update on public.participant_group_invites to service_role;

create function public.issue_participant_invite(p_id uuid)
returns uuid language sql security invoker set search_path = '' as $$
  insert into public.participant_group_invites as old (registration_id,revision,expires_at)
  select i.id,s.revision,now()+interval '14 days'
    from public.inscritos i cross join public.participant_group_settings s
   where i.id=p_id and i.categoria='participante' and s.enabled
  on conflict (registration_id) do update set
    ticket=case when old.revision=excluded.revision and old.expires_at>now()
             then old.ticket else excluded.ticket end,
    revision=excluded.revision, expires_at=excluded.expires_at
  returning ticket
$$;

create function public.open_participant_invite(p_ticket uuid)
returns text language sql security invoker set search_path = '' as $$
  update public.inscritos i set whatsapp_aberto_em=coalesce(i.whatsapp_aberto_em,now())
    from public.participant_group_invites t join public.participant_group_settings s on s.revision=t.revision
   where t.ticket=p_ticket and t.expires_at>now() and s.enabled
     and i.id=t.registration_id and i.categoria='participante'
  returning s.invite_url
$$;
revoke all on function public.issue_participant_invite(uuid),public.open_participant_invite(uuid) from public,anon,authenticated;
grant execute on function public.issue_participant_invite(uuid),public.open_participant_invite(uuid) to service_role;
