-- Run as database owner. All fixtures and queued pg_net requests are rolled back.
begin;
insert into public.inscritos (id,nome,cpf,telefone,email,autorizacao_menor_url,autorizacao_pastoral_url)
values
 ('00000000-0000-4000-8000-000000000c01','TESTE PASTORAL A','00000000011','000','pastoral-a@example.invalid',
  'https://oxdskhrbfslrjakutoye.supabase.co/functions/v1/registration-file?token=' || repeat('e',64),
  'https://oxdskhrbfslrjakutoye.supabase.co/functions/v1/registration-file?token=' || repeat('d',64)),
 ('00000000-0000-4000-8000-000000000c02','TESTE PASTORAL B','00000000012','000','pastoral-b@example.invalid',null,'missing-pastoral-reference');
insert into public.registration_file_tokens (token,registration_id,bucket_id,object_name,file_kind)
values
 (repeat('d',64),'00000000-0000-4000-8000-000000000c01','autorizacoes','sql-test-pastoral.pdf','pastoral'),
 (repeat('e',64),'00000000-0000-4000-8000-000000000c01','autorizacoes','sql-test-minor.pdf','autorizacao');
set local role service_role;
do $$
declare
 admin_id uuid;
 rejected boolean := false;
begin
 select user_id into strict admin_id from public.site_admins limit 1;
 perform public.admin_delete_registration('00000000-0000-4000-8000-000000000c01',admin_id);
 if exists(select 1 from public.inscritos where id='00000000-0000-4000-8000-000000000c01')
    or exists(select 1 from public.registration_file_tokens where registration_id='00000000-0000-4000-8000-000000000c01') then
   raise exception 'Deletion must remove the registration and both document tokens';
 end if;
 if (select jsonb_array_length(files) from public.registration_deletion_jobs where registration_id='00000000-0000-4000-8000-000000000c01') <> 2 then
   raise exception 'Both pastoral and minor files must be queued for private Storage cleanup';
 end if;
 begin
   perform public.admin_delete_registration('00000000-0000-4000-8000-000000000c02',admin_id);
 exception when others then
   if sqlerrm not like '%ATTACHMENT_METADATA_MISSING%' then raise; end if;
   rejected := true;
 end;
 if not rejected or not exists(select 1 from public.inscritos where id='00000000-0000-4000-8000-000000000c02') then
   raise exception 'Missing pastoral metadata must prevent deletion';
 end if;
end;
$$;
rollback;
select 'passed_and_rolled_back' as pastoral_deletion_test,
 (select count(*) from public.inscritos where id in
  ('00000000-0000-4000-8000-000000000c01','00000000-0000-4000-8000-000000000c02')) as remaining_fixtures;
