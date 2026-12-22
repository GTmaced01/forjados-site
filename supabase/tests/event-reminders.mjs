import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const db = await PGlite.create();
const one = async (sql, args = []) => Object.values((await db.query(sql, args)).rows[0])[0];
await db.exec(`
create role anon;
create role authenticated;
create role service_role bypassrls;
create table public.inscritos (
 id uuid primary key default gen_random_uuid(),
 categoria text, telefone text, aceitou_politica boolean,
 created_at timestamp default now(), pagamento_status text default 'pendente',
 pagamento_atualizado_em timestamptz, data_nascimento date, igreja text,
 foto_url text, autorizacao_menor_url text, autorizacao_pastoral_url text
);
grant select on public.inscritos to service_role;
`);
for (const name of ["20261222004840_forjados_scheduled_participant_messages.sql","20261222114654_forjados_event_reminders.sql"]) {
  await db.exec(readFileSync("supabase/migrations/" + name, "utf8"));
}
const admin="11111111-1111-4111-8111-111111111111";
const candidates=async when=>(await db.query("select rule_id,registration_id from public.forjados_event_candidates($1)",[when])).rows;
const add=async (phone,category,privacy,created,payment,paidAt,photo="private-photo")=>one(
  "insert into public.inscritos(telefone,categoria,aceitou_politica,created_at,pagamento_status,pagamento_atualizado_em,data_nascimento,igreja,foto_url) values($1,$2,$3,$4,$5,$6,'1990-01-01','IEST',$7) returning id",
  [phone,category,privacy,created,payment,paidAt,photo]);
const pending=await add("21911111111","participante",true,"2027-01-02 12:00:00","pendente",null);
const paid=await add("21922222222","participante",true,"2027-01-01 12:00:00","pago","2027-01-05T11:00:00Z");
await add("21933333333","equipe",true,"2027-01-02 12:00:00","pendente",null);
await add("21944444444","participante",false,"2027-01-02 12:00:00","pendente",null);
await add("21955555555","participante",true,"2027-01-02 12:00:00","cancelado",null);
const missing=await add("21966666666","participante",true,"2027-01-03 12:00:00","pendente",null,null);
assert.deepEqual(await candidates("2027-01-05T13:00:00Z"),[]);
assert.equal(await one("select count(*)::int from public.forjados_event_rules where enabled_at is null"),6);
assert.equal(await one("select forjados_event_missing_documents('2011-01-01','2027-01-01','IEST','photo',null,null)"),true);
assert.equal(await one("select forjados_event_missing_documents('1990-01-01','2027-01-01','Igreja Evangélica Sal da Terra','photo',null,null)"),false);
assert.equal(await one("select forjados_event_missing_documents('1990-01-01','2027-01-01','Não congrega','photo',null,null)"),false);
assert.equal(await one("select forjados_event_missing_documents('1990-01-01','2027-01-01','Igreja Outra','photo',null,null)"),true);
await db.query("update public.forjados_event_rules set enabled_at='2027-01-05T10:00:00Z',enabled_by=$1 where id in ('payment_pending','payment_confirmed','documents_pending','registration')",[admin]);
const got=await candidates("2027-01-05T13:00:00Z");
assert.deepEqual(new Set(got.map(x=>x.rule_id+":"+x.registration_id)),new Set(["payment_pending:"+pending,"payment_confirmed:"+paid,"documents_pending:"+missing]));
assert.equal((await candidates("2027-01-07T13:00:00Z")).some(x=>x.registration_id===pending),false);
await db.query("update public.forjados_event_rules set enabled_at='2027-03-01T00:00:00Z',enabled_by=$1 where id in ('event_guidance','event_countdown')",[admin]);
assert.deepEqual((await candidates("2027-03-05T13:00:00Z")).filter(x=>x.rule_id.startsWith("event_")),[{rule_id:"event_guidance",registration_id:paid}]);
assert.deepEqual((await candidates("2027-03-11T13:00:00Z")).filter(x=>x.rule_id.startsWith("event_")),[{rule_id:"event_countdown",registration_id:paid}]);
await db.exec("update public.forjados_event_rules set enabled_at=null,enabled_by=null");
const revision=await one("select revision from public.forjados_event_rules where id='registration'");
assert.equal(await one("select public.forjados_event_rule_save('registration',$1,'Teste',0,false,$2)",[revision,admin]),true);
assert.equal(await one("select public.forjados_event_rule_save('registration',$1,'Teste',0,true,$2)",[revision,admin]),false);
await db.exec("set role anon");
await assert.rejects(one("select public.forjados_event_rules_list()"),/permission denied/);
await assert.rejects(one("select public.forjados_schedule_claim()"),/permission denied/);
await db.exec("reset role");
const date=await one("select now() < timestamptz '2027-03-12 03:00:00+00'");
if(date){
  await db.query("insert into public.inscritos(telefone,categoria,aceitou_politica,created_at,pagamento_status,igreja,foto_url) values('21977777777','participante',true,(now() at time zone 'UTC')-interval '1 minute','pendente','IEST','photo')");
  await db.query("update public.forjados_event_rules set enabled_at=now()-interval '2 minutes',enabled_by=$1 where id='registration'",[admin]);
  await db.query("insert into public.forjados_message_campaigns(title,body,audience,scheduled_at,created_by) values('manual','test','test',now()-interval '1 minute',$1)",[admin]);
  const manual=await one("select public.forjados_schedule_claim()");
  assert.equal(manual.test,true);
  const job=await one("select public.forjados_schedule_claim()");
  assert.equal(job.test,false);
  assert.equal(job.phone,"5521977777777");
  assert.equal(await one("select public.forjados_schedule_claim()"),null);
  await db.query("update public.forjados_message_deliveries set state='sent',finished_at=now(),message_id='test-only' where id=$1",[job.id]);
  assert.equal(await one("select public.forjados_schedule_claim()"),null);
  assert.equal(await one("select count(*)::int from public.forjados_message_campaigns where automatic_rule_id='registration'"),1);
}
await db.close();
console.log("EVENT_REMINDERS_TEST_OK: six disabled rules, authorization, cutoff, eligible recipients, documents, payment, event dates, manual priority, deduplication and optimistic save");
