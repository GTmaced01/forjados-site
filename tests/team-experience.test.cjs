const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const assert=require('node:assert/strict'),{test,afterEach}=require('node:test'),React=require('react'),{JSDOM}=require('jsdom');
const dom=new JSDOM('<!doctype html><html><body></body></html>',{url:'https://example.test/equipe'});
for(const name of ['window','document','HTMLElement','HTMLInputElement','Event'])globalThis[name]=dom.window[name];
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const {render,fireEvent,cleanup,act}=require('@testing-library/react');
afterEach(cleanup);
const base=path.resolve(__dirname,'..'),cache=new Map();
function load(relative){
  const filename=path.resolve(base,relative);if(cache.has(filename))return cache.get(filename);
  const mod={exports:{}};cache.set(filename,mod.exports);
  const js=ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
  vm.runInThisContext('(function(require,module,exports){'+js+'\n})',{filename})(name=>{
    if(name==='next/image')return ({fill,priority,...props})=>{void fill;void priority;return React.createElement('img',props)};
    if(name==='next/link')return ({prefetch,...props})=>{void prefetch;return React.createElement('a',props)};
    if(name==='gsap')return {registerPlugin(){},matchMedia:()=>({add(){},revert(){}})};
    if(name==='gsap/ScrollTrigger')return {ScrollTrigger:{}};
    if(name.endsWith('.module.css'))return new Proxy({},{get:(_,key)=>key==='__esModule'?false:String(key)});
    if(name.startsWith('.')){const target=path.resolve(path.dirname(filename),name);return load(path.relative(base,target+(fs.existsSync(target+'.tsx')?'.tsx':'.ts')));}
    return require(name);
  },mod,mod.exports);return mod.exports;
}
const {TEAM_AREAS}=load('supabase/functions/_shared/team.ts');
const data=load('app/equipe/_components/team-content.ts');
const Experience=load('app/equipe/_components/TeamExperience.tsx').default;
const {getEditionCountdown,EDITION_START,EDITION_END,EDITION_DATE_LABEL}=load('app/lib/edition.ts');
const Countdown=load('app/_components/EditionCountdown.tsx').default;
test('team presentation has no role catalogue or reserved role names, including FAQ content',()=>{
  assert.equal(data.TEAM_ROLES,undefined);
  assert.equal(data.ROLE_GROUPS,undefined);
  assert.equal(data.TEAM_REGISTRATION_PATH,'/inscricaoequipe');
  assert.equal(data.FORM_STEPS.length,5);
  assert.ok(data.TEAM_FAQ.length>=45);
  assert.equal(new Set(data.TEAM_FAQ.map(q=>q.question)).size,data.TEAM_FAQ.length);
  const view=render(React.createElement(Experience));
  assert.equal(view.container.querySelectorAll('[data-role]').length,0);
  assert.equal(view.container.querySelectorAll('#areas').length,0);
  assert.ok(view.container.querySelector('#preparacao'));
  assert.ok(view.getByRole('heading',{name:'Reserve as datas'}));
  // Exclude labels also used in neutral public text (e.g. health or registration guide).
  const distinctive=TEAM_AREAS.filter(r=>!['saude','guia','outros'].includes(r.value));
  const normalized=data.normalizeSearch(view.container.textContent);
  for(const role of distinctive)assert.ok(!normalized.includes(data.normalizeSearch(role.label)), 'reserved role label absent: '+role.value);
  assert.ok(!normalized.includes('14 areas'));
  assert.ok(view.container.querySelectorAll('a[href="/inscricaoequipe"]').length>=5);
  assert.ok(view.container.querySelector('[data-edition-countdown]'));
  assert.ok(data.TEAM_FAQ.some(q=>q.answer.includes(EDITION_DATE_LABEL)));
});
test('edition countdown uses Brasília calendar day, including exact start and end boundaries',()=>{
  assert.equal(new Date(EDITION_START).toISOString(),'2027-03-12T03:00:00.000Z');
  assert.equal(new Date(EDITION_END).toISOString(),'2027-03-15T03:00:00.000Z');
  assert.deepEqual(getEditionCountdown(EDITION_START-((84*86400+3*3600+2*60+1)*1000)),{status:'upcoming',days:84,hours:3,minutes:2,seconds:1});
  assert.equal(getEditionCountdown(EDITION_START-1).seconds,1);
  assert.deepEqual(getEditionCountdown(EDITION_START),{status:'edition',days:0,hours:0,minutes:0,seconds:0});
  assert.equal(getEditionCountdown(EDITION_END-1).status,'edition');
  assert.deepEqual(getEditionCountdown(EDITION_END),{status:'past',days:0,hours:0,minutes:0,seconds:0});
});
test('countdown updates without reload and changes state at the start and end of the edition',t=>{
  const now=t.mock.method(Date,'now',()=>EDITION_START-2000);
  let tick;
  const startInterval=t.mock.method(window,'setInterval',(callback,delay)=>{assert.equal(delay,1000);tick=callback;return 42;});
  const stopInterval=t.mock.method(window,'clearInterval',id=>assert.equal(id,42));
  const view=render(React.createElement(Countdown));
  assert.equal(startInterval.mock.callCount(),1);
  assert.equal(view.getByRole('timer').getAttribute('aria-label'),'0 dias, 0 horas, 0 minutos e 2 segundos');
  now.mock.mockImplementation(()=>EDITION_START-1000);
  act(()=>tick());
  assert.match(view.getByRole('timer').getAttribute('aria-label'),/1 segundos$/);
  now.mock.mockImplementation(()=>EDITION_START);
  act(()=>document.dispatchEvent(new Event('visibilitychange')));
  assert.ok(view.getByText('Chegou a data da primeira edição!'));
  assert.equal(view.queryByRole('timer'),null);
  now.mock.mockImplementation(()=>EDITION_END);
  act(()=>document.dispatchEvent(new Event('visibilitychange')));
  assert.ok(view.getByText('O período da primeira edição terminou.'));
  view.unmount();
  assert.equal(stopInterval.mock.callCount(),1);
});
test('FAQ search ignores accents and category filters; clear restores all questions',()=>{
  const view=render(React.createElement(Experience));const search=view.getByRole('searchbox',{name:'Pesquisar dúvidas frequentes'});
  assert.equal(view.container.querySelectorAll('details').length,data.TEAM_FAQ.length);
  fireEvent.change(search,{target:{value:'autorizacao pastoral'}});assert.ok(view.container.querySelectorAll('details').length>0);assert.ok(view.container.querySelectorAll('details').length<data.TEAM_FAQ.length);
  fireEvent.click(view.getByRole('button',{name:/Ficha e documentos/}));assert.ok(view.container.querySelectorAll('details').length>0);
  fireEvent.change(search,{target:{value:'zzzzsemresultado'}});assert.ok(view.getByText(/Nenhuma resposta localizada/));
  fireEvent.click(view.getByRole('button',{name:'Limpar filtros'}));assert.equal(view.container.querySelectorAll('details').length,data.TEAM_FAQ.length);
});
test('mobile menu opens, closes with Escape and links to the team registration',()=>{
  const view=render(React.createElement(Experience));const open=view.getByRole('button',{name:'Abrir menu'});fireEvent.click(open);
  assert.equal(view.getByRole('button',{name:'Fechar menu'}).getAttribute('aria-expanded'),'true');
  const nav=view.getByRole('navigation',{name:'Navegação móvel'});assert.ok(nav.querySelector('a[href="/inscricaoequipe"]'));
  fireEvent.keyDown(window,{key:'Escape'});assert.equal(view.getByRole('button',{name:'Abrir menu'}).getAttribute('aria-expanded'),'false');
});

test('team registration bar is inert only while the footer is on screen', t => {
  let notify, observed, disconnected = false;
  const previous = window.IntersectionObserver;
  t.after(() => { window.IntersectionObserver = previous; });
  window.IntersectionObserver = class {
    constructor(callback) { notify = callback; }
    observe(element) { observed = element; }
    disconnect() { disconnected = true; }
  };
  const view = render(React.createElement(Experience));
  const bar = view.getByRole('link', { name: 'INSCRIÇÃO DA EQUIPE' }).parentElement;
  assert.ok(observed.contains(view.getByRole('contentinfo')));
  assert.equal(bar.hasAttribute('inert'), false);
  act(() => notify([{ isIntersecting: true }]));
  assert.equal(bar.hasAttribute('inert'), true);
  assert.ok(!observed.closest('[inert]'));
  act(() => notify([{ isIntersecting: true }, { isIntersecting: false }]));
  assert.equal(bar.hasAttribute('inert'), false);
  view.unmount();
  assert.ok(disconnected);
});

test('authenticated admin footer links to both forms and confirmation without replacing the dashboard', () => {
  const Footer = load('app/_components/TeamFooter.tsx').default;
  const view = render(React.createElement(Footer, { page: 'admin' }));
  const footer = view.getByRole('contentinfo');
  for (const href of ['/inscricao', '/inscricaoequipe', '/confirmacao', '/equipe#duvidas', '/termo-de-ciencia', '/politica-de-privacidade']) {
    const link = footer.querySelector('a[href="' + href + '"]');
    assert.equal(link.target, '_blank');
    assert.equal(link.rel, 'noopener noreferrer');
  }
  assert.equal(footer.querySelector('a[href="#topo"]').target, '');
});

test('a corrected edition updates the countdown and FAQ from the shared configuration',()=>{
  const {validEdition,formatEdition}=load('app/lib/edition.ts');
  const corrected={start_date:'2027-04-09',end_date:'2027-04-11',revision:'new'};
  assert.ok(validEdition(corrected));
  assert.equal(validEdition({start_date:'2027-02-30',end_date:'2027-03-01'}),false);
  assert.equal(validEdition({start_date:'2027-04-11',end_date:'2027-04-09'}),false);
  const label=formatEdition(corrected);
  assert.equal(label,'9, 10 e 11 de abril de 2027');
  assert.ok(data.filterFaq('abril','organizacao',label).some(q=>q.answer.includes(label)));
  assert.equal(getEditionCountdown(Date.parse('2027-04-09T03:00:00Z'),corrected).status,'edition');
  assert.equal(getEditionCountdown(Date.parse('2027-04-12T03:00:00Z'),corrected).status,'past');
  const Provider=load('app/_components/EditionProvider.tsx').default;
  const view=render(React.createElement(Provider,{initial:corrected},React.createElement(Countdown)));
  assert.equal(view.container.querySelector('[data-edition-countdown]').getAttribute('data-edition-start'),corrected.start_date);
  assert.equal(view.container.querySelector('[data-edition-countdown]').getAttribute('data-edition-end'),corrected.end_date);
  assert.ok(view.getByText(label));
  view.unmount();
});
test('admin navigation exposes all five workspaces and updates selected state',()=>{
  const Nav=load('app/admin/_components/AdminNavigation.tsx').default;
  function Shell(){const [area,setArea]=React.useState('registrations');return React.createElement(Nav,{area,onNavigate:setArea,label:'9 a 11 de abril'});}
  const view=render(React.createElement(Shell));
  for(const tab of ['Pagamentos','Mensagens e agendamentos','Documentos','Grupo e edição','Inscrições']){
    const button=view.getByRole('button',{name:tab});
    fireEvent.click(button);
    assert.equal(button.getAttribute('aria-current'),'page');
    assert.equal(view.container.querySelectorAll('[aria-current=page]').length,1);
  }
});
