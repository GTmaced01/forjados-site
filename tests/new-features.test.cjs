const fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript'),assert=require('node:assert/strict'),{test}=require('node:test');
function load(p,extra={}){const exports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync(p,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText,{exports,...extra});return exports;}
const x=load('app/lib/admin-export.ts');
test('each export category is independent of the other and includes legacy participants',()=>{
 const rows=[{id:1,categoria:'equipe',camisa:'M',pagamento_status:'pago',minor:true,birthday:true},{id:2,categoria:'participante',camisa:'P',pagamento_status:'approved',minor:true,birthday:true},{id:3,camisa:'GG',pagamento_status:'pendente'},{id:4,categoria:'equipe',camisa:'G',pagamento_status:'cancelado'}];
 for(const kind of ['todos','pagos','pendentes','cancelados','menores','aniversariantes','camisas']){const select=scope=>x.selectExport(rows,scope,kind,r=>r.minor,r=>r.birthday);const equipe=select('equipe'),part=select('participante');assert.ok(equipe.every(r=>r.categoria==='equipe'));assert.ok(part.every(r=>r.categoria!=='equipe'));assert.equal(equipe.length+part.length,select('todos').length);}
 assert.equal(x.shirtCounts(x.selectExport(rows,'equipe','camisas',()=>false,()=>false)).find(r=>r.tamanho==='M').quantidade,1);assert.equal(x.shirtCounts(x.selectExport(rows,'participante','camisas',()=>false,()=>false)).find(r=>r.tamanho==='M').quantidade,0);
 assert.equal(x.exportFilename('equipe','camisas'),'forjados-equipe-quantidade-camisas.csv');
});
function stores(){const map=new Map();return{getItem:k=>map.get(k)||null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)};}
test('session storage is default; explicit trust persists the real session, expires and is removed on logout',()=>{
 const localStorage=stores(),sessionStorage=stores();const window={localStorage,sessionStorage};
 const a=load('app/lib/admin-auth-storage.ts',{window});const k=a.ADMIN_STORAGE_KEY;
 a.adminAuthStorage.setItem(k,'test-token');assert.equal(localStorage.getItem(k),null);assert.equal(sessionStorage.getItem(k),'test-token');
 assert.equal(a.persistTrustedDevice(new Date(Date.now()+29*86400000).toISOString()),true);assert.equal(localStorage.getItem(k),'test-token');assert.equal(sessionStorage.getItem(k),null);
 window.sessionStorage=stores();assert.equal(a.adminAuthStorage.getItem(k),'test-token');
 a.adminAuthStorage.setItem(k,'rotated-token');assert.equal(localStorage.getItem(k),'rotated-token');
 localStorage.setItem('forjados-admin-trust-until',String(Date.now()-1));assert.equal(a.adminAuthStorage.getItem(k),null);assert.equal(localStorage.getItem(k),null);
 a.adminAuthStorage.setItem(k,'fresh-token');assert.equal(a.persistTrustedDevice(new Date(Date.now()+31*86400000).toISOString()),false);
 assert.equal(a.persistTrustedDevice(new Date(Date.now()+86400000).toISOString()),true);a.clearAdminSession();assert.equal(a.adminAuthStorage.getItem(k),null);assert.equal(a.adminTrustExpiry(),0);
});
const address=load('supabase/functions/_shared/address.ts',{FormData});
const cep=load('app/lib/cep.ts',{require:()=>address});
test('CEP API inputs are validated and arbitrary paths cannot be proxied',()=>{
 assert.equal(cep.cepLookupPath(new URLSearchParams({cep:'01001000'})),'01001000/json/');
 assert.equal(cep.cepLookupPath(new URLSearchParams({cep:'https://evil.invalid'})),null);
 assert.equal(cep.cepLookupPath(new URLSearchParams({uf:'RJ',cidade:'Rio de Janeiro',logradouro:'Rua Teste'})),'RJ/Rio%20de%20Janeiro/Rua%20Teste/json/');
 assert.equal(cep.cepLookupPath(new URLSearchParams({uf:'RJ',cidade:'../abc',logradouro:'Rua Teste'})),null);
 assert.equal(cep.normalizeCep({erro:true}),null);
});

test('participation exports never include participant records, distinguish undecided and no answer',()=>{
 const rows=[{id:1,categoria:'equipe',participacao_status:'sim'},{id:2,categoria:'equipe',participacao_status:'nao'},{id:3,categoria:'equipe',participacao_status:'indefinido'},{id:4,categoria:'equipe'},{id:5,categoria:'participante',participacao_status:'sim'}];
 for(const [i,key] of ['sim','nao','indefinido','sem_resposta'].entries()){
 const select=scope=>x.selectExport(rows,scope,'participacao_'+key,()=>false,()=>false);
 assert.deepEqual(Array.from(select('todos'),r=>r.id),[i+1]);assert.deepEqual(Array.from(select('equipe'),r=>r.id),[i+1]);assert.equal(select('participante').length,0);
 }
});
