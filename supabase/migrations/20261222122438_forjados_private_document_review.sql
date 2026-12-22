-- Private document-review queue. Current private attachments only; no identity-card collection.
create table public.forjados_document_worker (
 id integer primary key check(id=1),
 enabled boolean not null default false,
 key_sha256 text check(key_sha256 is null or key_sha256 ~ '^[a-f0-9]{64}$'),
 last_seen timestamptz,
 updated_at timestamptz not null default now(),
 check(not enabled or key_sha256 is not null)
);
insert into public.forjados_document_worker(id) values(1);
create table public.forjados_document_reviews (
 id uuid primary key default gen_random_uuid(),
 file_token text not null unique references public.registration_file_tokens(token) on delete cascade,
 registration_id uuid not null references public.inscritos(id) on delete cascade,
 kind text not null check(kind in ('autorizacao','pastoral','comprovante')),
 state text not null default 'pending' check(state in ('pending','processing','analyzed','failed')),
 lease uuid,
 lease_until timestamptz,
 result jsonb check(result is null or octet_length(result::text)<=6000),
 content_hash text check(content_hash is null or content_hash ~ '^[a-f0-9]{64}$'),
 transaction_hash text check(transaction_hash is null or transaction_hash ~ '^[a-f0-9]{64}$'),
 decision text not null default 'pending' check(decision in ('pending','approved','needs_correction')),
 reviewed_by uuid,
 reviewed_at timestamptz,
 review_attested boolean not null default false,
 created_at timestamptz not null default now(),
 analyzed_at timestamptz
);
create index forjados_document_registration on public.forjados_document_reviews(registration_id);
create index forjados_document_pending on public.forjados_document_reviews(state,lease_until);
create index forjados_document_hash on public.forjados_document_reviews(content_hash) where kind='comprovante';
create index forjados_document_tx on public.forjados_document_reviews(transaction_hash) where transaction_hash is not null;
alter table public.forjados_document_worker enable row level security;
alter table public.forjados_document_reviews enable row level security;
revoke all on public.forjados_document_worker,public.forjados_document_reviews from public,anon,authenticated;
grant select,update on public.forjados_document_worker to service_role;
grant select,insert,update on public.forjados_document_reviews to service_role;

create function public.forjados_document_current()
returns table(file_token text,registration_id uuid,kind text,full_name text,church text,file_url text,
 bucket_id text,object_name text,expected_amount integer,amount_basis text,expected_recipient text,submitted_at timestamptz)
language sql stable security invoker set search_path=''
as $$
 select t.token,i.id,t.file_kind,i.nome,case when t.file_kind='pastoral' then i.igreja else null end,
  x.file_url,t.bucket_id,t.object_name,
  case when t.file_kind='comprovante' then coalesce(h.amount,case i.categoria when 'equipe' then s.equipe else s.participante end) end,
  case when t.file_kind='comprovante' then case when h.amount is not null then 'receipt_history' else 'current_settings' end end,
  case when t.file_kind='comprovante' then nullif(s.recipient,'') end,
  coalesce(t.created_at,i.created_at at time zone 'UTC')
 from public.registration_file_tokens t
 join public.inscritos i on i.id=t.registration_id
 cross join lateral (select case t.file_kind when 'autorizacao' then i.autorizacao_menor_url when 'pastoral' then i.autorizacao_pastoral_url when 'comprovante' then i.comprovante_url end file_url) x
 left join public.manual_payment_settings s on s.id=1
 left join lateral (select mh.amount from public.manual_payment_history mh where mh.registration_id=i.id and mh.receipt=x.file_url and mh.amount is not null order by mh.id desc limit 1) h on true
 where t.revoked_at is null and i.aceitou_politica is true and coalesce(i.pagamento_status,'pendente')<>'cancelado' and t.file_kind in ('autorizacao','pastoral','comprovante')
   and (t.file_kind in ('autorizacao','pastoral') and t.bucket_id='autorizacoes' or t.file_kind='comprovante' and t.bucket_id='comprovantes')
   and t.token ~ '^[a-f0-9]{64}$'
   and x.file_url='https://oxdskhrbfslrjakutoye.supabase.co/functions/v1/registration-file?token='||t.token
   and t.object_name !~ '(^|/)\.\.?(/|$)' and position(chr(92) in t.object_name)=0 and t.object_name<>'' and t.object_name !~ '^/|//'
$$;
revoke all on function public.forjados_document_current() from public,anon,authenticated;
grant execute on function public.forjados_document_current() to service_role;

create function public.forjados_document_list(p_offset integer default 0,p_kind text default 'all')
returns jsonb language sql stable security invoker set search_path=''
as $$
 select jsonb_build_object(
 'worker',(select jsonb_build_object('enabled',enabled,'paired',key_sha256 is not null,'last_seen',last_seen) from public.forjados_document_worker where id=1),
 'total',(select count(*) from public.forjados_document_current() c where p_kind='all' or c.kind=p_kind),
 'documents',coalesce((select jsonb_agg(to_jsonb(o) order by o.submitted_at desc nulls last,o.file_token) from (
   select c.file_token,c.registration_id,c.kind,c.full_name,c.file_url,c.submitted_at,c.expected_amount,c.amount_basis,c.expected_recipient,
     coalesce(r.state,'pending') state,coalesce(r.decision,'pending') decision,r.result,r.analyzed_at,r.reviewed_at,r.review_attested,
     case when c.kind='comprovante' and r.id is not null then exists(select 1 from public.forjados_document_reviews d where d.kind='comprovante' and d.registration_id<>c.registration_id
         and (r.content_hash is not null and d.content_hash=r.content_hash or r.transaction_hash is not null and d.transaction_hash=r.transaction_hash)) else false end duplicate
   from public.forjados_document_current() c left join public.forjados_document_reviews r on r.file_token=c.file_token
   where p_kind='all' or c.kind=p_kind order by c.submitted_at desc nulls last,c.file_token offset greatest(p_offset,0) limit 25
 ) o),'[]'::jsonb)
 );
$$;
revoke all on function public.forjados_document_list(integer,text) from public,anon,authenticated;
grant execute on function public.forjados_document_list(integer,text) to service_role;

create function public.forjados_document_claim(p_key_hash text)
returns jsonb language plpgsql security invoker set search_path=''
as $$
declare w public.forjados_document_worker%rowtype; d record; jid uuid; lid uuid:=gen_random_uuid();
begin
 select * into w from public.forjados_document_worker where id=1 and key_sha256=p_key_hash for update;
 if not found then return jsonb_build_object('authorized',false); end if;
 update public.forjados_document_worker set last_seen=now() where id=1;
 if not w.enabled then return jsonb_build_object('authorized',true,'enabled',false,'job',null); end if;
 update public.forjados_document_reviews set state='failed',lease=null,lease_until=null,result=jsonb_build_object('issue','lease_expired')
  where state='processing' and lease_until<now();
 select c.* into d from public.forjados_document_current() c left join public.forjados_document_reviews r on r.file_token=c.file_token
  where r.id is null or (r.state='pending' and r.decision='pending') order by c.submitted_at desc nulls last,c.file_token limit 1;
 if not found then return jsonb_build_object('authorized',true,'enabled',true,'job',null); end if;
 insert into public.forjados_document_reviews(file_token,registration_id,kind,state,lease,lease_until)
  values(d.file_token,d.registration_id,d.kind,'processing',lid,now()+interval '10 minutes')
  on conflict(file_token) do update set state='processing',lease=excluded.lease,lease_until=excluded.lease_until
   where forjados_document_reviews.state='pending' and forjados_document_reviews.decision='pending' returning id into jid;
 if jid is null then return jsonb_build_object('authorized',true,'enabled',true,'job',null); end if;
 return jsonb_build_object('authorized',true,'enabled',true,'job',jsonb_build_object('id',jid,'lease',lid,'kind',d.kind,
  'name',d.full_name,'church',d.church,'amount',d.expected_amount,'amountBasis',d.amount_basis,'recipient',d.expected_recipient,'submittedAt',d.submitted_at));
end;
$$;
revoke all on function public.forjados_document_claim(text) from public,anon,authenticated;
grant execute on function public.forjados_document_claim(text) to service_role;

create function public.forjados_document_file(p_key_hash text,p_id uuid,p_lease uuid)
returns jsonb language sql stable security invoker set search_path=''
as $$
 select jsonb_build_object('bucket',c.bucket_id,'object',c.object_name)
 from public.forjados_document_reviews r join public.forjados_document_current() c on c.file_token=r.file_token
 join public.forjados_document_worker w on w.id=1 and w.key_sha256=p_key_hash and w.enabled
 where r.id=p_id and r.lease=p_lease and r.state='processing' and r.lease_until>now() and r.decision='pending';
$$;
revoke all on function public.forjados_document_file(text,uuid,uuid) from public,anon,authenticated;
grant execute on function public.forjados_document_file(text,uuid,uuid) to service_role;

create function public.forjados_document_result(p_key_hash text,p_id uuid,p_lease uuid,p_state text,p_result jsonb,p_hash text,p_tx text)
returns boolean language plpgsql security invoker set search_path=''
as $$
begin
 perform 1 from public.forjados_document_worker where id=1 and key_sha256=p_key_hash for share;
 if not found then return false; end if;
 update public.forjados_document_reviews r set state=p_state,result=p_result,content_hash=p_hash,transaction_hash=p_tx,
  analyzed_at=now(),lease=null,lease_until=null
 where r.id=p_id and r.lease=p_lease and r.state='processing' and r.lease_until>now() and r.decision='pending'
   and exists(select 1 from public.forjados_document_current() c where c.file_token=r.file_token)
   and p_state in ('analyzed','failed');
 return found;
end;
$$;
revoke all on function public.forjados_document_result(text,uuid,uuid,text,jsonb,text,text) from public,anon,authenticated;
grant execute on function public.forjados_document_result(text,uuid,uuid,text,jsonb,text,text) to service_role;

create function public.forjados_document_review(p_token text,p_decision text,p_attested boolean,p_admin uuid)
returns boolean language plpgsql security invoker set search_path=''
as $$
declare d record;
begin
 if p_decision not in ('approved','needs_correction') or (p_decision='approved' and not p_attested) then return false; end if;
 select * into d from public.forjados_document_current() where file_token=p_token;
 if not found then return false; end if;
 insert into public.forjados_document_reviews(file_token,registration_id,kind,decision,reviewed_by,reviewed_at,review_attested)
 values(d.file_token,d.registration_id,d.kind,p_decision,p_admin,now(),p_attested)
 on conflict(file_token) do update set decision=excluded.decision,reviewed_by=excluded.reviewed_by,reviewed_at=now(),review_attested=excluded.review_attested,
  state=case when forjados_document_reviews.state='processing' then 'failed' else forjados_document_reviews.state end,
  lease=null,lease_until=null;
 return true;
end;
$$;
revoke all on function public.forjados_document_review(text,text,boolean,uuid) from public,anon,authenticated;
grant execute on function public.forjados_document_review(text,text,boolean,uuid) to service_role;
