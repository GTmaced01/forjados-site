const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const ts = require('typescript');
const source = fs.readFileSync(require('node:path').resolve(__dirname, '../supabase/functions/submit-registration/index.ts'), 'utf8').replace(/^import .*;\r?\n/, '');
const javascript = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;

function harness({ tokenFailure = false, duplicate = '' } = {}) {
  const writes = [];
  let handler;
  const client = {
    from(table) {
      let matchField = '';
      const q = {
        select() { return q; }, eq(field) { matchField = field; return q; }, gte() { return q; }, ilike(field) { matchField = field; return q; },
        limit() { return Promise.resolve({ data: duplicate === matchField ? [{ id: 'existing' }] : [], error: null }); },
        maybeSingle() { return Promise.resolve({ data: { secret_value: 'mock-secret' }, error: null }); },
        insert(row) {
          writes.push({ operation: 'insert', table, row });
          return Promise.resolve({ error: tokenFailure && table === 'registration_file_tokens' ? { message: 'mock failure' } : null });
        },
        delete() { writes.push({ operation: 'delete', table }); return q; },
        then(resolve, reject) { return Promise.resolve({ count: 0, error: null }).then(resolve, reject); },
      };
      return q;
    },
    storage: { from(bucket) { return {
      upload(path) { writes.push({ operation: 'upload', bucket, path }); return Promise.resolve({ error: null }); },
      remove(paths) { writes.push({ operation: 'remove', bucket, paths }); return Promise.resolve({ error: null }); },
    }; } },
  };
  vm.runInNewContext(javascript, {
    createClient: () => client,
    Deno: { env: { get: (name) => name === 'SUPABASE_URL' ? 'https://example.supabase.co' : 'mock-secret' }, serve: (fn) => { handler = fn; } },
    crypto: globalThis.crypto, File, Request, Response, FormData, TextEncoder, URL, Uint8Array,
    console: { error() {} },
  });
  return { writes, submit: (body) => handler(new Request('https://example.supabase.co/submit-registration', {
    method: 'POST', body, headers: { Origin: 'https://forjados-site-theta.vercel.app' },
  })) };
}

function form(options = {}) {
  const fields = {
    nome: 'Teste isolado', cpf: '52998224725', telefone: '21999999999', email: 'isolado@example.com',
    endereco: 'Teste', cidade: 'Teste', data_nascimento: options.minor ? '2011-01-01' : '1995-01-01',
    congrega: 'nao', gestante: 'nao', camisa: 'M', alergias: 'Não', medicamentos: 'Não',
    condicao_saude: 'Não', restricao_alimentar: 'Não', contato_emergencia_nome: 'Contato',
    contato_emergencia_telefone: '21999999999', aceitou_termo: 'true', aceitou_politica: options.noConsent ? '' : 'true',
    pagamento_status: 'pago', observacao_admin: 'Não deve ser aceito do formulário',
  };
  const f = new FormData();
  for (const [key, value] of Object.entries(fields)) f.set(key, value);
  if (options.categoria !== undefined) f.set('categoria', options.categoria);
  f.set('foto', new File([Uint8Array.from(options.invalidPhoto ? [1, 2, 3] : [255, 216, 255, 1])], 'foto.jpg', { type: 'image/jpeg' }));
  if (options.authorization) f.set('autorizacao_menor', new File(['%PDF-1.7'], 'autorizacao.pdf', { type: 'application/pdf' }));
  return f;
}

for (const [label, categoria, expected] of [
  ['equipe', 'equipe', 'equipe'],
  ['participante', 'participante', 'participante'],
  ['cliente antigo sem categoria', undefined, 'participante'],
  ['categoria vazia', '', 'participante'],
]) {
  test(label + ': salva a categoria e mantém inscrição sem pagamento', async () => {
    const h = harness();
    const response = await h.submit(form({ categoria }));
    assert.equal(response.status, 201, await response.clone().text());
    assert.match((await response.json()).registration_id, /^[a-f0-9-]{36}$/);
    const row = h.writes.find(x => x.table === 'inscritos' && x.operation === 'insert').row;
    assert.equal(row.categoria, expected);
    assert.equal(row.pagamento_status, 'pendente');
    assert.equal(row.observacao_admin, '');
    assert.equal(row.comprovante_url, null);
    assert.ok(!h.writes.some(x => x.bucket === 'comprovantes'));
    const tokens = h.writes.find(x => x.table === 'registration_file_tokens' && x.operation === 'insert').row;
    assert.ok(tokens.some(x => x.file_kind === 'foto'));
    assert.ok(!tokens.some(x => x.file_kind === 'comprovante'));
  });
}

for (const [label, options] of [
  ['categoria desconhecida', { categoria: 'admin' }],
  ['equipe sem consentimento', { categoria: 'equipe', noConsent: true }],
  ['equipe com foto inválida', { categoria: 'equipe', invalidPhoto: true }],
  ['menor da equipe sem autorização', { categoria: 'equipe', minor: true }],
]) {
  test(label + ': recusa sem criar inscrição nem documento', async () => {
    const h = harness();
    const response = await h.submit(form(options));
    assert.equal(response.status, 400, await response.clone().text());
    assert.ok(!h.writes.some(x => x.table === 'inscritos' || x.operation === 'upload'));
  });
}

test('menor da equipe com autorização: protege foto e autorização', async () => {
  const h = harness();
  const response = await h.submit(form({ categoria: 'equipe', minor: true, authorization: true }));
  assert.equal(response.status, 201, await response.clone().text());
  const row = h.writes.find(x => x.table === 'inscritos').row;
  assert.equal(row.categoria, 'equipe');
  assert.ok(h.writes.some(x => x.operation === 'upload' && x.bucket === 'autorizacoes'));
});

test('falha ao proteger documento: remove o arquivo e a inscrição parcial da equipe', async () => {
  const h = harness({ tokenFailure: true });
  const response = await h.submit(form({ categoria: 'equipe' }));
  assert.equal(response.status, 500);
  assert.ok(h.writes.some(x => x.operation === 'remove' && x.bucket === 'fotos'));
  assert.ok(h.writes.some(x => x.operation === 'delete' && x.table === 'inscritos'));
});

for (const categoria of ['participante', 'equipe']) {
  for (const sexo of ['homem', 'mulher', 'prefiro_nao_responder']) {
    test(`${categoria}/${sexo}: salva sexo declarado e ignora gravidez oculta`, async () => {
      const h = harness();
      const data = form({ categoria });
      data.set('form_version', '2'); data.set('sexo', sexo);
      if (sexo !== 'mulher') data.set('gestante', 'sim');
      const response = await h.submit(data);
      assert.equal(response.status, 201, await response.clone().text());
      const row = h.writes.find(x => x.table === 'inscritos').row;
      assert.equal(row.sexo, sexo);
      assert.equal(row.gestante, sexo === 'mulher' ? 'nao' : null);
    });
  }
}
for (const [sexo, gestante, field] of [
  ['', 'nao', 'sexo'], ['invalido', 'nao', 'sexo'],
  ['mulher', '', 'gestante'], ['mulher', 'sim', 'gestante'],
]) {
  test(`formulário novo: sexo=${sexo} e gestante=${gestante} retorna erro junto do campo`, async () => {
    const h = harness(); const data = form();
    data.set('form_version', '2'); data.set('sexo', sexo); data.set('gestante', gestante);
    const response = await h.submit(data);
    assert.equal(response.status, 400);
    assert.ok((await response.json()).field_errors[field]);
    assert.ok(!h.writes.some(x => x.table === 'inscritos' || x.operation === 'upload'));
  });
}
for (const duplicate of ['cpf', 'email']) {
  test(`duplicidade de ${duplicate}: aponta o campo sem salvar inscrição`, async () => {
    const h = harness({ duplicate }); const response = await h.submit(form());
    assert.equal(response.status, 400);
    assert.ok((await response.json()).field_errors[duplicate]);
    assert.ok(!h.writes.some(x => x.table === 'inscritos' || x.operation === 'upload'));
  });
}
