import { createClient } from 'npm:@supabase/supabase-js@2.110.2';
const db=createClient(Deno.env.get('SUPABASE_URL')||'',Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'',{auth:{persistSession:false,autoRefreshToken:false}});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const hashRe=/^[a-f0-9]{64}$/;
const kinds=['autorizacao','pastoral','comprovante'];
function hex(a:Uint8Array){return Array.from(a,x=>x.toString(16).padStart(2,'0')).join('');}
async function hash(s:string){return hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))));}
function originOk(req:Request){const o=req.headers.get('origin');if(!o)return true;try{const u=new URL(o);return u.protocol==='https:'&&(u.hostname==='forjados-site-theta.vercel.app'||u.hostname==='forjados-site-medeiros-dev1.vercel.app'||/^forjados-site-[a-z0-9-]+-medeiros-dev1\.vercel\.app$/.test(u.hostname));}catch{return false;}}
function reply(req:Request,data:unknown,status=200){const o=req.headers.get('origin');return new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',...(o&&originOk(req)?{'Access-Control-Allow-Origin':o,'Access-Control-Allow-Methods':'POST,OPTIONS','Access-Control-Allow-Headers':'authorization,content-type,apikey,x-client-info',Vary:'Origin'}:{})}});}
async function admin(req:Request){
 const bearer=/^Bearer\s+(\S+)$/i.exec(req.headers.get('authorization')||'');
 if(!bearer)return null;
 const u=await db.auth.getUser(bearer[1]);if(u.error||!u.data.user)return null;
 const m=await db.from('site_admins').select('user_id').eq('user_id',u.data.user.id).maybeSingle();if(m.error||!m.data)return null;
 const c=await db.auth.getClaims(bearer[1]);const claims=c.data?.claims;if(c.error||claims?.sub!==u.data.user.id||claims.aal!=='aal2'||typeof claims.session_id!=='string'||!uuid.test(claims.session_id))return null;
 const state=await db.rpc('site_admin_session_control',{p_user_id:u.data.user.id,p_session_id:claims.session_id,p_action:'status'});
 if(state.error||!state.data?.active)return null;
 return u.data.user.id;
}
const verdicts=['match','different','not_found','not_applicable','unavailable'];
function sanitize(value:unknown){
 if(!value||typeof value!=='object'||Array.isArray(value))return null;
 const r=value as Record<string,unknown>,out:Record<string,unknown>={};
 for(const k of ['nameCheck','churchCheck','payerCheck','recipientCheck','amountCheck','dateCheck'])if(verdicts.includes(String(r[k])))out[k]=r[k];
 for(const k of ['payer','recipient','expectedRecipient'])if(typeof r[k]==='string'&&(r[k] as string).length<=140&&/^[\p{L}\p{M} .,&'’()/-]+$/u.test(r[k] as string))out[k]=(r[k] as string).trim();
 for(const k of ['amount','expectedAmount'])if(Number.isSafeInteger(r[k])&&Number(r[k])>=0&&Number(r[k])<=99999999)out[k]=r[k];
 if(typeof r.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(r.date))out.date=r.date;
 if(typeof r.time==='string'&&/^\d{2}:\d{2}(:\d{2})?$/.test(r.time))out.time=r.time;
 if(['completed','scheduled','failed','unknown'].includes(String(r.transactionStatus)))out.transactionStatus=r.transactionStatus;
 if(['receipt_history','current_settings'].includes(String(r.amountBasis)))out.amountBasis=r.amountBasis;
 if(['text','ocr','none'].includes(String(r.method)))out.method=r.method;
 if(typeof r.pages==='number'&&Number.isInteger(r.pages)&&r.pages>=0&&r.pages<=10000)out.pages=r.pages;
 if(['unreadable','file_unavailable','unsupported','too_many_pages','parser_error','lease_expired'].includes(String(r.issue)))out.issue=r.issue;
 return out;
}
Deno.serve(async req=>{
 if(!originOk(req))return reply(req,{error:'Origem não permitida.'},403);
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:{'Access-Control-Allow-Origin':req.headers.get('origin')||'','Access-Control-Allow-Methods':'POST,OPTIONS','Access-Control-Allow-Headers':'authorization,content-type,apikey,x-client-info',Vary:'Origin'}});
 if(req.method!=='POST')return reply(req,{error:'Método não permitido.'},405);
 try{
  const raw=await req.text();if(raw.length>10000)return reply(req,{error:'Requisição muito grande.'},413);
  let b;try{b=JSON.parse(raw)}catch{return reply(req,{error:'Requisição inválida.'},400);}
  if(!b||typeof b!=='object')return reply(req,{error:'Requisição inválida.'},400);
  if(['worker-claim','worker-file','worker-result'].includes(b.action)){
   // A separate high-entropy key grants access only to one current, leased document.
   if(req.headers.has('origin'))return reply(req,{error:'Acesso restrito.'},403);
   const token=req.headers.get('x-forjados-document-key')||'';
   if(!hashRe.test(token))return reply(req,{error:'Não autorizado.'},401);
   const key=await hash(token);
   if(b.action==='worker-claim'){
    const r=await db.rpc('forjados_document_claim',{p_key_hash:key});if(r.error)throw Error('claim');
    if(!r.data?.authorized)return reply(req,{error:'Não autorizado.'},401);
    return reply(req,{enabled:r.data.enabled,job:r.data.job});
   }
   if(!uuid.test(String(b.id))||!uuid.test(String(b.lease)))return reply(req,{error:'Identificador inválido.'},400);
   if(b.action==='worker-file'){
    const r=await db.rpc('forjados_document_file',{p_key_hash:key,p_id:b.id,p_lease:b.lease});if(r.error)throw Error('file');
    if(!r.data)return reply(req,{error:'Arquivo indisponível.'},403);
    const file=await db.storage.from(r.data.bucket).download(r.data.object);
    if(file.error||!file.data||file.data.size<16||file.data.size>5*1024*1024)return reply(req,{error:'Arquivo indisponível.'},404);
    return new Response(file.data.stream(),{status:200,headers:{'Content-Type':'application/octet-stream','Content-Length':String(file.data.size),'Cache-Control':'private, no-store','Content-Disposition':'attachment','X-Content-Type-Options':'nosniff'}});
   }
   const result=sanitize(b.result);
   if(!result||!['analyzed','failed'].includes(b.state)||!(b.contentHash===null||hashRe.test(String(b.contentHash)))||!(b.transactionHash===null||hashRe.test(String(b.transactionHash))))return reply(req,{error:'Resultado inválido.'},400);
   const r=await db.rpc('forjados_document_result',{p_key_hash:key,p_id:b.id,p_lease:b.lease,p_state:b.state,p_result:result,p_hash:b.contentHash,p_tx:b.transactionHash});
   if(r.error)throw Error('result');if(!r.data)return reply(req,{error:'Reserva expirada ou revogada.'},409);
   return reply(req,{ok:true});
  }
  const who=await admin(req);if(!who)return reply(req,{error:'Acesso restrito à administração com segundo fator.'},403);
  if(b.action==='list'){
   const offset=Number(b.offset??0),kind=b.kind??'all';
   if(!Number.isSafeInteger(offset)||offset<0||offset>100000||!['all',...kinds].includes(kind))return reply(req,{error:'Filtro inválido.'},400);
   const r=await db.rpc('forjados_document_list',{p_offset:offset,p_kind:kind});if(r.error)throw Error('list');return reply(req,r.data);
  }
  if(b.action==='pair'&&b.confirmed===true){
   const token=hex(crypto.getRandomValues(new Uint8Array(32)));
   const r=await db.from('forjados_document_worker').update({enabled:false,key_sha256:await hash(token),last_seen:null,updated_at:new Date().toISOString()}).eq('id',1);
   if(r.error)throw Error('pair');return reply(req,{token});
  }
  if(b.action==='enable'&&typeof b.enabled==='boolean'&&b.confirmed===true){
   if(b.enabled){
    const w=await db.from('forjados_document_worker').select('key_sha256,last_seen').eq('id',1).single();
    if(w.error||!w.data?.key_sha256||!w.data.last_seen||Date.now()-Date.parse(w.data.last_seen)>5*60000)return reply(req,{error:'Instale e conecte o analisador local antes de ativar.'},409);
   }
   const r=await db.from('forjados_document_worker').update({enabled:b.enabled,updated_at:new Date().toISOString()}).eq('id',1);
   if(r.error)throw Error('enable');return reply(req,{ok:true});
  }
  if(b.action==='review'&&hashRe.test(String(b.fileToken))&&['approved','needs_correction'].includes(b.decision)&&typeof b.attested==='boolean'&&b.confirmed===true){
   const r=await db.rpc('forjados_document_review',{p_token:b.fileToken,p_decision:b.decision,p_attested:b.attested,p_admin:who});
   if(r.error)throw Error('review');if(!r.data)return reply(req,{error:'Documento indisponível ou confirmação necessária.'},409);
   return reply(req,{ok:true});
  }
  if(b.action==='retry'&&hashRe.test(String(b.fileToken))&&b.confirmed===true){
   const r=await db.from('forjados_document_reviews').update({state:'pending',result:null,lease:null,lease_until:null,analyzed_at:null}).eq('file_token',b.fileToken).eq('state','failed').eq('decision','pending').select('id').maybeSingle();
   if(r.error)throw Error('retry');if(!r.data)return reply(req,{error:'Documento não disponível para nova análise.'},409);return reply(req,{ok:true});
  }
  return reply(req,{error:'Operação inválida.'},400);
 }catch{return reply(req,{error:'Serviço temporariamente indisponível.'},503);}
});
