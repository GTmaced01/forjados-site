const fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
const assert=require('node:assert/strict'),{test}=require('node:test');
const source=fs.readFileSync(require('node:path').resolve(__dirname,'../supabase/functions/admin-registrations/index.ts'),'utf8').replace(/^import .*;\r?\n/,'');
const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
const id='00000000-0000-4000-8000-000000000001',admin='00000000-0000-4000-8000-000000000099',token='a'.repeat(64);
const row={id,nome:'Teste',categoria:'equipe',campo_extra:'preservado',foto_url:'https://example.supabase.co/functions/v1/registration-file?token='+token};
const file={token,registration_id:id,bucket_id:'fotos',object_name:'foto.jpg',file_kind:'foto',revoked_at:null};
function harness(options={}){
  const tables={participation_settings:[{id:1,deadline:'2027-03-05'}],participation_history:[{registration_id:id,previous_status:null,new_status:'sim',source:'ficha',created_at:'2026-12-18T00:00:00Z'}],site_admins:options.nonAdmin?[]:[{user_id:admin}],inscritos:structuredClone(options.rows||[row]),registration_file_tokens:structuredClone(options.tokens||[file]),registration_deletion_jobs:structuredClone(options.jobs||[])},calls=[];
  let handler;
  const db={
    auth:{getClaims:async jwt=>options.invalidClaims?{error:{message:'invalid claims'}}:{data:{claims:{sub:admin,aal:options.aal||'aal2',session_id:id}},error:null},getUser:async jwt=>({data:{user:jwt==='valid'?{id:admin,user_metadata:{role:'admin'}}:null},error:jwt==='valid'?null:{message:'bad token'}})},
    from(table){
      const filters=[];let key,maximum=Infinity,single=false,patch;
      const q={
        select(){return q},eq(k,v){filters.push(r=>r[k]===v);return q},gt(k,v){filters.push(r=>r[k]>v);return q},is(k,v){filters.push(r=>(r[k]??null)===v);return q},
        order(k){key=k;return q},limit(n){maximum=n;return q},maybeSingle(){single=true;return q},single(){single=true;return q},update(value){patch=value;return q},
        then(resolve,reject){calls.push({operation:patch?'update':'select',table});let result=(tables[table]||[]).filter(r=>filters.every(f=>f(r)));if(key)result.sort((a,b)=>String(a[key]).localeCompare(String(b[key])));result=result.slice(0,maximum);if(patch)result.forEach(r=>Object.assign(r,patch));return Promise.resolve({data:single?result[0]||null:result,error:null}).then(resolve,reject)}
      };return q;
    },
    async rpc(name,args){calls.push({operation:'rpc',name,args});if(name==='site_admin_session_control')return {data:{active:!options.expiredSession,trusted_until:args.p_action==='trust'?'2099-01-01T00:00:00Z':null},error:options.sessionError?{message:'unavailable'}:null};if(options.rpcError)return{error:{message:options.rpcError}};tables.registration_deletion_jobs.push({registration_id:args.p_registration_id,files:[{bucket_id:'fotos',object_name:'foto.jpg'}],completed_at:null});tables.inscritos=tables.inscritos.filter(r=>r.id!==args.p_registration_id);return{data:{deleted:true},error:null}},
    storage:{from(bucket){return{
      async remove(objects){calls.push({operation:'remove',bucket,objects});return{error:options.removeFailure?{message:'offline'}:null}},
      async download(object){calls.push({operation:'download',bucket,object});return{data:new Blob(['original'],{type:'image/jpeg'}),error:null}}
    }}}
  };
  vm.runInNewContext(js,{createClient:()=>db,Deno:{env:{get:name=>name==='SUPABASE_URL'?'https://example.supabase.co':'mock'},serve:fn=>{handler=fn}},Request,Response,URL,crypto,console:{error(){}}});
  return{tables,calls,request:(query='',init={},jwt='valid')=>handler(new Request('https://example.supabase.co/functions/v1/admin-registrations'+query,{...init,headers:{...(jwt?{Authorization:'Bearer '+jwt}:{}),...init.headers}}))};
}
function deletion(action='delete',confirmation='EXCLUIR'){return{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,id,confirmation})}}
for(const jwt of ['','invalid'])test('backup recusa sessão ausente/inválida '+jwt,async()=>{const h=harness();assert.equal((await h.request('?action=backup',{},jwt)).status,401);assert.equal(h.calls.length,0)});
test('metadado de admin no usuário não substitui associação administrativa',async()=>{const h=harness({nonAdmin:true});assert.equal((await h.request('?action=backup')).status,403);assert.equal((await h.request('',deletion())).status,403);assert.ok(!h.calls.some(c=>['rpc','remove'].includes(c.operation)))});
test('backup mantém todos os campos e identifica anexo privado',async()=>{const h=harness(),response=await h.request('?action=backup');assert.equal(response.status,200);assert.match(response.headers.get('cache-control'),/no-store/);const result=await response.json();assert.equal(result.registrations[0].campo_extra,'preservado');assert.equal(result.files[0].archive_path,'anexos/'+id+'/foto.jpg')});
test('backup percorre mais de mil inscrições das duas categorias',async()=>{const rows=Array.from({length:1003},(_,i)=>({id:'00000000-0000-4000-8000-'+i.toString(16).padStart(12,'0'),categoria:i%2?'equipe':'participante'}));const h=harness({rows,tokens:[]}),result=await(await h.request('?action=backup')).json();assert.equal(result.registrations.length,1003);assert.equal(new Set(result.registrations.map(r=>r.id)).size,1003)});
test('referência externa não causa busca externa nem backup incompleto silencioso',async()=>{const h=harness({rows:[{...row,foto_url:'https://untrusted.invalid/file'}]});assert.equal((await h.request('?action=backup')).status,409);assert.ok(!h.calls.some(c=>c.operation==='download'))});
test('token de outra inscrição não autoriza download',async()=>{const h=harness({tokens:[{...file,registration_id:admin}]});assert.equal((await h.request('?action=file&id='+id+'&kind=foto&expected_token='+token)).status,409);assert.ok(!h.calls.some(c=>c.operation==='download'))});
test('token revogado não autoriza download',async()=>{const h=harness({tokens:[{...file,revoked_at:'2026-12-11T00:00:00Z'}]});assert.equal((await h.request('?action=file&id='+id+'&kind=foto&expected_token='+token)).status,409);assert.ok(!h.calls.some(c=>c.operation==='download'))});
test('origem externa não é autorizada nem consulta dados',async()=>{const h=harness();assert.equal((await h.request('?action=backup',{headers:{Origin:'https://untrusted.invalid'}})).status,403);assert.equal(h.calls.length,0)});
test('download autenticado preserva bytes e impede cache público',async()=>{const h=harness(),r=await h.request('?action=file&id='+id+'&kind=foto&expected_token='+token);assert.equal(r.status,200);assert.equal(await r.text(),'original');assert.match(r.headers.get('cache-control'),/private, no-store/)});
test('sem confirmação nenhuma exclusão é executada',async()=>{const h=harness();assert.equal((await h.request('',deletion('delete',''))).status,400);assert.ok(!h.calls.some(c=>c.name==='admin_delete_registration'))});
test('exclusão confirmada usa identidade verificada e remove arquivos',async()=>{const h=harness(),r=await h.request('',deletion()),result=await r.json();assert.equal(r.status,200);assert.equal(result.deleted,true);assert.equal(result.cleanup_pending,false);assert.equal(h.calls.find(c=>c.name==='admin_delete_registration').args.p_admin_id,admin);assert.ok(h.calls.some(c=>c.operation==='remove'));assert.ok(h.tables.registration_deletion_jobs[0].completed_at)});
test('erro no banco impede remoção dos arquivos',async()=>{const h=harness({rpcError:'ATTACHMENT_METADATA_MISSING'});assert.equal((await h.request('',deletion())).status,409);assert.ok(!h.calls.some(c=>c.operation==='remove'))});
test('Storage indisponível mantém limpeza pendente para nova tentativa',async()=>{const h=harness({removeFailure:true}),result=await(await h.request('',deletion())).json();assert.equal(result.deleted,true);assert.equal(result.cleanup_pending,true);assert.equal(h.tables.registration_deletion_jobs[0].completed_at,null)});
test('nova tentativa de limpeza não executa outra exclusão',async()=>{const h=harness({jobs:[{registration_id:id,files:[{bucket_id:'fotos',object_name:'foto.jpg'}],completed_at:null}]});assert.equal((await h.request('?action=pending')).status,200);const result=await(await h.request('',deletion('cleanup'))).json();assert.equal(result.cleanup_pending,false);assert.ok(!h.calls.some(c=>c.name==='admin_delete_registration'))});

const pastoralToken = 'p'.repeat(64);
const pastoralRow = { ...row, autorizacao_pastoral_url: 'https://example.supabase.co/functions/v1/registration-file?token=' + pastoralToken };
const pastoralFile = { token: pastoralToken, registration_id: id, bucket_id: 'autorizacoes', object_name: 'pastoral.pdf', file_kind: 'pastoral', revoked_at: null };
test('backup inclui autorização pastoral e download exige o token da mesma ficha', async () => {
  const h = harness({ rows: [pastoralRow], tokens: [file, pastoralFile] });
  const result = await (await h.request('?action=backup')).json();
  assert.equal(result.files.length, 2);
  assert.ok(result.files.some(f => f.kind === 'pastoral' && f.archive_path === 'anexos/' + id + '/pastoral.pdf'));
  const response = await h.request('?action=file&id=' + id + '&kind=pastoral&expected_token=' + pastoralToken);
  assert.equal(response.status, 200);
  assert.ok(h.calls.some(c => c.operation === 'download' && c.bucket === 'autorizacoes' && c.object === 'pastoral.pdf'));
});
test('autorização pastoral sem token, revogada ou de outra ficha impede backup e download', async () => {
  for (const tokens of [[file], [file, { ...pastoralFile, revoked_at: '2026-12-11' }], [file, { ...pastoralFile, registration_id: admin }]]) {
    const h = harness({ rows: [pastoralRow], tokens });
    assert.equal((await h.request('?action=backup')).status, 409);
    assert.equal((await h.request('?action=file&id=' + id + '&kind=pastoral&expected_token=' + pastoralToken)).status, 409);
    assert.ok(!h.calls.some(c => c.operation === 'download'));
  }
});

test('backup geral preserva interesses múltiplos, Outros e experiência em saúde da equipe', async () => {
  const details = { equipe_areas_interesse: ['saude', 'outros'], equipe_area_outros: 'Apoio musical', equipe_experiencia_saude: true, equipe_experiencia_saude_detalhes: 'Técnica em enfermagem' };
  const h = harness({ rows: [{ ...row, ...details }] });
  const result = await (await h.request('?action=backup')).json();
  for (const [key, expected] of Object.entries(details)) assert.deepEqual(result.registrations[0][key], expected);
});

test('AAL1 only checks session status; all admin operations are denied', async () => {
  const h = harness({aal:'aal1'});
  const session = await h.request('?action=session');
  assert.equal(session.status,200); assert.equal((await session.json()).mfa_required,true);
  for (const query of ['?action=backup','?action=pending','?action=file&id='+id+'&kind=foto&expected_token='+token]) assert.equal((await h.request(query)).status,403);
  for (const action of ['delete','cleanup']) assert.equal((await h.request('',deletion(action))).status,403);
  assert.ok(h.calls.every(c=>c.table==='site_admins'));
});
test('AAL2 confirms session; invalid claims are rejected', async () => {
  assert.equal((await (await harness().request('?action=session')).json()).mfa_required,false);
  const h=harness({invalidClaims:true}); assert.equal((await h.request('?action=backup')).status,401);
  assert.ok(h.calls.every(c=>c.table==='site_admins'));
});

test('expired AAL2 cannot read or change registrations and needs fresh login',async()=>{
 const h=harness({expiredSession:true});const state=await(await h.request('?action=session')).json();assert.equal(state.reauth_required,true);
 for(const query of ['?action=backup','?action=pending','?action=file&id='+id+'&kind=foto&expected_token='+token])assert.equal((await h.request(query)).status,403);
 assert.equal((await h.request('',deletion())).status,403);
 assert.ok(!h.calls.some(c=>['inscritos','registration_file_tokens'].includes(c.table)||c.name==='admin_delete_registration'||c.operation==='download'));
});
test('trust requires AAL2 and binds operation to verified session; revoke does not grant access',async()=>{
 const first=harness({aal:'aal1'});assert.equal((await first.request('?action=trust',{method:'POST'})).status,403);
 const h=harness();const trusted=await h.request('?action=trust',{method:'POST'});assert.equal(trusted.status,200);
 const call=h.calls.find(c=>c.name==='site_admin_session_control');assert.equal(call.args.p_user_id,admin);assert.equal(call.args.p_session_id,id);assert.equal(call.args.p_action,'trust');
 assert.equal((await h.request('?action=revoke',{method:'POST'})).status,200);
});

test('participation settings, history and changes require AAL2 admin',async()=>{
 const update=deadline=>({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'participation-deadline',deadline})});
 for(const h of [harness({aal:'aal1'}),harness({nonAdmin:true}),harness({expiredSession:true})]){
 for(const q of ['?action=participation-settings','?action=participation-statuses','?action=participation-history&id='+id])assert.equal((await h.request(q)).status,403);
 assert.equal((await h.request('',update('2027-03-06'))).status,403);
 }
 const h=harness();assert.equal((await(await h.request('?action=participation-settings')).json()).deadline,'2027-03-05');
 assert.equal((await h.request('',update('2027-02-30'))).status,400);
 assert.equal((await(await h.request('',update('2027-03-06'))).json()).deadline,'2027-03-06');
 assert.equal((await(await h.request('?action=participation-history&id='+id)).json()).history[0].new_status,'sim');
});

const whatsappPost=payload=>({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
test('WhatsApp: configuração exige sessão administrativa ativa e segundo fator',async()=>{
 for(const config of [{nonAdmin:true},{aal:'aal1'},{expiredSession:true}]){
  const h=harness(config);
  assert.equal((await h.request('?action=whatsapp-settings')).status,403);
  assert.equal((await h.request('',whatsappPost({action:'whatsapp-invite',id}))).status,403);
  assert.ok(!h.calls.some(c=>c.name==='issue_participant_invite'));
 }
});
test('WhatsApp: valida domínio, remove parâmetros, rejeita alterações concorrentes e confirmação da equipe',async()=>{
 const h=harness();h.tables.participant_group_settings=[{id:1,enabled:false,revision:id}];
 const link='https://chat.whatsapp.com/AAAAAAAAAAAAAAAAAAAAAA';
 const save=link=>h.request('',whatsappPost({action:'whatsapp-settings',link,enabled:true,revision:id}));
 for(const invalid of ['','http://chat.whatsapp.com/AAAAAAAAAAAAAAAAAAAAAA',link.replace('.com/','.com.example.org/'),link+'/other'])assert.equal((await save(invalid)).status,400);
 assert.equal((await (await save(link+'?mode=abc')).json()).invite_url,link);
 assert.equal((await save(link)).status,409);
 const change=confirmed=>h.request('',whatsappPost({action:'whatsapp-confirm',confirmed,id}));
 assert.equal((await change(true)).status,404);
 h.tables.inscritos[0].categoria='participante';
 assert.ok((await (await change(true)).json()).whatsapp_confirmado_em);
 assert.equal((await (await change(false)).json()).whatsapp_confirmado_em,null);
});
