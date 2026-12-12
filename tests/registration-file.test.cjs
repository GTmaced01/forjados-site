const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), ts = require('typescript');
const assert = require('node:assert/strict'), { test } = require('node:test');
const source = fs.readFileSync(path.resolve(__dirname, '../supabase/functions/registration-file/index.ts'), 'utf8').replace(/^import .*;\r?\n/gm, '');
const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
function harness({ revoked = false, missing = false, type = 'application/pdf', aal = 'aal2', invalidClaims = false, expiredSession = false } = {}) {
  let handler, accesses = 0, downloads = 0;
  const db = {
    auth: { getClaims: async jwt => invalidClaims ? {error:{message:'invalid claims'}} : {data:{claims:{sub:jwt,aal,session_id:'00000000-0000-4000-8000-000000000001'}},error:null}, getUser: async jwt => ({ data: { user: jwt === 'admin' || jwt === 'nonadmin' ? { id: jwt } : null }, error: null }) },
    rpc:async()=>({data:{active:!expiredSession},error:null}),
    from(table) {
      let value;
      const q = { select() { return q; }, eq(_key, v) { value = v; return q; }, async maybeSingle() {
        if (table === 'site_admins') return { data: value === 'admin' ? { user_id: value } : null, error: null };
        accesses++;
        return { data: missing ? null : { bucket_id: 'autorizacoes', object_name: 'documento.pdf', revoked_at: revoked ? '2026-12-12' : null }, error: null };
      } };
      return q;
    },
    storage: { from() { return { async download() { downloads++; return { data: new Blob(['PDF'], { type }), error: null }; } }; } }
  };
  vm.runInNewContext(js, { createClient: () => db, Deno: { env: { get: n => n === 'SUPABASE_URL' ? 'https://example.supabase.co' : 'mock' }, serve: f => handler = f }, Request, Response, URL, console: { error() {} } });
  return { request: (jwt, origin) => handler(new Request('https://example.supabase.co/functions/v1/registration-file?token=' + 'a'.repeat(64), { headers: { ...(jwt ? { Authorization: 'Bearer ' + jwt } : {}), ...(origin ? { Origin: origin } : {}) } })), accesses: () => accesses, downloads: () => downloads };
}
for (const [jwt, status] of [['', 401], ['invalid', 401], ['nonadmin', 403]]) {
  test('link privado exige sessão e associação administrativa: ' + status + '/' + jwt, async () => {
    const h = harness(); assert.equal((await h.request(jwt)).status, status);
    assert.equal(h.accesses(), 0); assert.equal(h.downloads(), 0);
  });
}
test('origem externa não tem acesso a documentos', async () => {
  const h = harness(); assert.equal((await h.request('admin', 'https://other-medeiros-dev1.vercel.app')).status, 403);
  assert.equal(h.accesses(), 0);
});
test('admin recebe documento autorizado como download sem cache e com sandbox', async () => {
  const h = harness(); const r = await h.request('admin', 'https://forjados-site-theta.vercel.app');
  assert.equal(r.status, 200); assert.equal(h.downloads(), 1);
  assert.match(r.headers.get('content-disposition'), /^attachment/);
  assert.match(r.headers.get('cache-control'), /no-store/);
  assert.match(r.headers.get('content-security-policy'), /sandbox/);
  assert.equal(await r.text(), 'PDF');
});
for (const opts of [{ revoked: true }, { missing: true }]) {
  test('documento revogado ou ausente não é baixado: ' + JSON.stringify(opts), async () => {
    const h = harness(opts); assert.equal((await h.request('admin')).status, 404); assert.equal(h.downloads(), 0);
  });
}
test('tipo inesperado não é servido como conteúdo executável', async () => {
  const h = harness({ type: 'text/html' }); const r = await h.request('admin');
  assert.equal(r.headers.get('content-type'), 'application/octet-stream');
});

test('AAL1 or invalid claims never reach token lookup or storage', async () => {
  for (const [options,status] of [[{aal:'aal1'},403],[{invalidClaims:true},401]]) {
    const h=harness(options); assert.equal((await h.request('admin')).status,status); assert.equal(h.accesses(),0); assert.equal(h.downloads(),0);
  }
});

test('expired AAL2 cannot lookup or download attachments',async()=>{const h=harness({expiredSession:true});assert.equal((await h.request('admin')).status,403);assert.equal(h.accesses(),0);assert.equal(h.downloads(),0);});
