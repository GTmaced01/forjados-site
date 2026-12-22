const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const { test, afterEach } = require('node:test');
const ts = require('typescript');
const React = require('react');
const { JSDOM } = require('jsdom');

// Render the actual React form in an isolated DOM. Never contact production.
const dom = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://example.test' });
for (const name of ['window', 'document', 'HTMLElement', 'HTMLInputElement', 'Event', 'File', 'FormData']) {
  globalThis[name] = dom.window[name];
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
let animationFrames = [];
globalThis.requestAnimationFrame = callback => { animationFrames.push(callback); return animationFrames.length; };
function flushFrame() { const pending = animationFrames; animationFrames = []; act(() => pending.forEach(callback => callback())); }
dom.window.HTMLElement.prototype.scrollIntoView = function () {};
dom.window.scrollTo = () => {};
const { render, fireEvent, cleanup, act } = require('@testing-library/react');
afterEach(() => { animationFrames = []; cleanup(); });

const cache = new Map();
function load(relative) {
  const filename = path.resolve(__dirname, '..', relative);
  if (cache.has(filename)) return cache.get(filename);
  const mod = { exports: {} };
  cache.set(filename, mod.exports);
  const js = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  vm.runInThisContext('(function(require,module,exports){' + js + '\n})', { filename })(name => {
    if (name === 'next/image') return ({ fill, ...props }) => { void fill; return React.createElement('img', props); };
    if (name === 'next/link') return props => React.createElement('a', props);
    if (name.startsWith('.')) {
      const target = path.resolve(path.dirname(filename), name);
      return load(path.relative(path.resolve(__dirname, '..'), target + (fs.existsSync(target + '.tsx') ? '.tsx' : '.ts')));
    }
    return require(name);
  }, mod, mod.exports);
  return mod.exports;
}
process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://example.test';
const { RegistrationForm } = load('app/inscricao/_components/RegistrationForm.tsx');
const { validateRegistration, prepareRegistration, calcularIdade } = load('app/lib/registration-validation.ts');
function field(view, name) { return view.container.querySelector('[name="' + name + '"]'); }
function change(view, name, value) { fireEvent.change(field(view, name), { target: { value } }); }
function fillValid(view) {
  fireEvent.click(view.getByRole('button',{name:'Preencher manualmente'}));
  for (const [name, value] of Object.entries({
    nome: 'Teste isolado', cpf: '52998224725', telefone: '21999999999', email: 'teste@example.test',
    cep: '', logradouro: 'Rua Teste', numero_endereco: '123', cidade: 'Teste', uf: 'RJ', data_nascimento: '1995-01-01', congrega: 'nao',
    sexo: 'homem', camisa: 'M', alergias: 'Não', medicamentos: 'Não', condicao_saude: 'Não',
    restricao_alimentar: 'Não', contato_emergencia_nome: 'Contato', contato_emergencia_telefone: '21999999999',
  })) change(view, name, value);
  if (field(view, 'participacao_status')) change(view, 'participacao_status', 'indefinido');
  if (field(view, 'equipe_experiencia_saude')) change(view, 'equipe_experiencia_saude', 'nao');
  const photo = new File(['photo'], 'foto.jpg', { type: 'image/jpeg' });
  fireEvent.change(field(view, 'foto'), { target: { files: [photo] } });
  // jsdom does not serialize files set by fireEvent, unlike browser FileList.
  const OriginalFormData = dom.window.FormData;
  globalThis.FormData = class extends OriginalFormData {
    constructor(form) {
      super(form);
      if (form) for (const control of form.querySelectorAll('input[type="file"]')) {
        if (control.files.length) this.set(control.name, control.files[0]);
      }
    }
  };
  fireEvent.click(field(view, 'aceitou_termo'));
  fireEvent.click(field(view, 'aceitou_politica'));
}
for (const categoria of ['participante', 'equipe']) {
  test(categoria + ': enviar vazio mostra todos os erros, obrigatórios e foco na foto', async () => {
    globalThis.FormData = dom.window.FormData;
    let requests = 0; globalThis.fetch = async () => { requests++; throw Error('Unexpected network'); };
    const view = render(React.createElement(RegistrationForm, { categoria }));
    fireEvent.click(view.getByRole('button', { name: 'FINALIZAR INSCRIÇÃO' }));
    flushFrame();
    const invalid = [...view.container.querySelectorAll('[aria-invalid="true"]')];
    assert.equal(invalid.length, categoria === 'equipe' ? 23 : 22);
    for (const control of invalid) {
      assert.ok(control.required, control.name);
      const message = document.getElementById(control.getAttribute('aria-describedby').split(' ').at(-1));
      assert.ok(message && message.textContent.length, control.name);
      assert.ok(view.container.querySelector('label[for="' + control.id + '"]').textContent.includes('*'));
    }
    assert.equal(document.activeElement.id, field(view, 'foto').id);
    assert.equal(requests, 0);
    change(view, 'nome', 'Nome preenchido');
    assert.equal(field(view, 'nome').getAttribute('aria-invalid'), 'false');
    assert.ok(!document.getElementById(field(view, 'nome').id + '-error'));
    assert.ok(view.getByText('forjados.ofc@gmail.com'));
  });
}
test('Sexo controla gravidez e apaga resposta anterior ao alternar escolhas', () => {
  const view = render(React.createElement(RegistrationForm));
  assert.equal(field(view, 'gestante'), null);
  change(view, 'sexo', 'mulher');
  assert.ok(field(view, 'gestante').required);
  change(view, 'gestante', 'sim');
  assert.match(view.getByText(/Conforme o Termo de Ciência/).textContent, /grávidas/);
  assert.ok(view.getByRole('alert').className.includes('bg-[#B71C1C]/10'));
  assert.ok(view.getByText(/Conforme o Termo de Ciência/).className.includes('font-bold'));
  change(view, 'sexo', 'homem');
  assert.equal(field(view, 'gestante'), null);
  change(view, 'sexo', 'mulher');
  assert.equal(field(view, 'gestante').value, '');
  change(view, 'sexo', 'prefiro_nao_responder');
  assert.equal(field(view, 'gestante'), null);
  for (const select of view.container.querySelectorAll('select')) {
    assert.ok(select.className.includes('pr-12'));
    assert.ok(select.parentElement.querySelector('svg.right-4'));
  }
});
test('erros condicionais: igreja e autorização aparecem e deixam de bloquear ao ocultar', () => {
  globalThis.FormData = dom.window.FormData;
  const view = render(React.createElement(RegistrationForm));
  change(view, 'congrega', 'sim');
  change(view, 'data_nascimento', '2015-01-01');
  fireEvent.submit(view.container.querySelector('form'));
  assert.equal(field(view, 'igreja').getAttribute('aria-invalid'), 'true');
  assert.equal(field(view, 'autorizacao_menor').getAttribute('aria-invalid'), 'true');
  change(view, 'congrega', 'nao');
  change(view, 'data_nascimento', '1995-01-01');
  assert.equal(field(view, 'igreja'), null);
  assert.equal(field(view, 'autorizacao_menor'), null);
});
test('dados válidos da equipe enviam sexo sem gravidez oculta e mostram duplicidade sob CPF', async () => {
  const view = render(React.createElement(RegistrationForm, { categoria: 'equipe' }));
  fillValid(view);
  let submitted;
  globalThis.fetch = async (_url, init) => {
    if (_url === '/api/registration-challenge') return { ok: true, json: async () => ({ proof: 'proof-test' }) };
    assert.equal(init.headers['X-Registration-Proof'], 'proof-test');
    submitted = init.body;
    return { ok: false, json: async () => ({ ok: false, error: 'Já existe uma inscrição para este CPF.', field_errors: { cpf: 'Já existe uma inscrição para este CPF.' } }) };
  };
  await act(async () => { fireEvent.submit(view.container.querySelector('form')); });
  flushFrame();
  assert.equal(field(view, 'cpf').getAttribute('aria-invalid'), 'true');
  assert.equal(submitted.get('sexo'), 'homem');
  assert.equal(submitted.get('gestante'), null);
  assert.equal(submitted.get('categoria'), 'equipe');
  assert.equal(submitted.get('form_version'), '6');
  assert.equal(submitted.get('participacao_status'), 'indefinido');
  assert.equal(document.activeElement.id, field(view, 'cpf').id);
  assert.ok(document.getElementById(field(view, 'cpf').id + '-error').textContent.includes('CPF'));
});
test('validação distingue CPF inválido, nascimento impossível e gravidez obrigatória', () => {
  const data = new dom.window.FormData();
  data.set('cpf', '11111111111'); data.set('email', 'invalido'); data.set('data_nascimento', '2026-02-30'); data.set('sexo', 'mulher');
  const errors = validateRegistration(data);
  for (const name of ['cpf', 'email', 'data_nascimento', 'gestante']) assert.ok(errors[name]);
  data.set('sexo', 'homem'); data.set('gestante', 'sim');
  assert.equal(prepareRegistration(data, 'participante').get('gestante'), null);
  assert.equal(calcularIdade('2026-02-30'), -1);
});

for (const categoria of ['participante', 'equipe']) {
  test(categoria + ': caixa pastoral exige documento e dispensa IEST com erro limpo', () => {
    globalThis.FormData = dom.window.FormData;
    const view = render(React.createElement(RegistrationForm, { categoria }));
    assert.equal(field(view, 'autorizacao_pastoral'), null);
    change(view, 'congrega', 'sim');
    assert.ok(view.getByRole('heading', { name: 'Autorização pastoral' }));
    assert.ok(view.getByRole('link', { name: 'Baixar modelo de autorização pastoral' }).href.endsWith('/modelo-autorizacao-pastoral.pdf'));
    change(view, 'igreja', 'Outra Igreja');
    assert.ok(field(view, 'autorizacao_pastoral').required);
    fireEvent.submit(view.container.querySelector('form'));
    assert.equal(field(view, 'autorizacao_pastoral').getAttribute('aria-invalid'), 'true');
    assert.ok(document.getElementById(field(view, 'autorizacao_pastoral').id + '-error'));
    for (const nome of ['I.E.S.T.', 'sal da terra', 'Igreja Evangélica Sal da Terra']) {
      change(view, 'igreja', nome);
      assert.equal(field(view, 'autorizacao_pastoral'), null);
      assert.ok(view.getByText(/Igreja responsável pelo retiro identificada/));
    }
    change(view, 'igreja', 'Outra Igreja');
    assert.ok(field(view, 'autorizacao_pastoral').required);
    assert.equal(field(view, 'autorizacao_pastoral').files.length, 0);
    change(view, 'congrega', 'nao');
    assert.equal(field(view, 'autorizacao_pastoral'), null);
  });
}
test('autorização pastoral válida é enviada e formulário é reiniciado após sucesso', async () => {
  const view = render(React.createElement(RegistrationForm));
  fillValid(view);
  change(view, 'congrega', 'sim');
  change(view, 'igreja', 'Outra Igreja');
  const document = new File(['%PDF-1.7'], 'pastoral.pdf', { type: 'application/pdf' });
  fireEvent.change(field(view, 'autorizacao_pastoral'), { target: { files: [document] } });
  let submitted;
  globalThis.fetch = async (_url, init) => {
    if (_url === '/api/registration-challenge') return { ok: true, json: async () => ({ proof: 'proof-test' }) };
    assert.equal(init.headers['X-Registration-Proof'], 'proof-test');
    submitted = init.body;
    return { ok: true, json: async () => ({ ok: true }) };
  };
  await act(async () => { fireEvent.submit(view.container.querySelector('form')); });
  assert.equal(submitted.get('autorizacao_pastoral').name, 'pastoral.pdf');
  assert.equal(submitted.get('igreja'), 'Outra Igreja');
  assert.equal(field(view, 'autorizacao_pastoral'), null);
  assert.equal(field(view, 'congrega').value, '');
  assert.ok(view.getByRole('status').textContent.includes('Inscrição enviada com sucesso'));
});
test('validação pastoral recusa arquivo inválido, respeita limite e elimina anexo dispensado', () => {
  const data = new dom.window.FormData();
  data.set('congrega', 'sim'); data.set('igreja', 'Outra Igreja');
  assert.ok(validateRegistration(data).autorizacao_pastoral);
  data.set('autorizacao_pastoral', new File(['exe'], 'programa.exe', { type: 'application/octet-stream' }));
  assert.match(validateRegistration(data).autorizacao_pastoral, /PDF/);
  data.set('autorizacao_pastoral', new File([new Uint8Array(5 * 1024 * 1024 + 1)], 'grande.pdf', { type: 'application/pdf' }));
  assert.match(validateRegistration(data).autorizacao_pastoral, /5 MB/);
  data.set('igreja', 'iest');
  assert.equal(validateRegistration(data).autorizacao_pastoral, undefined);
  assert.equal(prepareRegistration(data, 'equipe').get('autorizacao_pastoral'), null);
  data.set('congrega', 'nao'); data.set('igreja', 'Outra Igreja');
  assert.equal(validateRegistration(data).autorizacao_pastoral, undefined);
});

test('participante não mostra perguntas, campos ou checkboxes de equipe', () => {
  const view = render(React.createElement(RegistrationForm));
  assert.equal(view.container.querySelectorAll('[name^="equipe_"]').length, 0);
  assert.equal(view.queryByText('Interesses para a equipe'), null);
});
test('equipe apresenta as 14 áreas e explica que interesse não confirma atuação', () => {
  const view = render(React.createElement(RegistrationForm, { categoria: 'equipe' }));
  const labels = ['Logística','Cozinha','Intercessão','Mídia','Saúde','Encenação','Crianças','Recepção','Guia','Infiltrado','Inimigo','Invisível','Espírito Santo','Outros'];
  for (const label of labels) assert.ok(view.getByRole('checkbox', { name: label }));
  assert.equal(view.container.querySelectorAll('[name="equipe_areas_interesse"]').length, 14);
  assert.ok(view.getByText(/não garantem que você atuará nessas funções/));
});
test('Outros e saúde Sim exigem detalhes; desmarcar ou responder Não elimina campos e erros', () => {
  globalThis.FormData = dom.window.FormData;
  const view = render(React.createElement(RegistrationForm, { categoria: 'equipe' }));
  fireEvent.click(view.getByRole('checkbox', { name: 'Outros' }));
  fireEvent.click(view.getByRole('checkbox', { name: 'Saúde' }));
  change(view, 'equipe_experiencia_saude', 'sim');
  fireEvent.submit(view.container.querySelector('form'));
  assert.equal(field(view, 'equipe_area_outros').getAttribute('aria-invalid'), 'true');
  assert.equal(field(view, 'equipe_experiencia_saude_detalhes').getAttribute('aria-invalid'), 'true');
  change(view, 'equipe_area_outros', 'Apoio musical');
  change(view, 'equipe_experiencia_saude_detalhes', 'Enfermeira');
  fireEvent.click(view.getByRole('checkbox', { name: 'Outros' }));
  change(view, 'equipe_experiencia_saude', 'nao');
  assert.equal(field(view, 'equipe_area_outros'), null);
  assert.equal(field(view, 'equipe_experiencia_saude_detalhes'), null);
  fireEvent.click(view.getByRole('checkbox', { name: 'Outros' }));
  change(view, 'equipe_experiencia_saude', 'sim');
  assert.equal(field(view, 'equipe_area_outros').value, '');
  assert.equal(field(view, 'equipe_experiencia_saude_detalhes').value, '');
});
test('inscrição de equipe envia seleções múltiplas e detalhes de saúde e limpa tudo após sucesso', async () => {
  const view = render(React.createElement(RegistrationForm, { categoria: 'equipe' }));
  fillValid(view);
  for (const label of ['Cozinha', 'Saúde', 'Outros']) fireEvent.click(view.getByRole('checkbox', { name: label }));
  change(view, 'equipe_area_outros', 'Apoio musical');
  change(view, 'equipe_experiencia_saude', 'sim');
  change(view, 'equipe_experiencia_saude_detalhes', 'Técnico em enfermagem');
  let submitted;
  globalThis.fetch = async (_url, init) => { if (_url === '/api/registration-challenge') return { ok: true, json: async () => ({ proof: 'proof-test' }) }; assert.equal(init.headers['X-Registration-Proof'], 'proof-test'); submitted = init.body; return { ok: true, json: async () => ({ ok: true }) }; };
  await act(async () => { fireEvent.submit(view.container.querySelector('form')); });
  assert.deepEqual(submitted.getAll('equipe_areas_interesse'), ['cozinha', 'saude', 'outros']);
  assert.equal(submitted.get('equipe_area_outros'), 'Apoio musical');
  assert.equal(submitted.get('equipe_experiencia_saude_detalhes'), 'Técnico em enfermagem');
  assert.equal(submitted.get('form_version'), '6');
  assert.equal(submitted.get('participacao_status'), 'indefinido');
  assert.equal(view.container.querySelectorAll('[name="equipe_areas_interesse"]:checked').length, 0);
  assert.equal(field(view, 'equipe_experiencia_saude'), null);
  assert.equal(field(view, 'equipe_area_outros'), null);
});

test('saúde só aparece ao marcar Saúde, mantém a posição e limpa a resposta ao desmarcar', () => {
  globalThis.FormData = dom.window.FormData;
  const view = render(React.createElement(RegistrationForm, { categoria: 'equipe' }));
  assert.equal(field(view, 'equipe_experiencia_saude'), null);
  fireEvent.click(view.getByRole('checkbox', { name: 'Cozinha' }));
  assert.equal(field(view, 'equipe_experiencia_saude'), null);
  fireEvent.click(view.getByRole('checkbox', { name: 'Saúde' }));
  const question = field(view, 'equipe_experiencia_saude');
  assert.ok(question.required);
  assert.ok(question.closest('section').contains(view.getByRole('checkbox', { name: 'Saúde' })));
  assert.ok(question.compareDocumentPosition(field(view, 'camisa')) & 4, 'Health question stays before shirt, inside the team section');
  change(view, 'equipe_experiencia_saude', 'sim');
  change(view, 'equipe_experiencia_saude_detalhes', 'Enfermeira');
  fireEvent.click(view.getByRole('checkbox', { name: 'Cozinha' }));
  assert.equal(field(view, 'equipe_experiencia_saude').value, 'sim');
  fireEvent.click(view.getByRole('checkbox', { name: 'Saúde' }));
  assert.equal(field(view, 'equipe_experiencia_saude'), null);
  assert.equal(field(view, 'equipe_experiencia_saude_detalhes'), null);
  const payload = prepareRegistration(new FormData(view.container.querySelector('form')), 'equipe');
  assert.equal(payload.get('equipe_experiencia_saude'), null);
  assert.equal(payload.get('equipe_experiencia_saude_detalhes'), null);
  fireEvent.click(view.getByRole('checkbox', { name: 'Saúde' }));
  assert.equal(field(view, 'equipe_experiencia_saude').value, '');
  assert.equal(field(view, 'equipe_experiencia_saude_detalhes'), null);
});

test('CAPTCHA rejection preserves the form and never sends sensitive data or files', async () => {
  const view = render(React.createElement(RegistrationForm, { categoria: 'participante' }));
  fillValid(view);
  let calls = [];
  globalThis.fetch = async (url, init) => { calls.push({url,body:init.body}); return {ok:false,json:async()=>({error:'Verificação não confirmada.'})}; };
  await act(async()=>fireEvent.submit(view.container.querySelector('form')));
  assert.equal(calls.length,1);
  assert.equal(calls[0].url,'/api/registration-challenge');
  assert.deepEqual(JSON.parse(calls[0].body),{categoria:'participante'});
  assert.equal(field(view,'nome').value,'Teste isolado');
  assert.ok(view.getByText('Verificação não confirmada.'));
});

test('CEP preenche rua, bairro, cidade e UF; número continua obrigatório',async()=>{
 const view=render(React.createElement(RegistrationForm));let paths=[];
 globalThis.fetch=async url=>{paths.push(url);return {ok:true,json:async()=>({results:[{cep:'01001-000',logradouro:'Praça da Sé',bairro:'Sé',cidade:'São Paulo',uf:'SP',referencia:''}]})};};
 await act(async()=>change(view,'cep','01001000'));
 assert.deepEqual(paths,['/api/cep?cep=01001000']);assert.equal(field(view,'logradouro').value,'Praça da Sé');assert.equal(field(view,'cidade').value,'São Paulo');assert.equal(field(view,'uf').value,'SP');assert.equal(field(view,'numero_endereco').value,'');
 assert.ok(validateRegistration(new FormData(view.container.querySelector('form'))).numero_endereco);
});
test('Não sei meu CEP permite pesquisa e seleção; falha permite preenchimento manual',async()=>{
 const view=render(React.createElement(RegistrationForm));fireEvent.click(view.getByRole('button',{name:'Não sei meu CEP'}));
 fireEvent.change(view.getByLabelText('Estado para pesquisa'),{target:{value:'RJ'}});fireEvent.change(view.getByLabelText('Cidade para pesquisa'),{target:{value:'Rio de Janeiro'}});fireEvent.change(view.getByLabelText('Rua para pesquisa'),{target:{value:'Rua Teste'}});
 globalThis.fetch=async()=>({ok:true,json:async()=>({results:[{cep:'20000-000',logradouro:'Rua Teste',bairro:'Centro',cidade:'Rio de Janeiro',uf:'RJ',referencia:''}]})});
 await act(async()=>fireEvent.click(view.getByRole('button',{name:'Pesquisar CEP'})));
 fireEvent.click(view.getByRole('button',{name:/20000-000/}));assert.equal(field(view,'cep').value,'20000-000');
 globalThis.fetch=async()=>({ok:false,json:async()=>({error:'Consulta indisponível'})});
 await act(async()=>change(view,'cep','99999999'));assert.ok(view.getByText('Consulta indisponível'));
 fireEvent.click(view.getByRole('button',{name:'Preencher manualmente'}));change(view,'cep','');
 assert.equal(field(view,'cep').required,false);assert.equal(field(view,'cep_manual').value,'true');
});

test('team participation question has 3 options, absent from participant form',()=>{
 const t=render(React.createElement(RegistrationForm,{categoria:'equipe'}));
 assert.deepEqual([...field(t,'participacao_status').options].map(o=>o.value),['','sim','nao','indefinido']);
 assert.ok(field(t,'participacao_status').required);t.unmount();
 const p=render(React.createElement(RegistrationForm,{categoria:'participante'}));assert.equal(field(p,'participacao_status'),null);
});

const Confirmation=load('app/confirmacao/ParticipationConfirmation.tsx').default;
test('confirmation missing CPF displays a direct link to team registration',async()=>{
 globalThis.fetch=async()=>({ok:true,json:async()=>({found:false})});
 const view=render(React.createElement(Confirmation,{deadline:'2027-03-05'}));
 assert.ok(view.getByText('05/03/2027'));change(view,'cpf','52998224725');
 await act(async()=>fireEvent.click(view.getByRole('button',{name:'LOCALIZAR INSCRIÇÃO'})));
 assert.equal(view.getByRole('link',{name:'PREENCHER FICHA'}).getAttribute('href'),'/inscricaoequipe');
});
test('confirmation shows previous answer and allows changing it without creating a second registration',async()=>{
 const calls=[];globalThis.fetch=async(_url,init)=>{const body=JSON.parse(init.body);calls.push(body);return{ok:true,json:async()=>body.action==='lookup'?{found:true,answer:'nao',ticket:'ticket',token:'token'}:{ok:true,answer:body.answer}};};
 const view=render(React.createElement(Confirmation,{deadline:'2027-03-05'}));change(view,'cpf','52998224725');
 await act(async()=>fireEvent.click(view.getByRole('button',{name:'LOCALIZAR INSCRIÇÃO'})));
 assert.ok(view.getByText('Não participará'));fireEvent.click(view.getByRole('button',{name:'ALTERAR RESPOSTA'}));fireEvent.click(view.getByRole('radio',{name:/Sim, vou participar/}));
 await act(async()=>fireEvent.click(view.getByRole('button',{name:'SALVAR MINHA RESPOSTA'})));
 assert.ok(view.getByText('Resposta registrada!'));assert.deepEqual(calls[1],{action:'save',ticket:'ticket',token:'token',answer:'sim'});
});
for(const answer of [null,'indefinido'])test('confirmation allows previously undecided/unanswered team member to answer: '+answer,async()=>{
 globalThis.fetch=async()=>({ok:true,json:async()=>({found:true,answer,ticket:'ticket',token:'token'})});
 const view=render(React.createElement(Confirmation,{deadline:'2027-03-05'}));change(view,'cpf','52998224725');
 await act(async()=>fireEvent.click(view.getByRole('button',{name:'LOCALIZAR INSCRIÇÃO'})));assert.ok(view.getByRole('radio',{name:/Não vou participar/}));assert.ok(view.getByRole('button',{name:'SALVAR MINHA RESPOSTA'}).disabled);
});

test('convite e QR aparecem só após sucesso de participante e um toque abre o grupo',async()=>{
 const ticket=crypto.randomUUID();
 const view=render(React.createElement(RegistrationForm));
 const group=()=>view.queryByRole("button",{name:"Entrar no grupo do WhatsApp"});
 assert.equal(group(),null);
 fillValid(view);
 globalThis.fetch=async url=>({ok:true,json:async()=>url==='/api/registration-challenge'?{proof:'ok'}:{ok:true,whatsapp_ticket:ticket}});
 await act(async()=>{fireEvent.submit(view.container.querySelector('form'))});
 assert.ok(group());
 assert.ok(view.container.querySelector('details svg'));
 const original=window.open;
 let redirect,target;
 window.open=()=>({location:{replace:link=>{redirect=link}},close(){}});
 try{
  globalThis.fetch=async (url,init)=>{target=init.body;return {ok:true,json:async()=>({link:'https://chat.whatsapp.com/AAAAAAAAAAAAAAAAAAAAAA'})}};
  await act(async()=>{fireEvent.click(group())});
  assert.equal(target,ticket);
  assert.equal(redirect,'https://chat.whatsapp.com/AAAAAAAAAAAAAAAAAAAAAA');
 }finally{window.open=original}
});
test('link pessoal no QR ou lembrete funciona na ficha de participante e é ignorado pela equipe',()=>{
 const ticket=crypto.randomUUID();
 window.history.replaceState(null,"","/inscricao#convite="+ticket);
 try{
  const view=render(React.createElement(RegistrationForm,{categoria:'equipe'}));
  assert.equal(view.queryByText('Entrar no grupo do WhatsApp'),null);
  view.rerender(React.createElement(RegistrationForm,{categoria:'participante'}));
  assert.ok(view.getByText('Entrar no grupo do WhatsApp'));
 }finally{window.history.replaceState(null,"","/")}
});
test('WhatsApp: link de lembrete individual, DDD 55 e estados sem misturar a equipe',()=>{
 const {inviteMessage,groupStatus}=load('app/lib/whatsapp-group.ts');
 const person={nome:'Ana Teste',telefone:'(55) 99999-0000',categoria:'participante'};
 const ticket=crypto.randomUUID();
 const url=new URL(inviteMessage(person,ticket));
 assert.equal(url.pathname,'/5555999990000');
 assert.ok(url.searchParams.get("text").includes('/inscricao#convite='+ticket));
 assert.equal(groupStatus(person),'pendente');
 assert.equal(groupStatus({...person,whatsapp_aberto_em:'2026'}),'aberto');
 assert.equal(groupStatus({...person,whatsapp_confirmado_em:'2026'}),'confirmado');
 assert.equal(groupStatus({...person,categoria:'equipe'}),null);
 assert.throws(()=>inviteMessage({...person,categoria:'equipe'},ticket));
});

test('painel configura o link, conta somente participantes e separa quem aguarda confirmação',async()=>{
 const { GroupSettings, GroupActions }=load('app/admin/_components/WhatsAppGroup.tsx');
 const rows=[{id:'1',categoria:'participante'},{id:'2',categoria:'participante',whatsapp_aberto_em:'2026-12-20'},{id:'3',categoria:'participante',whatsapp_confirmado_em:'2026-12-20'},{id:'4',categoria:'equipe'}];
 let payload,enabled,selected;
 const link='https://chat.whatsapp.com/AAAAAAAAAAAAAAAAAAAAAA';
 const request=async(query,init)=>{
  if(!init)return {json:async()=>({enabled:false,invite_url:null,revision:'old'})};
  payload=JSON.parse(init.body);
  return {json:async()=>({enabled:true,invite_url:payload.link,revision:'new'})};
 };
 const props={request,rows,complete:true,onEnabled:value=>{enabled=value},filter:'todos',onFilter:value=>{selected=value}};
 const view=render(React.createElement(GroupSettings,props));
 await act(async()=>{});
 assert.equal(enabled,false);
 assert.ok(view.getByRole('heading',{name:'Grupo do WhatsApp'}));
 fireEvent.change(view.getByLabelText('Link de convite do WhatsApp'),{target:{value:link}});
 fireEvent.click(view.getByRole('checkbox'));
 await act(async()=>{fireEvent.click(view.getByText('Salvar configuração'))});
 assert.deepEqual(payload,{action:'whatsapp-settings',enabled:true,link,revision:'old'});
 assert.equal(enabled,true);
 assert.ok(view.getByText('Exportar todos sem confirmação (2)'));
 fireEvent.click(view.getByText('Convite acessado'));
 assert.equal(selected,'aberto');
 view.rerender(React.createElement(GroupActions,{item:rows[3],enabled,request}));
 assert.equal(view.container.innerHTML,'');
});
