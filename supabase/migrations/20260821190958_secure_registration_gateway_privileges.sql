-- Restored from the applied migration history of FORJADOS Site.
-- Original version: 20260821190958; do not reapply to production.

grant delete on table public.inscritos to service_role;
grant usage, select on sequence public.registration_submission_attempts_id_seq to service_role;

update storage.buckets
set file_size_limit = 5242880
where id in ('fotos','comprovantes','autorizacoes');
