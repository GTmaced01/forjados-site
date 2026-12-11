-- Run as the database owner. Everything, including pg_net trigger requests,
-- is rolled back; this test never calls Storage or sends a notification.
begin;
insert into public.inscritos (id,nome,cpf,telefone,email,foto_url)
values
 ('00000000-0000-4000-8000-000000000b01','TESTE SQL A','00000000001','000','backup-test-a@example.invalid',
  'https://oxdskhrbfslrjakutoye.supabase.co/functions/v1/registration-file?token=' || repeat('b',64)),
 ('00000000-0000-4000-8000-000000000b02','TESTE SQL B','00000000002','000','backup-test-b@example.invalid',
  'https://oxdskhrbfslrjakutoye.supabase.co/functions/v1/registration-file?token=' || repeat('c',64)),
 ('00000000-0000-4000-8000-000000000b03','TESTE SQL C','00000000003','000','backup-test-c@example.invalid','missing-reference');
insert into public.registration_file_tokens (token,registration_id,bucket_id,object_name,file_kind)
values
 (repeat('b',64),'00000000-0000-4000-8000-000000000b01','fotos','sql-test-shared.jpg','foto'),
 (repeat('c',64),'00000000-0000-4000-8000-000000000b02','fotos','sql-test-second.jpg','foto');
insert into public.site_payment_orders (id,access_hash,categoria,quantity,unit_cents,total_cents)
values ('00000000-0000-4000-8000-000000000b04',repeat('f',64),'participante',1,18000,18000);
insert into public.site_payment_order_items (order_id,inscrito_id)
values ('00000000-0000-4000-8000-000000000b04','00000000-0000-4000-8000-000000000b01');

set local role service_role;
do $$
declare
  admin_id uuid;
  rejected boolean := false;
begin
  select user_id into strict admin_id from public.site_admins limit 1;
  if has_function_privilege('anon','public.admin_delete_registration(uuid,uuid)','EXECUTE')
     or has_function_privilege('authenticated','public.admin_delete_registration(uuid,uuid)','EXECUTE') then
    raise exception 'RPC must be unavailable to public roles';
  end if;
  begin
    perform public.admin_delete_registration('00000000-0000-4000-8000-000000000b01','00000000-0000-4000-8000-000000000b99');
  exception when insufficient_privilege then rejected := true;
  end;
  if not rejected then raise exception 'Non-admin must be refused'; end if;

  perform public.admin_delete_registration('00000000-0000-4000-8000-000000000b01',admin_id);
  if exists(select 1 from public.inscritos where id='00000000-0000-4000-8000-000000000b01')
    or exists(select 1 from public.registration_file_tokens where registration_id='00000000-0000-4000-8000-000000000b01')
    or exists(select 1 from public.site_payment_order_items where inscrito_id='00000000-0000-4000-8000-000000000b01') then
    raise exception 'Registration, tokens and order links must be removed atomically';
  end if;
  if not exists(select 1 from public.site_payment_orders where id='00000000-0000-4000-8000-000000000b04') then
    raise exception 'Historical financial order must be preserved';
  end if;
  if (select jsonb_array_length(files) from public.registration_deletion_jobs where registration_id='00000000-0000-4000-8000-000000000b01') <> 1 then
    raise exception 'Cleanup must be queued for the registration object';
  end if;
  perform public.admin_delete_registration('00000000-0000-4000-8000-000000000b01',admin_id);
  perform public.admin_delete_registration('00000000-0000-4000-8000-000000000b02',admin_id);
  if (select jsonb_array_length(files) from public.registration_deletion_jobs where registration_id='00000000-0000-4000-8000-000000000b02') <> 1 then
    raise exception 'Last reference must enqueue object cleanup';
  end if;

  rejected := false;
  begin
    perform public.admin_delete_registration('00000000-0000-4000-8000-000000000b03',admin_id);
  exception when others then
    if sqlerrm not like '%ATTACHMENT_METADATA_MISSING%' then raise; end if;
    rejected := true;
  end;
  if not rejected or not exists(select 1 from public.inscritos where id='00000000-0000-4000-8000-000000000b03') then
    raise exception 'Missing metadata must prevent the deletion';
  end if;
end;
$$;
rollback;
select 'passed_and_rolled_back' as deletion_test,
  (select count(*) from public.inscritos where id in
   ('00000000-0000-4000-8000-000000000b01','00000000-0000-4000-8000-000000000b02','00000000-0000-4000-8000-000000000b03')) as remaining_fixtures;
