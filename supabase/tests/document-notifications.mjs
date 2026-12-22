import { PGlite } from "@electric-sql/pglite";
import { readFileSync, readdirSync } from "node:fs";
import assert from "node:assert/strict";

const db = await PGlite.create();
const one = async (sql, args=[]) => Object.values((await db.query(sql,args)).rows[0])[0];
await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
create table public.inscritos(id uuid primary key default gen_random_uuid(), nome text, telefone text, categoria text, aceitou_politica boolean, created_at timestamp default now(), pagamento_status text default 'pendente', pagamento_atualizado_em timestamptz, data_nascimento date, igreja text, foto_url text, autorizacao_menor_url text, autorizacao_pastoral_url text, comprovante_url text);
create table public.registration_file_tokens(token text primary key,registration_id uuid references inscritos(id) on delete cascade,bucket_id text,object_name text,file_kind text,created_at timestamptz default now(),revoked_at timestamptz);
create table public.manual_payment_settings(id int primary key,equipe int,participante int,recipient text);
create table public.manual_payment_history(id bigint generated always as identity primary key,registration_id uuid,receipt text,amount int);
insert into public.manual_payment_settings values(1,8990,17990,'Recebedor de teste');
grant select on public.inscritos,public.registration_file_tokens,public.manual_payment_settings,public.manual_payment_history to service_role;`);
const migrationDir="supabase/migrations/";
for(const file of ["20261222004840_forjados_scheduled_participant_messages.sql","20261222114654_forjados_event_reminders.sql","20261222122438_forjados_private_document_review.sql","20261222123030_forjados_document_worker_lease_limit.sql"]) await db.exec(readFileSync(migrationDir+file,"utf8"));
const finalFile=readdirSync(migrationDir).find(x=>x.endsWith("_forjados_document_whatsapp_notices.sql"));
await db.exec(readFileSync(finalFile?migrationDir+finalFile:"supabase/document-notifications-draft.sql","utf8"));
const admin="11111111-1111-4111-8111-111111111111";
const candidates=async()=> (await db.query("select rule_id,review_id,registration_id,audience,phone from public.forjados_document_notice_candidates(now())")).rows;
let index=0;
const add=async(kind,result,decision='pending',opts={})=>{
  const i=++index, token=i.toString(16).padStart(64,'0');
  const url=`https://oxdskhrbfslrjakutoye.supabase.co/functions/v1/registration-file?token=${token}`;
  const field={autorizacao:'autorizacao_menor_url',pastoral:'autorizacao_pastoral_url',comprovante:'comprovante_url'}[kind];
  const reg=await one(`insert into inscritos(nome,telefone,categoria,aceitou_politica,pagamento_status,igreja,${field}) values('Ficticio',$1,$2,$3,$4,'Teste',$5) returning id`,['219'+String(i).padStart(8,'0'),opts.category??'participante',opts.privacy??true,opts.payment??'em_analise',url]);
  await db.query("insert into registration_file_tokens(token,registration_id,bucket_id,object_name,file_kind) values($1,$2,$3,'test/file.pdf',$4)",[token,reg,kind==='comprovante'?'comprovantes':'autorizacoes',kind]);
  const review=await one("insert into forjados_document_reviews(file_token,registration_id,kind,state,result,decision,reviewed_by,reviewed_at,review_attested,analyzed_at) values($1,$2,$3,$4,$5::jsonb,$6,$7,case when $6='pending' then null else now()-interval '1 minute' end,$8,now()-interval '1 minute') returning id",[token,reg,kind,opts.state??'analyzed',JSON.stringify(result),decision,decision==='pending'?null:admin,opts.attested??decision==='approved']);
  return {token,reg,review,phone:'55219'+String(i).padStart(8,'0')};
};

const correct={recipientCheck:'match',amountCheck:'match',dateCheck:'match',transactionStatus:'completed',payerCheck:'different'};
const thirdParty=await add('comprovante',correct);
const old=await add('comprovante',{...correct,amountCheck:'different'});
assert.equal(await one("select count(*)::int from public.forjados_event_rules where enabled_at is null"),9);
assert.deepEqual(await candidates(),[]);
await db.query("update public.forjados_event_rules set enabled_at=now(),enabled_by=$1 where id in ('document_alert','document_correction','document_reviewed')",[admin]);
assert.deepEqual(await candidates(),[]); // no retroactive alerts
await db.query("update public.forjados_event_rules set enabled_at=now()-interval '2 minutes' where id in ('document_alert','document_correction','document_reviewed')");
assert.deepEqual((await candidates()).map(x=>x.review_id),[old.review]);
assert.ok(!(await candidates()).some(x=>x.review_id===thirdParty.review));
const alert=await add('pastoral',{nameCheck:'match',churchCheck:'not_found'});
const failed=await add('autorizacao',{issue:'unreadable'},'pending',{state:'failed',category:'equipe'});
const correction=await add('comprovante',correct,'needs_correction');
const approved=await add('autorizacao',{nameCheck:'match'},'approved');
const withoutAttestation=await add('pastoral',{nameCheck:'match',churchCheck:'match'},'approved',{attested:false});
const canceled=await add('comprovante',{...correct,amountCheck:'different'},'pending',{payment:'cancelado'});
const noConsent=await add('pastoral',{nameCheck:'not_found'},'needs_correction',{privacy:false});
const staffCorrection=await add('autorizacao',{nameCheck:'not_found'},'needs_correction',{category:'equipe'});
const revoked=await add('comprovante',{...correct,amountCheck:'different'});
await db.query("update registration_file_tokens set revoked_at=now() where token=$1",[revoked.token]);
const expected=new Set([old.review,alert.review,failed.review,correction.review,approved.review]);
assert.deepEqual(new Set((await candidates()).map(x=>x.review_id)),expected);
assert.ok((await candidates()).filter(x=>x.rule_id==='document_alert').every(x=>x.audience==='organization'&&x.phone===null));
assert.equal((await candidates()).find(x=>x.review_id===correction.review).phone,correction.phone);
assert.equal(await one("select count(*)::int from public.forjados_event_candidates(now())"),0);
assert.equal(await one("select pagamento_status from inscritos where id=$1",[correction.reg]),'em_analise');
// Candidate becomes obsolete when human already resolved it.
await db.query("select forjados_document_review($1,'approved',true,$2)",[old.token,admin]);
assert.ok(!(await candidates()).some(r=>r.review_id===old.review&&r.rule_id==='document_alert'));
// The local scheduler gets the pre-existing manual job first, with no real send.
await db.query("insert into forjados_message_campaigns(title,body,audience,scheduled_at,created_by) values('manual','manual','test',now()-interval '1 minute',$1)",[admin]);
let job=await one("select forjados_schedule_claim()");
assert.equal(job.body,'manual'); assert.equal(job.test,true);
await db.query("update forjados_message_deliveries set state='sent',finished_at=now(),message_id='fixture' where id=$1",[job.id]);
const seen=[];
for(let tries=0;tries<12;tries++){
 job=await one("select forjados_schedule_claim()"); if(!job)break;
 const campaign=(await db.query("select automatic_rule_id,audience,automatic_document_review_id from forjados_message_campaigns where id=$1",[job.campaignId])).rows[0];
 seen.push(campaign.automatic_document_review_id);
 assert.equal(job.test,campaign.audience==='organization');
 if(job.test)assert.equal(job.phone,null);else assert.ok(/^55\d+$/.test(job.phone));
 assert.ok(!job.body.includes('Ficticio')&&!job.body.includes('test/file.pdf'));
 await db.query("update forjados_message_deliveries set state='sent',finished_at=now(),message_id='fixture' where id=$1",[job.id]);
}
assert.equal(new Set(seen).size,5); assert.equal(seen.length,5);
assert.equal(await one("select forjados_schedule_claim()"),null);
assert.equal(await one("select count(*)::int from forjados_message_campaigns where automatic_document_review_id is not null"),5);
assert.equal(await one("select pagamento_status from inscritos where id=$1",[approved.reg]),'em_analise');
// Same file cannot dispatch again even if human toggles the same decision later.
await db.query("select forjados_document_review($1,'approved',true,$2)",[approved.token,admin]);
assert.equal(await one("select forjados_schedule_claim()"),null);
const revision=await one("select revision from forjados_event_rules where id='document_alert'");
assert.equal(await one("select forjados_event_rule_save('document_alert',$1,'Novo texto',0,false,$2)",[revision,admin]),true);
await db.exec("set role anon");
await assert.rejects(one("select forjados_document_notice_candidates(now())"),/permission denied/);
await assert.rejects(one("select forjados_schedule_claim()"),/permission denied/);
await db.exec("reset role");
await db.close();
console.log('DOCUMENT_NOTICES_TEST_OK: default off, no retroactive sends, current attachment, actual decisions, third-party payer, administrative route, participant eligibility, deduplication, existing queue, no payment mutation, authorization');
