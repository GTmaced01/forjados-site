const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const ts = require('typescript');
const source = fs.readFileSync(require('node:path').resolve(__dirname, '../supabase/functions/submit-registration/index.ts'), 'utf8').replace(/^import .*;\r?\n/gm, '');
const javascript = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText;
const churchSource = fs.readFileSync(require('node:path').resolve(__dirname, '../supabase/functions/_shared/church.ts'), 'utf8');
const church = {};
vm.runInNewContext(ts.transpileModule(churchSource, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports: church });
const teamSource = fs.readFileSync(require('node:path').resolve(__dirname, '../supabase/functions/_shared/team.ts'), 'utf8');
const team = {};
vm.runInNewContext(ts.transpileModule(teamSource, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText, { exports: team });

const addressModule={};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(require('node:path').resolve(__dirname,'../supabase/functions/_shared/address.ts'),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,{exports:addressModule});
const proofModule = {};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(require('node:path').resolve(__dirname, '../supabase/functions/_shared/registration-proof.ts'), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText, { exports: proofModule, crypto, TextEncoder, Uint8Array });
const proofSecret = 'a'.repeat(64);
function harness({ tokenFailure = false, duplicate = '', rateLimit = true, limiterError = false, invite = null } = {}) {
  const writes = [];
  let handler;
  const consumed = new Set();
  const client = {
    rpc(name, args) {
      writes.push({ operation:'rpc', name, args });
      if(name==='issue_participant_invite')return {abortSignal:async()=>{if(invite instanceof Error) throw invite;return {data:invite,error:null}}};
      if(name==='open_participant_invite')return {data:invite,error:null};
      if(name==='registration_consume_challenge'){ const prior=consumed.has(args.p_nonce); consumed.add(args.p_nonce);return {data:!prior,error:null}; }
      return {data: rateLimit, error: limiterError ? {message: 'unavailable'} : null};
    },
    from(table) {
      let matchField = '';
      const q = {
        select() { return q; }, eq(field) { matchField = field; return q; }, gte() { return q; }, ilike(field) { matchField = field; return q; },
        limit() { return Promise.resolve({ data: duplicate === matchField ? [{ id: 'existing' }] : [], error: null }); },
        maybeSingle() { return Promise.resolve({ data: { secret_value: proofSecret }, error: null }); },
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
    requiresPastoralAuthorization: church.requiresPastoralAuthorization,
    parseTeamDetails: team.parseTeamDetails,
    parseAddress: addressModule.parseAddress,
    verifyRegistrationProof: proofModule.verifyRegistrationProof,
    Deno: { env: { get: (name) => name === 'SUPABASE_URL' ? 'https://example.supabase.co' : 'mock-secret' }, serve: (fn) => { handler = fn; } },
    crypto: globalThis.crypto, File, Request, Response, FormData, TextEncoder, URL, Uint8Array, AbortSignal,
    console: { error() {} },
  });
  return { writes, handler, submit: async (body, proof) => {
    if (proof === undefined) proof = await proofModule.issueRegistrationProof(proofSecret, body.get('categoria') === 'equipe' ? 'equipe' : 'participante');
    return handler(new Request('https://example.supabase.co/submit-registration', { method: 'POST', body, headers: { Origin: 'https://forjados-site-theta.vercel.app', ...(proof ? {'X-Registration-Proof':proof} : {}) } }));
  } };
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

for (const nome of ['IEST', 'iest', 'I.E.S.T.', 'I E S T', 'IEST - Sede', 'Sal da Terra', ' SAL DA TERRA ', 'Igreja Evangélica Sal da Terra', 'igreja evangelica sal da terra', 'Igreja Sal da Terra', 'Ig. Ev. Sal da Terra', 'sal-da-terra', 'saldaterra']) {
  test('igreja responsável dispensa autorização: ' + nome, async () => {
    const h = harness(); const data = form();
    data.set('congrega', 'sim'); data.set('igreja', nome);
    // Exemption also ignores an obsolete or invalid file sent by a cached client.
    data.set('autorizacao_pastoral', new File(['inválido'], 'obsoleto.pdf'));
    const response = await h.submit(data);
    assert.equal(response.status, 201, await response.clone().text());
    const row = h.writes.find(x => x.table === 'inscritos').row;
    assert.equal(row.igreja, nome.trim());
    assert.equal(row.autorizacao_pastoral_url, null);
    assert.ok(!h.writes.some(x => x.operation === 'upload' && x.bucket === 'autorizacoes'));
  });
}
for (const nome of ['Outra Igreja', 'Terra Santa', 'Sal e Luz', 'Igreja Batista Sal da Terra', 'Não sou da IEST', 'Outra comunidade - antiga Sal da Terra']) {
  test('outra igreja exige autorização mesmo sem versão nova: ' + nome, async () => {
    const h = harness(); const data = form();
    data.set('congrega', 'sim'); data.set('igreja', nome);
    const response = await h.submit(data);
    assert.equal(response.status, 400);
    assert.ok((await response.json()).field_errors.autorizacao_pastoral);
    assert.ok(!h.writes.some(x => x.table === 'inscritos' || x.operation === 'upload'));
  });
}
for (const categoria of ['equipe', 'participante']) {
  test(categoria + ': menor de outra igreja protege as duas autorizações separadamente', async () => {
    const h = harness(); const data = form({ categoria, minor: true, authorization: true });
    data.set('congrega', 'sim'); data.set('igreja', 'Outra Igreja');
    data.set('autorizacao_pastoral', new File(['%PDF-1.7 autorização pastoral'], 'pastoral.pdf', { type: 'application/pdf' }));
    const response = await h.submit(data);
    assert.equal(response.status, 201, await response.clone().text());
    const row = h.writes.find(x => x.table === 'inscritos').row;
    assert.ok(row.autorizacao_pastoral_url.includes('/registration-file?token='));
    assert.notEqual(row.autorizacao_menor_url, row.autorizacao_pastoral_url);
    const files = h.writes.filter(x => x.operation === 'upload' && x.bucket === 'autorizacoes');
    assert.equal(files.length, 2);
    assert.notEqual(files[0].path, files[1].path);
    const tokens = h.writes.find(x => x.table === 'registration_file_tokens' && x.operation === 'insert').row;
    assert.ok(tokens.some(x => x.file_kind === 'pastoral' && x.bucket_id === 'autorizacoes'));
    assert.ok(tokens.some(x => x.file_kind === 'autorizacao'));
  });
}
for (const [label, file] of [
  ['assinatura de arquivo inválida', new File(['inválido'], 'pastoral.pdf', { type: 'application/pdf' })],
  ['arquivo maior que 5 MB', new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'pastoral.pdf', { type: 'application/pdf' })],
]) {
  test('autorização pastoral recusa ' + label, async () => {
    const h = harness(); const data = form();
    data.set('congrega', 'sim'); data.set('igreja', 'Outra Igreja'); data.set('autorizacao_pastoral', file);
    const response = await h.submit(data);
    assert.equal(response.status, 400);
    assert.ok((await response.json()).field_errors.autorizacao_pastoral);
    assert.ok(!h.writes.some(x => x.table === 'inscritos' || x.operation === 'upload'));
  });
}
test('falha ao proteger autorização pastoral remove todos os anexos e inscrição parcial', async () => {
  const h = harness({ tokenFailure: true }); const data = form({ minor: true, authorization: true });
  data.set('congrega', 'sim'); data.set('igreja', 'Outra Igreja');
  data.set('autorizacao_pastoral', new File(['%PDF-1.7'], 'pastoral.pdf', { type: 'application/pdf' }));
  assert.equal((await h.submit(data)).status, 500);
  const uploaded = h.writes.filter(x => x.operation === 'upload');
  const removed = h.writes.filter(x => x.operation === 'remove');
  assert.equal(uploaded.length, 3);
  for (const upload of uploaded) assert.ok(removed.some(x => x.bucket === upload.bucket && x.paths.includes(upload.path)));
  assert.ok(h.writes.some(x => x.operation === 'delete' && x.table === 'inscritos'));
});

test('equipe: salva múltiplos interesses, Outros e experiência de saúde como informações distintas', async () => {
  const h = harness(); const data = form({ categoria: 'equipe' });
  data.set('form_version', '4'); data.set('sexo', 'homem');
  for (const area of ['saude', 'cozinha', 'outros', 'cozinha']) data.append('equipe_areas_interesse', area);
  data.set('equipe_area_outros', ' Apoio musical ');
  data.set('equipe_experiencia_saude', 'sim');
  data.set('equipe_experiencia_saude_detalhes', ' Técnica em enfermagem, 4 anos de experiência ');
  const response = await h.submit(data);
  assert.equal(response.status, 201, await response.clone().text());
  const row = h.writes.find(x => x.table === 'inscritos').row;
  assert.deepEqual(Array.from(row.equipe_areas_interesse), ['cozinha', 'saude', 'outros']);
  assert.equal(row.equipe_area_outros, 'Apoio musical');
  assert.equal(row.equipe_experiencia_saude, true);
  assert.equal(row.equipe_experiencia_saude_detalhes, 'Técnica em enfermagem, 4 anos de experiência');
});
test('equipe sem Saúde descarta resposta de saúde e campos antigos ocultos', async () => {
  const h = harness(); const data = form({ categoria: 'equipe' });
  data.set('form_version', '4'); data.set('sexo', 'homem'); data.set('equipe_experiencia_saude', 'nao');
  data.set('equipe_experiencia_saude_detalhes', 'informação antiga que deve ser descartada');
  data.set('equipe_area_outros', 'informação antiga que deve ser descartada');
  assert.equal((await h.submit(data)).status, 201);
  const row = h.writes.find(x => x.table === 'inscritos').row;
  assert.equal(row.equipe_areas_interesse.length, 0);
  assert.equal(row.equipe_area_outros, null);
  assert.equal(row.equipe_experiencia_saude, null);
  assert.equal(row.equipe_experiencia_saude_detalhes, null);
});
test('participante ignora campos de equipe mesmo se forem enviados manualmente', async () => {
  const h = harness(); const data = form({ categoria: 'participante' });
  data.set('equipe_areas_interesse', 'outros'); data.set('equipe_area_outros', 'Guia');
  data.set('equipe_experiencia_saude', 'sim'); data.set('equipe_experiencia_saude_detalhes', 'Médico');
  assert.equal((await h.submit(data)).status, 201);
  const row = h.writes.find(x => x.table === 'inscritos').row;
  for (const name of ['equipe_areas_interesse','equipe_area_outros','equipe_experiencia_saude','equipe_experiencia_saude_detalhes']) assert.equal(row[name], null);
});
test('equipe em formulário antigo mantém informação não perguntada como NULL', async () => {
  const h = harness();
  assert.equal((await h.submit(form({ categoria: 'equipe' }))).status, 201);
  const row = h.writes.find(x => x.table === 'inscritos').row;
  assert.equal(row.equipe_experiencia_saude, null);
  assert.equal(row.equipe_areas_interesse, null);
});
for (const [label, entries, error] of [
  ['área inexistente', [['equipe_areas_interesse', 'administrador']], 'equipe_areas_interesse'],
  ['Outros sem descrição', [['equipe_areas_interesse', 'outros']], 'equipe_area_outros'],
  ['Outros muito longo', [['equipe_areas_interesse', 'outros'], ['equipe_area_outros', 'a'.repeat(241)]], 'equipe_area_outros'],
  ['saúde não respondida', [['equipe_experiencia_saude', '']], 'equipe_experiencia_saude'],
  ['resposta de saúde inválida', [['equipe_experiencia_saude', 'talvez']], 'equipe_experiencia_saude'],
  ['saúde Sim sem detalhes', [['equipe_experiencia_saude', 'sim']], 'equipe_experiencia_saude_detalhes'],
  ['detalhes de saúde muito longos', [['equipe_experiencia_saude', 'sim'], ['equipe_experiencia_saude_detalhes', 'a'.repeat(1001)]], 'equipe_experiencia_saude_detalhes'],
]) {
  test('equipe: recusa ' + label + ' antes de criar arquivos ou inscrição', async () => {
    const h = harness(); const data = form({ categoria: 'equipe' });
    data.set('form_version', '4'); data.set('sexo', 'homem'); data.set('equipe_experiencia_saude', 'nao');
    if (error.startsWith('equipe_experiencia_saude')) data.set('equipe_areas_interesse', 'saude');
    for (const [key, value] of entries) data.set(key, value);
    const response = await h.submit(data);
    assert.equal(response.status, 400);
    assert.ok((await response.json()).field_errors[error]);
    assert.ok(!h.writes.some(x => x.table === 'inscritos' || x.operation === 'upload'));
  });
}

for (const stale of [false, true]) {
  test('equipe sem interesse em Saúde não exige resposta e ignora resposta oculta: ' + stale, async () => {
    const h = harness(); const data = form({ categoria: 'equipe' });
    data.set('form_version', '4'); data.set('sexo', 'homem'); data.set('equipe_areas_interesse', 'cozinha');
    if (stale) { data.set('equipe_experiencia_saude', 'sim'); data.set('equipe_experiencia_saude_detalhes', 'resposta antiga'); }
    const response = await h.submit(data);
    assert.equal(response.status, 201, await response.clone().text());
    const row = h.writes.find(x => x.table === 'inscritos').row;
    assert.deepEqual(Array.from(row.equipe_areas_interesse), ['cozinha']);
    assert.equal(row.equipe_experiencia_saude, null);
    assert.equal(row.equipe_experiencia_saude_detalhes, null);
  });
}
test('interesse em Saúde permite Não e descarta detalhes ocultos', async () => {
  const h = harness(); const data = form({ categoria: 'equipe' });
  data.set('form_version', '4'); data.set('sexo', 'homem'); data.set('equipe_areas_interesse', 'saude');
  data.set('equipe_experiencia_saude', 'nao'); data.set('equipe_experiencia_saude_detalhes', 'resposta antiga');
  assert.equal((await h.submit(data)).status, 201);
  const row = h.writes.find(x => x.table === 'inscritos').row;
  assert.equal(row.equipe_experiencia_saude, false);
  assert.equal(row.equipe_experiencia_saude_detalhes, null);
});

test('limite de tentativas recusa inscrição antes de ler dados ou armazenar anexos', async () => {
  const h = harness({ rateLimit: false });
  const r = await h.submit(form());
  assert.equal(r.status, 429);
  assert.ok(h.writes.some(x => x.name === 'registration_reserve_attempt'));
  assert.ok(!h.writes.some(x => x.operation === 'upload' || x.table === 'inscritos'));
});
test('indisponibilidade do limitador bloqueia submissão', async () => {
  const h = harness({ limiterError: true });
  assert.equal((await h.submit(form())).status, 503);
  assert.ok(!h.writes.some(x => x.operation === 'upload' || x.table === 'inscritos'));
});
test('upload excessivo é interrompido antes de armazenar qualquer documento', async () => {
  const h = harness();
  const data = form();
  data.set('foto', new File([new Uint8Array(22 * 1024 * 1024)], 'grande.jpg', { type: 'image/jpeg' }));
  assert.equal((await h.submit(data)).status, 413);
  assert.ok(!h.writes.some(x => x.operation === 'upload' || x.table === 'inscritos'));
});

test('CAPTCHA proof is required, authentic, current, category-bound and single-use', async () => {
  const h = harness();
  const expired = await proofModule.issueRegistrationProof(proofSecret,'participante',Date.now()-301000);
  const wrong = await proofModule.issueRegistrationProof('b'.repeat(64),'participante');
  const otherCategory = await proofModule.issueRegistrationProof(proofSecret,'equipe');
  for(const proof of ['', 'malformed', expired, wrong, otherCategory]){
    assert.equal((await h.submit(form(), proof)).status,403);
  }
  assert.ok(!h.writes.some(x=>x.operation==='upload'||x.table==='inscritos'));
  const proof=await proofModule.issueRegistrationProof(proofSecret,'participante');
  assert.equal((await h.submit(form(),proof)).status,201);
  assert.equal((await h.submit(form(),proof)).status,403);
  assert.equal(h.writes.filter(x=>x.table==='inscritos'&&x.operation==='insert').length,1);
});

test('new form stores structured address and retains legacy address text',async()=>{
 const h=harness(),f=form();f.set('form_version','5');f.set('sexo','homem');
 for(const [k,v] of Object.entries({cep:'01001-000',logradouro:'Praça da Sé',numero_endereco:'123',bairro:'Sé',cidade:'São Paulo',uf:'SP',complemento:'Apto 2'}))f.set(k,v);
 const r=await h.submit(f);assert.equal(r.status,201,await r.clone().text());const row=h.writes.find(x=>x.table==='inscritos'&&x.operation==='insert').row;
 assert.equal(row.cep,'01001-000');assert.equal(row.numero_endereco,'123');assert.match(row.endereco,/Praça da Sé, 123/);assert.equal(row.uf,'SP');
});
test('v5 rejects missing number or invalid CEP before uploading documents',async()=>{
 const h=harness(),f=form();f.set('form_version','5');f.set('cep','999');f.set('logradouro','Rua Teste');f.set('uf','RJ');f.set('sexo','homem');
 assert.equal((await h.submit(f)).status,400);assert.ok(!h.writes.some(x=>x.operation==='upload'||x.table==='inscritos'));
});

function teamV6(status,category='equipe') {
 const f=form({categoria:category});f.set('form_version','6');f.set('sexo','homem');
 for(const [k,v] of Object.entries({cep:'01001-000',logradouro:'Rua Teste',numero_endereco:'123',bairro:'Centro',cidade:'Teste',uf:'SP'}))f.set(k,v);
 if(status!==undefined)f.set('participacao_status',status);return f;
}
for(const status of ['sim','nao','indefinido'])test('team v6 stores participation '+status,async()=>{
 const h=harness(),r=await h.submit(teamV6(status));assert.equal(r.status,201,await r.clone().text());const row=h.writes.find(x=>x.table==='inscritos'&&x.operation==='insert').row;assert.equal(row.participacao_status,status);assert.equal(row.participacao_origem,'ficha');assert.ok(row.participacao_atualizada_em);
});
for(const status of [undefined,'invalid'])test('team v6 rejects invalid/missing participation '+status,async()=>{
 const h=harness(),r=await h.submit(teamV6(status));assert.equal(r.status,400);assert.ok((await r.json()).field_errors.participacao_status);assert.ok(!h.writes.some(x=>x.operation==='upload'||x.table==='inscritos'));
});
test('participant cannot set team participation',async()=>{
 const h=harness(),f=teamV6('sim','participante');f.set('form_version','5');const r=await h.submit(f);assert.equal(r.status,201,await r.clone().text());const row=h.writes.find(x=>x.table==='inscritos'&&x.operation==='insert').row;assert.equal(row.participacao_status??null,null);
});

test('WhatsApp: só participante recebe convite e a indisponibilidade não desfaz a inscrição',async()=>{
 const invite=crypto.randomUUID();
 for(const categoria of ['equipe','participante']){
  const h=harness({invite});
  const response=await h.submit(form({categoria}));
  assert.equal(response.status,201);
  assert.equal((await response.json()).whatsapp_ticket,categoria==='equipe'?undefined:invite);
  assert.equal(h.writes.some(w=>w.name==='issue_participant_invite'),categoria==='participante');
 }
 const broken=harness({invite:new Error('offline')});
 const response=await broken.submit(form());
 assert.equal(response.status,201);
 assert.equal((await response.json()).whatsapp_ticket,undefined);
});
test('WhatsApp: link exige código válido, com origem permitida e resposta sem cache',async()=>{
 const open=(h,ticket,origin='https://forjados-site-theta.vercel.app')=>h.handler(new Request('https://example.test/submit-registration?action=whatsapp',{method:'POST',headers:{origin,'Content-Type':'text/plain'},body:ticket}));
 const code=crypto.randomUUID();
 const invite='https://chat.whatsapp.com/AAAAAAAAAAAAAAAAAAAAAA';
 const h=harness({invite});
 assert.equal((await open(h,code,'https://example.org')).status,403);
 assert.equal((await open(h,'telefone')).status,400);
 assert.equal(h.writes.length,0);
 assert.equal((await open(harness(),code)).status,410);
 const response=await open(h,code);
 assert.equal(response.headers.get('cache-control'),'no-store');
 assert.equal((await response.json()).link,invite);
 assert.deepEqual(Object.keys(h.writes[0].args),['p_ticket']);
});
