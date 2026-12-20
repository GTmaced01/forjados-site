import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const db = await PGlite.create();
const one = async (sql, args = []) =>
  Object.values((await db.query(sql, args)).rows[0])[0];
await db.exec(`
create role anon;
create role authenticated;
create role service_role bypassrls;
create schema private;
create schema auth;
create function private.is_site_admin() returns boolean language sql as $$ select current_setting('test.admin',true)='yes' $$;
create function private.site_admin_active_session() returns boolean language sql as $$ select current_setting('test.mfa',true)='yes' $$;
create function auth.uid() returns uuid language sql as $$ select '11111111-1111-4111-8111-111111111111'::uuid $$;
create table public.inscritos(id uuid primary key default gen_random_uuid(),categoria text,cpf text,created_at timestamptz default now(),pagamento_status text default 'pendente',comprovante_url text,pagamento_atualizado_em timestamptz,pagamento_origem text);
create table public.registration_file_tokens(token text primary key,registration_id uuid references public.inscritos(id) on delete cascade,bucket_id text,object_name text,file_kind text);
create table public.site_payment_order_items(inscrito_id uuid,active boolean);
grant all on all tables in schema public to service_role;
grant select,update(pagamento_status) on public.inscritos to authenticated;
insert into public.inscritos(categoria,cpf) values('equipe','000.000.000-01'),('participante','000.000.000-02');
`);
await db.exec(
  readFileSync(
    "supabase/migrations/20261220020000_manual_payments.sql",
    "utf8",
  ),
);
const find = async (token, cpf = "00000000001", id = null) =>
  one("select manual_payment_lookup($1,$2,$3,'ip',$4)", [
    cpf,
    id,
    token,
    cpf || id,
  ]);
const attach = (token) =>
  one("select manual_payment_attach($1,'path',$1,'prefix')", [token]);
await db.exec("set role anon");
assert.equal(await one("select enabled from manual_payment_settings"), false);
await assert.rejects(
  one("select pix from manual_payment_settings"),
  /permission denied/,
);
await assert.rejects(find("x"), /permission denied/);
await db.exec("set role authenticated; set test.admin='yes'");
assert.equal(await one("select count(*)::int from manual_payment_settings"), 0);
await db.exec("set test.mfa='yes'");
assert.equal(await one("select count(*)::int from manual_payment_settings"), 1);
await db.exec("set role service_role");
assert.equal((await find("t0")).status, "disabled");
await db.exec(
  "set role authenticated;update manual_payment_settings set enabled=true,pix='pix@example.org',recipient='Teste',city='Rio',equipe_link='https://example.org/e';set role service_role",
);
assert.equal((await find("t1")).cents, 8990);
assert.equal((await find("t2", "00000000002")).cents, 17990);
const recent = await one("select id from inscritos where categoria='equipe'");
assert.equal(
  (await find("recent", null, recent)).link,
  "https://example.org/e",
);
assert.equal((await find("bad", "00000000003")).status, "missing");
assert.equal(await attach("bad"), false);
assert.equal(await attach("t1"), true);
assert.equal(await attach("t1"), false);
assert.equal(await attach("recent"), false);
assert.equal((await find("t3")).status, "em_analise");
await db.exec(
  "set role authenticated;update inscritos set pagamento_status='recusado' where categoria='equipe';set role service_role",
);
assert.equal((await find("t4")).status, "recusado");
assert.equal(await attach("t4"), true);
await db.exec("set role authenticated");
assert.equal(
  (
    await db.query(
      "update inscritos set pagamento_status='pago' where pagamento_status='em_analise' and comprovante_url='prefixt1' returning id",
    )
  ).rows.length,
  0,
);
assert.equal(
  (
    await db.query(
      "update inscritos set pagamento_status='pago' where pagamento_status='em_analise' and comprovante_url='prefixt4' returning id",
    )
  ).rows.length,
  1,
);
assert.equal(await one("select count(*)::int from manual_payment_history"), 4);
assert.equal(
  await one(
    "select amount from manual_payment_history order by id desc limit 1",
  ),
  8990,
);
await db.exec("set role service_role");
assert.equal((await find("t5")).status, "pago");
assert.equal(await attach("t5"), false);
await db.exec("update manual_payment_settings set revision=gen_random_uuid()");
assert.equal(await attach("t2"), false);
await db.exec(
  "insert into site_payment_order_items select id,true from inscritos where categoria='participante'",
);
assert.equal((await find("t6", "00000000002")).status, "blocked");
for (let n = 0; n < 8; n++) await find("limit" + n, "00000000004");
assert.equal((await find("limited", "00000000004")).status, "limited");
console.log(
  "PASS SQL: settings RLS, MFA, prices, lookup, recent, expiry on config change, replay, review, stale admin, history, existing orders, throttling",
);
await db.close();
