-- Run as database owner; all synthetic attempts are rolled back.
begin;
do $$
declare h text := repeat('a',64); result boolean; i int;
begin
  if has_table_privilege('anon','public.inscritos','SELECT') or has_table_privilege('anon','public.inscritos','INSERT') then
    raise exception 'Anonymous role must not read or insert registrations';
  end if;
  if not has_column_privilege('authenticated','public.inscritos','pagamento_status','UPDATE')
    or not has_column_privilege('authenticated','public.inscritos','observacao_admin','UPDATE')
    or has_column_privilege('authenticated','public.inscritos','cpf','UPDATE')
    or has_column_privilege('authenticated','public.inscritos','foto_url','UPDATE')
    or has_column_privilege('authenticated','public.inscritos','categoria','UPDATE')
    or has_table_privilege('authenticated','public.inscritos','DELETE') then
    raise exception 'Browser updates must be limited to status and notes';
  end if;
  if has_function_privilege('anon','public.registration_reserve_attempt(text)','EXECUTE')
    or has_function_privilege('authenticated','public.registration_reserve_attempt(text)','EXECUTE') then
    raise exception 'Only service role may reserve submission attempts';
  end if;
  if exists(select 1 from public.registration_submission_attempts where ip_hash=h) then raise exception 'Fixture collision'; end if;
  for i in 1..8 loop
    if not public.registration_reserve_attempt(h) then raise exception 'Expected reserved attempt %',i; end if;
  end loop;
  if public.registration_reserve_attempt(h) then raise exception 'Ninth attempt must be blocked'; end if;
  if public.registration_reserve_attempt('invalid') then raise exception 'Malformed identifier must be blocked'; end if;
end $$;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"00000000-0000-4000-8000-000000000e01","role":"authenticated","user_metadata":{"role":"admin"}}',true);
do $$ begin
  if exists(select 1 from public.inscritos) then raise exception 'Non-admin must not see registrations'; end if;
end $$;
rollback;
select 'passed_and_rolled_back' as security_test,
(count(*) filter (where ip_hash=repeat('a',64))) as remaining_fixtures from public.registration_submission_attempts;
