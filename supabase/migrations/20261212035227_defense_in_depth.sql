-- Least privilege: the browser may only update the two fields used by admin.
revoke all on public.inscritos from anon;
revoke insert, update, delete, truncate, references, trigger on public.inscritos from authenticated;
grant select, update (pagamento_status, observacao_admin) on public.inscritos to authenticated;

-- Serialize all checks and reservations to prevent parallel requests from bypassing either limit.
create index if not exists registration_submission_attempts_created_idx on public.registration_submission_attempts(created_at);
create or replace function public.registration_reserve_attempt(p_hash text) returns boolean
language plpgsql security invoker set search_path = '' as $$
begin
  if p_hash is null or p_hash !~ '^[a-f0-9]{64}$' then return false; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('forjados_registration_rate', 905));
  if (select count(*) from public.registration_submission_attempts where created_at >= now() - interval '10 minutes') >= 300 then return false; end if;
  if (select count(*) from public.registration_submission_attempts where ip_hash=p_hash and created_at >= now() - interval '1 hour') >= 8 then return false; end if;
  insert into public.registration_submission_attempts(ip_hash) values(p_hash);
  return true;
end;
$$;
revoke all on function public.registration_reserve_attempt(text) from public, anon, authenticated;
grant execute on function public.registration_reserve_attempt(text) to service_role;
