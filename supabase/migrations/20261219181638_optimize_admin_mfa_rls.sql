-- Preserve the restrictive MFA rule; evaluate JWT once per statement.
alter policy site_admin_require_aal2 on public.inscritos
  using (((select auth.jwt()) ->> 'aal') = 'aal2')
  with check (((select auth.jwt()) ->> 'aal') = 'aal2');
