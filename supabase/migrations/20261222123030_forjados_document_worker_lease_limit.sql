-- One active document lease at a time and a minimum reservation interval.
alter table public.forjados_document_worker add column last_claim_at timestamptz;
create or replace function public.forjados_document_claim(p_key_hash text)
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
 if (w.last_claim_at is not null and w.last_claim_at>now()-interval '30 seconds') or exists(select 1 from public.forjados_document_reviews where state='processing' and lease_until>now()) then return jsonb_build_object('authorized',true,'enabled',true,'job',null); end if;
 select c.* into d from public.forjados_document_current() c left join public.forjados_document_reviews r on r.file_token=c.file_token
  where r.id is null or (r.state='pending' and r.decision='pending') order by c.submitted_at desc nulls last,c.file_token limit 1;
 if not found then return jsonb_build_object('authorized',true,'enabled',true,'job',null); end if;
 insert into public.forjados_document_reviews(file_token,registration_id,kind,state,lease,lease_until)
  values(d.file_token,d.registration_id,d.kind,'processing',lid,now()+interval '10 minutes')
  on conflict(file_token) do update set state='processing',lease=excluded.lease,lease_until=excluded.lease_until
   where forjados_document_reviews.state='pending' and forjados_document_reviews.decision='pending' returning id into jid;
 if jid is null then return jsonb_build_object('authorized',true,'enabled',true,'job',null); end if;
 update public.forjados_document_worker set last_claim_at=now() where id=1;
 return jsonb_build_object('authorized',true,'enabled',true,'job',jsonb_build_object('id',jid,'lease',lid,'kind',d.kind,
  'name',d.full_name,'church',d.church,'amount',d.expected_amount,'amountBasis',d.amount_basis,'recipient',d.expected_recipient,'submittedAt',d.submitted_at));
end;
$$;
