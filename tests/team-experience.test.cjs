const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),ts=require('typescript');
const assert=require('node:assert/strict'),{test,afterEach}=require('node:test'),React=require('react'),{JSDOM}=require('jsdom');
const dom=new JSDOM('<!doctype html><html><body></body></html>',{url:'https://example.test/equipe'});
for(const name of ['window','document','HTMLElement','HTMLInputElement','Event'])globalThis[name]=dom.window[name];
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const {render,fireEvent,cleanup}=require('@testing-library/react');
afterEach(cleanup);
const base=path.resolve(__dirname,'..'),cache=new Map();
function load(relative){
  const filename=path.resolve(base,relative);if(cache.has(filename))return cache.get(filename);
  const mod={exports:{}};cache.set(filename,mod.exports);
  const js=ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
  vm.runInThisContext('(function(require,module,exports){'+js+'\n})',{filename})(name=>{
    if(name==='next/image')return ({fill,priority,...props})=>{void fill;void priority;return React.createElement('img',props)};
    if(name==='next/link')return ({...props})=>React.createElement('a',props);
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
test('the team landing page describes every existing form area and has no conflicting registration path',()=>{
  assert.deepEqual(data.TEAM_ROLES.map(r=>r.value),TEAM_AREAS.map(r=>r.value));
  assert.ok(data.TEAM_ROLES.every(r=>r.description.length>30&&r.commitment.length>20));
  assert.equal(data.TEAM_REGISTRATION_PATH,'/inscricaoequipe');
  assert.equal(data.FORM_STEPS.length,5);
  assert.ok(data.TEAM_FAQ.length>=45);
  assert.equal(new Set(data.TEAM_FAQ.map(q=>q.question)).size,data.TEAM_FAQ.length);
});
test('role category filters show exactly matching areas and all roles can be restored',()=>{
  const view=render(React.createElement(Experience));assert.equal(view.container.querySelectorAll('[data-role]').length,14);
  fireEvent.click(view.getByRole('button',{name:'Cuidado e oração'}));assert.deepEqual([...view.container.querySelectorAll('[data-role]')].map(el=>el.dataset.role),['intercessao','saude','criancas']);
  fireEvent.click(view.getByRole('button',{name:/Todas as áreas/}));assert.equal(view.container.querySelectorAll('[data-role]').length,14);
  const ctas=[...view.container.querySelectorAll('a[href="/inscricaoequipe"]')];assert.ok(ctas.length>=5);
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
