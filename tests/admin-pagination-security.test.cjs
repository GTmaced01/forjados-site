const fs = require('node:fs'), vm = require('node:vm'), ts = require('typescript');
const assert = require('node:assert/strict'), { test } = require('node:test');
const { webcrypto, createHash } = require('node:crypto');
function load(path, extra = {}) {
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(path, 'utf8'), { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText, { exports, AbortSignal, TextEncoder, Uint8Array, crypto: webcrypto, Response, Request, URL, ...extra });
  return exports;
}
const pagination = load('app/lib/admin-pagination.ts');
const id = n => '00000000-0000-4000-8000-' + n.toString(16).padStart(12, '0');
const rows = Array.from({ length: 1249 }, (_, i) => ({ id: id(i + 1), created_at: new Date(1700000000000 + i * 1000).toISOString(), categoria: i % 2 ? 'equipe' : 'participante', camisa: 'M' }));
const scan = (rows, batchSize = 250) => pagination.loadAllAdminRows(async (cursor, size) => rows.filter(row => cursor === null || row.id > cursor).slice(0, size), new AbortController().signal, batchSize);

test('keyset batches retrieve more than 1000 unique registrations, newest first; export sees all rows', async () => {
  const result = await scan(rows);
  assert.equal(result.length, 1249);
  assert.equal(new Set(result.map(r => r.id)).size, 1249);
  assert.equal(result[0].id, id(1249));
  assert.equal(result.at(-1).id, id(1));
  const exp = load('app/lib/admin-export.ts');
  const team = exp.selectExport(result, 'equipe', 'camisas', () => false, () => false);
  const participant = exp.selectExport(result, 'participante', 'camisas', () => false, () => false);
  assert.equal(team.length + participant.length, 1249);
  assert.equal(exp.shirtCounts(team).find(r => r.tamanho === 'M').quantidade, 624);
});
test('empty, exact multiple, partial page, sizes and clamping', async () => {
  assert.equal((await scan([])).length, 0);
  assert.equal((await scan(rows.slice(0, 1000))).length, 1000);
  const empty = pagination.paginateAdminRows([], 9, 25);
  assert.equal(empty.page, 1); assert.equal(empty.start, 0); assert.equal(empty.end, 0);
  const last = pagination.paginateAdminRows(rows, 999, 100);
  assert.equal(last.page, 13); assert.equal(last.start, 1201); assert.equal(last.end, 1249); assert.equal(last.items.length, 49);
  const first = pagination.paginateAdminRows(rows, 1, 50);
  assert.equal(first.items.length, 50); assert.equal(first.start, 1);
});
test('scan fails without returning partial rows on duplicate, failed second batch or cancellation', async () => {
  await assert.rejects(pagination.loadAllAdminRows(async () => rows.slice(0, 2), new AbortController().signal, 2), /cursor/);
  await assert.rejects(pagination.loadAllAdminRows(async cursor => { if (cursor) throw new Error('network'); return rows.slice(0, 2); }, new AbortController().signal, 2), /network/);
  const ctrl = new AbortController();
  await assert.rejects(pagination.loadAllAdminRows(async () => { ctrl.abort(); return rows.slice(0, 2); }, ctrl.signal, 2), { name: 'AbortError' });
});
const password = load('app/lib/admin-password.ts');
test('password policy accepts long phrases and rejects short or bcrypt-overlong passwords', () => {
  assert.ok(password.adminPasswordPolicyError('tooshort'));
  assert.equal(password.adminPasswordPolicyError('A long unique test phrase!'), null);
  assert.ok(password.adminPasswordPolicyError('😀'.repeat(20)));
});
test('k-anonymous check sends only five-character prefix; padding not treated as a leak; failures block', async () => {
  const demo = 'Example test password only';
  const hash = createHash('sha1').update(demo).digest('hex').toUpperCase();
  const request = count => async (url, opts) => {
    assert.equal(url, '/api/admin/password-check');
    assert.equal(opts.body, JSON.stringify({ prefix: hash.slice(0, 5) }));
    assert.ok(!opts.body.includes(demo) && !opts.body.includes(hash.slice(5)));
    return Response.json({ suffixes: hash.slice(5) + ':' + count + '\r\n' + 'A'.repeat(35) + ':0' });
  };
  assert.equal(await password.checkAdminPasswordBreach(demo, 'test-session', request(9)), true);
  assert.equal(await password.checkAdminPasswordBreach(demo, 'test-session', request(0)), false);
  await assert.rejects(password.checkAdminPasswordBreach(demo, 'test-session', async () => new Response('', { status: 503 })));
  await assert.rejects(password.checkAdminPasswordBreach(demo, 'test-session', async () => Response.json({ suffixes: 'invalid' })));
});
test('password proxy rejects unauthorized, cross-origin and malformed requests; only forwards hashed prefix and padding', async () => {
  const endpoint = 'https://site.example/api/admin/password-check';
  const calls = [];
  const route = load('app/api/admin/password-check/route.ts', {
    process: { env: { NEXT_PUBLIC_SUPABASE_URL: 'https://db.example' } },
    fetch: async (url, opts) => {
      calls.push([url, opts]);
      if (url.startsWith('https://db.example')) return Response.json({ ok: true, mfa_required: true });
      return new Response('A'.repeat(35) + ':0');
    }
  });
  const req = (body, auth = true, origin = 'https://site.example') => new Request(endpoint, { method: 'POST', headers: { 'content-type': 'application/json', origin, ...(auth ? { authorization: 'Bearer test-token' } : {}) }, body: JSON.stringify(body) });
  assert.equal((await route.POST(req({ prefix: 'ABCDE' }, false))).status, 401);
  assert.equal((await route.POST(req({ prefix: 'ABCDE' }, true, 'https://other.example'))).status, 403);
  assert.equal((await route.POST(req({ prefix: 'ABCDEF' }))).status, 400);
  assert.equal(calls.length, 0);
  const response = await route.POST(req({ prefix: 'ABCDE' }));
  assert.equal(response.status, 200);
  assert.match(response.headers.get('cache-control'), /no-store/);
  assert.equal(calls[1][0], 'https://api.pwnedpasswords.com/range/ABCDE');
  assert.equal(calls[1][1].headers['Add-Padding'], 'true');
  assert.equal(calls[1][1].headers.Authorization, undefined);
  const deny = load('app/api/admin/password-check/route.ts', { process: { env: { NEXT_PUBLIC_SUPABASE_URL: 'https://db.example' } }, fetch: async () => new Response('', { status: 403 }) });
  assert.equal((await deny.POST(req({ prefix: 'ABCDE' }))).status, 403);
  const unavailable = load('app/api/admin/password-check/route.ts', { process: { env: { NEXT_PUBLIC_SUPABASE_URL: 'https://db.example' } }, fetch: async url => url.startsWith('https://db.example') ? Response.json({ ok: true, mfa_required: true }) : new Response('', { status: 503 }) });
  assert.equal((await unavailable.POST(req({ prefix: 'ABCDE' }))).status, 503);
});
