const fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
const assert=require('node:assert/strict'),{test}=require('node:test'),{unzipSync,strFromU8}=require('fflate');
const source=fs.readFileSync(require('node:path').resolve(__dirname,'../app/lib/backup.ts'),'utf8');
const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
const exportsObject={};vm.runInNewContext(js,{exports:exportsObject,require,crypto:globalThis.crypto,Uint8Array,ArrayBuffer,Blob});
const{buildBackup}=exportsObject,id='00000000-0000-4000-8000-000000000001';
const file={registration_id:id,kind:'foto',expected_token:'test',archive_path:'anexos/'+id+'/foto.jpg'};
const manifest={version:1,exported_at:'2026-12-11T00:00:00Z',registrations:[{id,nome:'=formula',categoria:'equipe',saude:'informação de teste'},{id:'outro',categoria:'participante',campo_extra:'preservado'}],files:[file]};
test('ZIP mantém campos, categorias, anexo e hash; CSV protege fórmulas',async()=>{const bytes=new Uint8Array([1,2,3,4]),archive=await buildBackup(manifest,async()=>bytes),contents=unzipSync(new Uint8Array(await archive.arrayBuffer()));assert.equal(archive.type,'application/zip');const rows=JSON.parse(strFromU8(contents['inscricoes.json']));assert.equal(rows.length,2);assert.equal(rows[0].nome,'=formula');assert.equal(rows[1].campo_extra,'preservado');assert.deepEqual(contents[file.archive_path],bytes);assert.ok(strFromU8(contents['inscricoes.csv']).includes("'=formula"));const index=JSON.parse(strFromU8(contents['manifesto.json']));assert.equal(index.registration_count,2);assert.equal(index.attachment_count,1);assert.equal(index.files[0].sha256,Buffer.from(await crypto.subtle.digest('SHA-256',bytes)).toString('hex'))});
test('falha em um anexo aborta o backup completo',async()=>{await assert.rejects(buildBackup(manifest,async()=>{throw new Error('indisponível')}),/indisponível/)});
test('caminho fora da pasta de anexos é rejeitado',async()=>{await assert.rejects(buildBackup({...manifest,files:[{...file,archive_path:'../arquivo'}]},async()=>new Uint8Array([1])),/inválido/)});
test('anexo duplicado não produz um backup ambíguo',async()=>{await assert.rejects(buildBackup({...manifest,files:[file,file]},async()=>new Uint8Array([1])),/duplicado/)});
test('backup vazio ainda gera ZIP válido',async()=>{const archive=await buildBackup({...manifest,registrations:[],files:[]},async()=>{throw new Error('não baixar')}),contents=unzipSync(new Uint8Array(await archive.arrayBuffer()));assert.deepEqual(JSON.parse(strFromU8(contents['inscricoes.json'])),[]);assert.equal(JSON.parse(strFromU8(contents['manifesto.json'])).attachment_count,0)});

test('ZIP preserva autorização pastoral e autorização de menor como anexos distintos', async () => {
  const files = [
    { ...file, kind: 'pastoral', archive_path: 'anexos/' + id + '/pastoral.pdf' },
    { ...file, kind: 'autorizacao', archive_path: 'anexos/' + id + '/autorizacao.pdf' },
  ];
  const original = new Uint8Array([37, 80, 68, 70, 45]);
  const archive = await buildBackup({ ...manifest, files }, async () => original);
  const contents = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  for (const f of files) assert.deepEqual(contents[f.archive_path], original);
  assert.equal(JSON.parse(strFromU8(contents['manifesto.json'])).attachment_count, 2);
});

test('ZIP e CSV preservam áreas de interesse, detalhes e Não explícito de saúde', async () => {
  const details = { equipe_areas_interesse: ['cozinha', 'outros'], equipe_area_outros: 'Apoio musical', equipe_experiencia_saude: false, equipe_experiencia_saude_detalhes: null };
  const archive = await buildBackup({ ...manifest, registrations: [{ ...manifest.registrations[0], ...details }], files: [] }, async () => { throw Error('No documents'); });
  const contents = unzipSync(new Uint8Array(await archive.arrayBuffer()));
  const restored = JSON.parse(strFromU8(contents['inscricoes.json']))[0];
  for (const [key, expected] of Object.entries(details)) assert.deepEqual(restored[key], expected);
  const csv = strFromU8(contents['inscricoes.csv']);
  for (const key of Object.keys(details)) assert.ok(csv.includes(key));
  assert.ok(csv.includes('"false"'));
});
