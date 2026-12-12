const fs=require('node:fs'), path=require('node:path'), vm=require('node:vm'), ts=require('typescript');
const {test}=require('node:test'), assert=require('node:assert/strict');
const secret='a'.repeat(64);
function load(p, context={}) {
  const exports={};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync(path.resolve(__dirname,'..',p),'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText,{exports,crypto,TextEncoder,Uint8Array,Request,Response,...context});
  return exports;
}
const proof=load('supabase/functions/_shared/registration-proof.ts');
function harness(classification,env={VERCEL:'1',REGISTRATION_CHALLENGE_SECRET:secret}){
  let checks=0;
  const route=load('app/api/registration-challenge/route.ts',{process:{env},require(name){
    if(name==='botid/server')return{checkBotId:async options=>{checks++;assert.equal(options.advancedOptions.checkLevel,'basic');assert.equal(options.developmentOptions.isDevelopment,false);if(classification instanceof Error)throw classification;return classification;}};
    return proof;
  }});
  return {checks:()=>checks,request:(categoria='equipe')=>route.POST(new Request('https://example.test/api/registration-challenge',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({categoria})}))};
}
const human={isHuman:true,isBot:false,isVerifiedBot:false,bypassed:false};
test('only verified human result issues signed category-bound proof',async()=>{
  const h=harness(human),r=await h.request();assert.equal(r.status,200);assert.match(r.headers.get('cache-control'),/no-store/);
  const {proof:token}=await r.json();assert.equal((await proof.verifyRegistrationProof(secret,token)).category,'equipe');
});
test('bots, bypasses and incomplete provider responses are denied',async()=>{
  for(const result of [{...human,isBot:true},{...human,isVerifiedBot:true},{...human,bypassed:true},{isHuman:true},{}]){
    const r=await harness(result).request();assert.equal(r.status,403);assert.equal((await r.json()).proof,undefined);
  }
});
test('provider error, missing secret and local mode fail closed',async()=>{
  assert.equal((await harness(Error('offline')).request()).status,503);
  for(const env of [{},{VERCEL:'1'},{REGISTRATION_CHALLENGE_SECRET:secret}]){
    const h=harness(human,env);assert.equal((await h.request()).status,503);assert.equal(h.checks(),0);
  }
});
test('invalid category never reaches BotID',async()=>{
  const h=harness(human);assert.equal((await h.request('admin')).status,400);assert.equal(h.checks(),0);
});
