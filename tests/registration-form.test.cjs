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
  for (const [name, value] of Object.entries({
    nome: 'Teste isolado', cpf: '52998224725', telefone: '21999999999', email: 'teste@example.test',
    endereco: 'Rua Teste', cidade: 'Teste', data_nascimento: '1995-01-01', congrega: 'nao',
    sexo: 'homem', camisa: 'M', alergias: 'Não', medicamentos: 'Não', condicao_saude: 'Não',
    restricao_alimentar: 'Não', contato_emergencia_nome: 'Contato', contato_emergencia_telefone: '21999999999',
  })) change(view, name, value);
  const photo = new File(['photo'], 'foto.jpg', { type: 'image/jpeg' });
  fireEvent.change(field(view, 'foto'), { target: { files: [photo] } });
  // jsdom does not serialize files set by fireEvent, unlike browser FileList.
  const OriginalFormData = dom.window.FormData;
  globalThis.FormData = class extends OriginalFormData {
    constructor(form) { super(form); if (form && field(view, 'foto').files.length) this.set('foto', photo); }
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
    assert.equal(invalid.length, 19);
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
    submitted = init.body;
    return { ok: false, json: async () => ({ ok: false, error: 'Já existe uma inscrição para este CPF.', field_errors: { cpf: 'Já existe uma inscrição para este CPF.' } }) };
  };
  await act(async () => { fireEvent.submit(view.container.querySelector('form')); });
  flushFrame();
  assert.equal(field(view, 'cpf').getAttribute('aria-invalid'), 'true');
  assert.equal(submitted.get('sexo'), 'homem');
  assert.equal(submitted.get('gestante'), null);
  assert.equal(submitted.get('categoria'), 'equipe');
  assert.equal(submitted.get('form_version'), '2');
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
