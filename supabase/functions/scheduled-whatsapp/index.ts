import { createClient } from 'npm:@supabase/supabase-js@2.110.2';
const db=createClient(Deno.env.get('SUPABASE_URL')||'',Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'',{auth:{persistSession:false,autoRefreshToken:false}});
const verifier=Deno.env.get('FORJADOS_SCHEDULE_KEY_SHA256')||'';
const audiences=['test','participants','paid','pending'];
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function originOk(req:Request){const o=req.headers.get('origin');if(!o)return true;try{const u=new URL(o);return u.protocol==='https:'&&(u.hostname==='forjados-site-theta.vercel.app'||u.hostname==='forjados-site-medeiros-dev1.vercel.app'||/^forjados-site-[a-z0-9-]+-medeiros-dev1\.vercel\.app$/.test(u.hostname));}catch{return false;}}
function reply(req:Request,data:unknown,status=200){const o=req.headers.get('origin');return new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',...(o&&originOk(req)?{'Access-Control-Allow-Origin':o,'Access-Control-Allow-Methods':'POST,OPTIONS','Access-Control-Allow-Headers':'authorization,content-type,apikey,x-client-info',Vary:'Origin'}:{})}});}
async function workerAuth(req:Request){const token=req.headers.get('x-forjados-schedule-key')||'';if(!/^[0-9a-f]{64}$/.test(token)||!/^[0-9a-f]{64}$/.test(verifier))return false;const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token)));const expected=Uint8Array.from(verifier.match(/../g)!,x=>parseInt(x,16));let d=0;for(let i=0;i<hash.length;i++)d|=hash[i]^expected[i];return d===0;}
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
async function estimate(a:string){
 if(a==='test')return 1;
 const r=await db.rpc('forjados_schedule_recipients',{p_audience:a},{count:'exact',head:true});
 if(r.error||r.count===null)throw Error('estimate');
 return r.count;
}
Deno.serve(async req=>{
 if(!originOk(req))return reply(req,{error:'Origem não permitida.'},403);
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:{'Access-Control-Allow-Origin':req.headers.get('origin')||'', 'Access-Control-Allow-Methods':'POST,OPTIONS','Access-Control-Allow-Headers':'authorization,content-type,apikey,x-client-info',Vary:'Origin'}});
 if(req.method!=='POST')return reply(req,{error:'Método não permitido.'},405);
 try{
  const raw=await req.text();if(raw.length>5000)return reply(req,{error:'Requisição muito grande.'},413);
  let b;try{b=JSON.parse(raw)}catch{return reply(req,{error:'Requisição inválida.'},400);}
  if(!b||typeof b!=='object')return reply(req,{error:'Requisição inválida.'},400);
  if(b.action==='worker-claim'||b.action==='worker-ack'||b.action==='worker-health'){
    if(!await workerAuth(req))return reply(req,{error:'Não autorizado.'},401);
    if(b.action==='worker-health')return reply(req,{ok:true});
    if(b.action==='worker-claim'){const r=await db.rpc('forjados_schedule_claim');if(r.error)return reply(req,{ok:false},503);return reply(req,{ok:true,job:r.data});}
    if(typeof b.id!=='string'||!uuid.test(b.id)||!['sent','skipped','uncertain'].includes(b.state))return reply(req,{ok:false},400);
    const reasons=['opted_out','invalid_number','not_registered','lookup_failed','send_uncertain','local_duplicate','invalid_job','whatsapp_unavailable'];
    const reason=reasons.includes(b.reason)?b.reason:null;
    const messageId=typeof b.messageId==='string'&&b.messageId.length<=512&&b.state==='sent'?b.messageId:null;
    if(b.state==='sent'&&!messageId)return reply(req,{ok:false},400);
    const r=await db.from('forjados_message_deliveries').update({state:b.state,reason,message_id:messageId,finished_at:new Date().toISOString()}).eq('id',b.id).eq('state','dispatching').select('id').maybeSingle();
    if(r.error)return reply(req,{ok:false},503);
    if(!r.data){const old=await db.from('forjados_message_deliveries').select('state,message_id').eq('id',b.id).maybeSingle();if(old.error||old.data?.state!==b.state||(b.state==='sent'&&old.data?.message_id!==messageId))return reply(req,{ok:false},409);}
    return reply(req,{ok:true});
  }
  const who=await admin(req);
  if(!who)return reply(req,{error:'Acesso restrito à administração. Entre novamente e confirme o segundo fator.'},403);
  if(b.action==='list'){const r=await db.rpc('forjados_schedule_list');if(r.error)throw Error('list');return reply(req,{campaigns:r.data||[]});}
  if(b.action==='preview'&&audiences.includes(b.audience))return reply(req,{count:await estimate(b.audience)});
  if(b.action==='cancel'&&typeof b.id==='string'&&uuid.test(b.id)){const r=await db.rpc('forjados_schedule_cancel',{p_id:b.id});if(r.error)throw Error('cancel');if(!r.data)return reply(req,{error:'Esse agendamento não pode mais ser cancelado.'},409);return reply(req,{ok:true});}
  if(b.action==='schedule'){
    const title=typeof b.title==='string'?b.title.trim():'',body=typeof b.body==='string'?b.body.trim():'';
    const when=typeof b.scheduledAt==='string'?Date.parse(b.scheduledAt):NaN;
    if(b.confirmed!==true||typeof b.id!=='string'||!uuid.test(b.id)||!audiences.includes(b.audience)||!title||title.length>100||!body||body.length>1200||!Number.isFinite(when)||when<Date.now()+30000||when>Date.now()+366*86400000)
      return reply(req,{error:'Confira o título, mensagem, público e horário (pelo menos 30 segundos no futuro).'},400);
    const count=await estimate(b.audience);
    if(count===0)return reply(req,{error:'Não há destinatários elegíveis para esse público.'},409);
    if(count>500)return reply(req,{error:'O limite inicial é de 500 destinatários por agendamento.'},409);
    const row={id:b.id,title,body,audience:b.audience,scheduled_at:new Date(when).toISOString(),created_by:who};
    const r=await db.from('forjados_message_campaigns').insert(row).select('id').single();
    if(r.error?.code==='23505'){
      const old=await db.from('forjados_message_campaigns').select('title,body,audience,scheduled_at,created_by').eq('id',b.id).maybeSingle();
      if(old.error||old.data?.created_by!==who||old.data?.title!==title||old.data?.body!==body||old.data?.audience!==b.audience||Date.parse(old.data?.scheduled_at||'')!==when)return reply(req,{error:'Agendamento duplicado.'},409);
    } else if(r.error)throw Error('insert');
    return reply(req,{ok:true,id:b.id,estimate:count},201);
  }
  return reply(req,{error:'Operação inválida.'},400);
 }catch{return reply(req,{error:'Serviço temporariamente indisponível.'},503);}
});
