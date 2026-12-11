-- Restored from the applied migration history of FORJADOS Site.
-- Original version: 20260821190809; do not reapply to production.

-- Explicit site administrators. There is currently one Auth user; seed existing users once.
create table if not exists public.site_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table public.site_admins enable row level security;
revoke all on table public.site_admins from public, anon, authenticated;

insert into public.site_admins (user_id)
select id from auth.users
on conflict (user_id) do nothing;

create or replace function public.is_site_admin()
returns boolean
language sql
stable
security definer
set search_path = public, auth
as $$
  select exists (
    select 1
    from public.site_admins a
    where a.user_id = auth.uid()
  );
$$;

revoke all on function public.is_site_admin() from public, anon;
grant execute on function public.is_site_admin() to authenticated, service_role;

-- Replace broad "any authenticated user" policies with explicit admin authorization.
drop policy if exists "Permitir atualizacao para admins autenticados" on public.inscritos;
drop policy if exists "Permitir leitura para admins autenticados" on public.inscritos;
drop policy if exists "Permitir inscricoes publicas" on public.inscritos;
drop policy if exists site_admin_select_inscritos on public.inscritos;
drop policy if exists site_admin_update_inscritos on public.inscritos;
drop policy if exists public_insert_inscritos on public.inscritos;

create policy site_admin_select_inscritos
on public.inscritos
for select
to authenticated
using ((select public.is_site_admin()));

create policy site_admin_update_inscritos
on public.inscritos
for update
to authenticated
using ((select public.is_site_admin()))
with check ((select public.is_site_admin()));

-- Temporary compatibility policy while the public form is moved to the Edge Function.
-- It prevents public callers from setting administrative state during the transition.
create policy public_insert_inscritos
on public.inscritos
for insert
to anon
with check (
  coalesce(pagamento_status, 'pendente') = 'pendente'
  and coalesce(observacao_admin, '') = ''
  and coalesce(aceitou_termo, false) = true
  and coalesce(aceitou_politica, false) = true
);

-- Put sane limits on the existing public-upload buckets without breaking the current form.
update storage.buckets
set file_size_limit = 5242880,
    allowed_mime_types = array['image/jpeg','image/png','image/webp']::text[]
where id = 'fotos';

update storage.buckets
set file_size_limit = 10485760,
    allowed_mime_types = array['image/jpeg','image/png','image/webp','application/pdf']::text[]
where id in ('comprovantes','autorizacoes');

-- Private runtime secret for webhook authentication. The receiver can adopt this header
-- without exposing the secret in GitHub or the browser.
create table if not exists public.site_runtime_secrets (
  secret_name text primary key,
  secret_value text not null,
  created_at timestamptz not null default now(),
  rotated_at timestamptz not null default now()
);

alter table public.site_runtime_secrets enable row level security;
revoke all on table public.site_runtime_secrets from public, anon, authenticated;
grant select on table public.site_runtime_secrets to service_role;

insert into public.site_runtime_secrets (secret_name, secret_value)
select
  'registration_webhook',
  replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')
where not exists (
  select 1 from public.site_runtime_secrets where secret_name = 'registration_webhook'
);

-- Minimize the webhook payload: no CPF, health data, emergency contact, or document URLs.
create or replace function public.forjados_notify_new_inscrito()
returns trigger
language plpgsql
security definer
set search_path = public, net
as $$
declare
  request_id bigint;
  payload jsonb;
  webhook_secret text;
begin
  select secret_value
  into webhook_secret
  from public.site_runtime_secrets
  where secret_name = 'registration_webhook';

  payload := jsonb_build_object(
    'type', 'INSERT',
    'table', TG_TABLE_NAME,
    'schema', TG_TABLE_SCHEMA,
    'record', jsonb_build_object(
      'id', NEW.id,
      'nome', NEW.nome,
      'email', NEW.email,
      'telefone', NEW.telefone,
      'pagamento_status', NEW.pagamento_status,
      'created_at', NEW.created_at
    ),
    'old_record', null
  );

  select net.http_post(
    url := 'https://medeiros-server.taileb306c.ts.net/webhook/forjados-nova-inscricao',
    body := payload,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-forjados-webhook-secret', webhook_secret
    ),
    timeout_milliseconds := 5000
  )
  into request_id;

  return NEW;
end;
$$;

revoke execute on function public.forjados_notify_new_inscrito() from public, anon, authenticated;
