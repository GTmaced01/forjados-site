create table public.registration_challenge_uses (
  nonce text primary key check (nonce ~ '^[a-f0-9]{32}$'),
  expires_at timestamptz not null
);
alter table public.registration_challenge_uses enable row level security;
revoke all on public.registration_challenge_uses from public, anon, authenticated;
grant select, insert, delete on public.registration_challenge_uses to service_role;
create index registration_challenge_expiry_idx on public.registration_challenge_uses (expires_at);

create function public.registration_consume_challenge(p_nonce text, p_expires_at timestamptz)
returns boolean
language plpgsql security invoker set search_path = ''
as $$
begin
  if p_nonce is null or p_nonce !~ '^[a-f0-9]{32}$'
    or p_expires_at is null or p_expires_at <= now()
    or p_expires_at > now() + interval '305 seconds' then return false; end if;
  delete from public.registration_challenge_uses where expires_at <= now();
  insert into public.registration_challenge_uses (nonce, expires_at)
    values (p_nonce, p_expires_at) on conflict do nothing;
  return found;
end;
$$;
revoke all on function public.registration_consume_challenge(text, timestamptz) from public, anon, authenticated;
grant execute on function public.registration_consume_challenge(text, timestamptz) to service_role;
