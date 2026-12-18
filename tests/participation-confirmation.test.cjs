const fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript'),assert=require('node:assert/strict'),{test}=require('node:test');
function load(file,extra={}){const exports={};vm.runInNewContext(ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText,{exports,TextEncoder,crypto:globalThis.crypto,Request,Response,Date,...extra});return exports;}
const sec=load('supabase/functions/_shared/participation-security.ts'),key='a'.repeat(64),cpf='52998224725';
test('CPF and signed request validation with domain separation and expiry',async()=>{
 assert.equal(sec.normalizeParticipationCpf('529.982.247-25'),cpf);for(const bad of ['11111111111','52998224726','x'+cpf,'',null])assert.equal(sec.normalizeParticipationCpf(bad),null);
 const body='{"action":"lookup"}',proof=await sec.signParticipationRequest(key,body);assert.ok(await sec.verifyParticipationRequest(key,body,proof));assert.equal(await sec.verifyParticipationRequest(key,body+' ',proof),null);assert.equal(await sec.verifyParticipationRequest('b'.repeat(64),body,proof),null);assert.equal(await sec.verifyParticipationRequest(key,body,proof,Date.now()+121000),null);
 assert.notEqual(await sec.participationHash(key,'cpf',cpf),await sec.participationHash(key,'ip',cpf));
});
function edge({found=true,answer='indefinido',accepted=true,saveOk=true}={}){
 let handler;const calls=[],used=new Set();
 const db={from(){return{select(){return this},eq(){return this},maybeSingle:async()=>({data:{secret_value:key}})}},async rpc(name,args){calls.push({name,args});if(name==='registration_consume_challenge'){if(used.has(args.p_nonce))return{data:false};used.add(args.p_nonce);return{data:true};} if(name==='participation_begin')return{data:{accepted,found,answer,hidden:'never public'}};if(name==='participation_save')return{data:saveOk?{ok:true,answer:args.p_answer,updated_at:'2027-01-01T00:00:00Z'}:{ok:false,conflict:true}};throw Error(name);}};
 load('supabase/functions/participation-confirmation/index.ts',{require:name=>name.startsWith('npm:')?{createClient:()=>db}:sec,Deno:{env:{get:()=>''},serve:fn=>handler=fn},console:{error(){}}});
 const request=(body,signature)=>handler(new Request('https://example.test',{method:'POST',headers:{'Content-Type':'application/json',...(signature?{'X-Participation-Signature':signature}:{})},body}));
 return{calls,request,async post(payload){const raw=JSON.stringify(payload);return request(raw,await sec.signParticipationRequest(key,raw));}};
}
test('Edge direct access denied, signature single-use, returns only participation',async()=>{
 const h=edge(),raw=JSON.stringify({action:'lookup',cpf,ip:'synthetic'});assert.equal((await h.request(raw)).status,403);assert.equal(h.calls.length,0);
 const sig=await sec.signParticipationRequest(key,raw),r=await h.request(raw,sig);assert.equal(r.status,200);const data=await r.json();assert.deepEqual(Object.keys(data).sort(),['answer','found','ticket','token']);assert.equal(data.answer,'indefinido');assert.equal((await h.request(raw,sig)).status,403);
 const changed=await h.post({action:'save',ticket:data.ticket,token:data.token,answer:'sim',ip:'synthetic'});assert.equal(changed.status,200);assert.equal((await changed.json()).answer,'sim');assert.equal((await h.post({action:'save',ticket:data.ticket,token:data.token,answer:'indefinido',ip:'synthetic'})).status,400);
 assert.equal(h.calls.find(c=>c.name==='participation_begin').args.p_cpf,cpf);
});
test('nonexistent lookup returns no ticket or personal data; limits and conflicts handled',async()=>{
 const body={action:'lookup',cpf,ip:'synthetic'};assert.deepEqual(await(await edge({found:false}).post(body)).json(),{found:false});assert.equal((await edge({accepted:false}).post(body)).status,429);
 const h=edge({saveOk:false}),data=await(await h.post(body)).json();assert.equal((await h.post({action:'save',ticket:data.ticket,token:data.token,answer:'nao',ip:'synthetic'})).status,409);
});
test('public API denies bots and sends signed valid requests without user-supplied IP',async()=>{
 let human=false,upstream=0;const route=load('app/api/participacao/route.ts',{process:{env:{REGISTRATION_CHALLENGE_SECRET:key,NEXT_PUBLIC_SUPABASE_URL:'https://example.test',VERCEL:'1'}},URL,AbortSignal,require:name=>name==='botid/server'?{checkBotId:async()=>({isBot:!human,isHuman:human,isVerifiedBot:false,bypassed:false})}:sec,fetch:async(url,init)=>{upstream++;assert.ok(await sec.verifyParticipationRequest(key,init.body,init.headers['X-Participation-Signature']));assert.equal(JSON.parse(init.body).ip,'trusted-ip');return Response.json({found:false,private:'ignored'});}});
 const request=()=>new Request('https://example.test/api/participacao',{method:'POST',headers:{'content-type':'application/json','x-vercel-forwarded-for':'trusted-ip'},body:JSON.stringify({action:'lookup',cpf,ip:'spoof'})});
 assert.equal((await route.POST(request())).status,403);assert.equal(upstream,0);human=true;assert.deepEqual(await(await route.POST(request())).json(),{found:false});assert.equal(upstream,1);
});
