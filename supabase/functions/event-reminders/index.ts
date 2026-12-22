import { createClient } from 'npm:@supabase/supabase-js@2.110.2';
const db=createClient(Deno.env.get('SUPABASE_URL')||'',Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'',{auth:{persistSession:false,autoRefreshToken:false}});
const ids=['registration','payment_confirmed','payment_pending','documents_pending','event_guidance','event_countdown','document_alert','document_correction','document_reviewed'];
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function originOk(req:Request){const o=req.headers.get('origin');if(!o)return true;try{const u=new URL(o);return u.protocol==='https:'&&(u.hostname==='forjados-site-theta.vercel.app'||u.hostname==='forjados-site-medeiros-dev1.vercel.app'||/^forjados-site-[a-z0-9-]+-medeiros-dev1\.vercel\.app$/.test(u.hostname));}catch{return false;}}
function reply(req:Request,data:unknown,status=200){const o=req.headers.get('origin');return new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',...(o&&originOk(req)?{'Access-Control-Allow-Origin':o,'Access-Control-Allow-Methods':'POST,OPTIONS','Access-Control-Allow-Headers':'authorization,content-type,apikey,x-client-info',Vary:'Origin'}:{})}});}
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
Deno.serve(async req=>{
 if(!originOk(req))return reply(req,{error:'Origem não permitida.'},403);
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:{'Access-Control-Allow-Origin':req.headers.get('origin')||'','Access-Control-Allow-Methods':'POST,OPTIONS','Access-Control-Allow-Headers':'authorization,content-type,apikey,x-client-info',Vary:'Origin'}});
 if(req.method!=='POST')return reply(req,{error:'Método não permitido.'},405);
 try{
  const who=await admin(req);if(!who)return reply(req,{error:'Acesso restrito à administração com segundo fator.'},403);
  const raw=await req.text();if(raw.length>5000)return reply(req,{error:'Requisição muito grande.'},413);
  let b;try{b=JSON.parse(raw)}catch{return reply(req,{error:'Requisição inválida.'},400);}
  if(!b||typeof b!=='object')return reply(req,{error:'Requisição inválida.'},400);
  if(b.action==='list'){const r=await db.rpc('forjados_event_rules_list');if(r.error)throw Error('list');return reply(req,{rules:r.data||[]});}
  const body=typeof b.body==='string'?b.body.trim():'';
  if(!ids.includes(b.ruleId)||!body||body.length>1200)return reply(req,{error:'Confira a regra e o texto.'},400);
  if(b.action==='save'){
    const offset=Number(b.offsetDays);
    const immediate=['registration','payment_confirmed','document_alert','document_correction','document_reviewed'].includes(b.ruleId);
    if(typeof b.revision!=='string'||!uuid.test(b.revision)||typeof b.enabled!=='boolean'||typeof b.offsetDays!=='number'||!Number.isInteger(offset)||(immediate?offset!==0:offset<1||offset>30)||b.confirmed!==true)return reply(req,{error:'Configuração inválida.'},400);
    const r=await db.rpc('forjados_event_rule_save',{p_id:b.ruleId,p_revision:b.revision,p_body:body,p_offset:offset,p_enabled:b.enabled,p_admin:who});
    if(r.error)throw Error('save');if(!r.data)return reply(req,{error:'A regra foi alterada por outra sessão. Atualize a central.'},409);
    return reply(req,{ok:true});
  }
  if(b.action==='test'){
    if(typeof b.id!=='string'||!uuid.test(b.id)||b.confirmed!==true)return reply(req,{error:'Confirme o teste.'},400);
    const rule=await db.from('forjados_event_rules').select('title').eq('id',b.ruleId).single();if(rule.error||!rule.data)throw Error('rule');
    const title='Teste · '+rule.data.title;
    const row={id:b.id,title,body,audience:'test',scheduled_at:new Date(Date.now()+60000).toISOString(),created_by:who};
    const r=await db.from('forjados_message_campaigns').insert(row).select('id').single();
    if(r.error?.code==='23505'){
      const old=await db.from('forjados_message_campaigns').select('title,body,audience,created_by').eq('id',b.id).maybeSingle();
      if(old.error||old.data?.created_by!==who||old.data?.title!==title||old.data?.body!==body||old.data?.audience!=='test')return reply(req,{error:'Teste duplicado.'},409);
    }else if(r.error)throw Error('test');
    return reply(req,{ok:true,id:b.id},201);
  }
  return reply(req,{error:'Operação inválida.'},400);
 }catch{return reply(req,{error:'Serviço temporariamente indisponível.'},503);}
});
