-- No registration is deleted by this migration. Deletion requires an authenticated
-- administrator and a later, explicitly confirmed request through the Edge Function.
create table public.registration_deletion_jobs (
  registration_id uuid primary key,
  requested_by uuid not null,
  files jsonb not null check (jsonb_typeof(files) = 'array'),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
alter table public.registration_deletion_jobs enable row level security;
revoke all on public.registration_deletion_jobs from public, anon, authenticated;
grant select, insert, update on public.registration_deletion_jobs to service_role;
grant select, delete on public.site_payment_order_items to service_role;

create or replace function public.admin_delete_registration(p_registration_id uuid, p_admin_id uuid)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  registration public.inscritos%rowtype;
  stored_files jsonb;
begin
  if not exists (select 1 from public.site_admins where user_id = p_admin_id) then
    raise exception using errcode = '42501', message = 'NOT_SITE_ADMIN';
  end if;

  select * into registration from public.inscritos
    where id = p_registration_id for update;
  if not found then
    if exists (select 1 from public.registration_deletion_jobs where registration_id = p_registration_id) then
      return jsonb_build_object('deleted', true, 'registration_id', p_registration_id);
    end if;
    raise exception 'REGISTRATION_NOT_FOUND';
  end if;

  -- Refuse incomplete metadata instead of silently leaving unknown private files.
  if exists (
    select 1 from (values
      ('foto', registration.foto_url),
      ('comprovante', registration.comprovante_url),
      ('autorizacao', registration.autorizacao_menor_url)
    ) as ref(kind, url)
    where coalesce(ref.url, '') <> '' and not exists (
      select 1 from public.registration_file_tokens token
      where token.registration_id = p_registration_id
        and token.file_kind = ref.kind
        and right(ref.url, length(token.token)) = token.token
    )
  ) then
    raise exception 'ATTACHMENT_METADATA_MISSING';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object('bucket_id', f.bucket_id, 'object_name', f.object_name)), '[]'::jsonb)
  into stored_files
  from (
    select distinct token.bucket_id, token.object_name
    from public.registration_file_tokens token
    where token.registration_id = p_registration_id
      and token.bucket_id in ('fotos', 'comprovantes', 'autorizacoes')
      -- Preserve any object still referenced by a different registration.
      and not exists (
        select 1 from public.registration_file_tokens other
        where other.bucket_id = token.bucket_id and other.object_name = token.object_name
          and other.registration_id is distinct from p_registration_id
      )
  ) f;

  insert into public.registration_deletion_jobs (registration_id, requested_by, files)
    values (p_registration_id, p_admin_id, stored_files);

  -- Preserve historical financial orders; remove only this registration's links.
  delete from public.site_payment_order_items where inscrito_id = p_registration_id;
  -- The existing FK cascades this deletion to registration_file_tokens, invalidating
  -- file links immediately. Private objects are then removed through Storage API.
  delete from public.inscritos where id = p_registration_id;
  return jsonb_build_object('deleted', true, 'registration_id', p_registration_id);
end;
$$;
revoke all on function public.admin_delete_registration(uuid, uuid) from public, anon, authenticated;
grant execute on function public.admin_delete_registration(uuid, uuid) to service_role;
