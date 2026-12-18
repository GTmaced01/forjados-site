import { createClient } from 'npm:@supabase/supabase-js@2.110.2';
import { normalizeParticipationCpf, participationHash, participationToken, validParticipationTicket, verifyParticipationRequest } from '../_shared/participation-security.ts';

const db=createClient(Deno.env.get('SUPABASE_URL')||'',Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'',{auth:{persistSession:false,autoRefreshToken:false}});
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
Deno.serve(async req=>{
  if(req.method!=='POST')return reply({error:'Método não permitido.'},405);
  if(!req.headers.get('content-type')?.includes('application/json')||Number(req.headers.get('content-length')||0)>2048)return reply({error:'Formato inválido.'},400);
  const signature=req.headers.get('x-participation-signature')||'';
  if(!signature||signature.length>120)return reply({error:'Acesso não autorizado.'},403);
  try {
    const raw=await req.text();
    if(raw.length>2048)return reply({error:'Formato inválido.'},400);
    const secret=await db.from('site_runtime_secrets').select('secret_value').eq('secret_name','registration_captcha').maybeSingle();
    if(secret.error||!secret.data?.secret_value)throw new Error('secret');
    const key=String(secret.data.secret_value);
    const proof=await verifyParticipationRequest(key,raw,signature);
    if(!proof)return reply({error:'Acesso não autorizado.'},403);
    const replay=await db.rpc('registration_consume_challenge',{p_nonce:proof.nonce,p_expires_at:new Date(proof.expiresAt).toISOString()});
    if(replay.error)throw new Error('replay');
    if(replay.data!==true)return reply({error:'Acesso não autorizado.'},403);
    const body=JSON.parse(raw);
    if(!body||typeof body.ip!=='string'||body.ip.length>128)return reply({error:'Formato inválido.'},400);
    const ipHash=await participationHash(key,'ip',body.ip);
    if(body.action==='lookup'){
      const cpf=normalizeParticipationCpf(body.cpf);
      if(!cpf)return reply({error:'Informe um CPF válido.'},400);
      const id=crypto.randomUUID(),token=participationToken();
      const result=await db.rpc('participation_begin',{p_id:id,p_cpf:cpf,p_token_hash:await participationHash(key,'ticket',id+'|'+token),p_ip_hash:ipHash,p_identity_hash:await participationHash(key,'cpf',cpf)});
      if(result.error||!result.data)throw new Error('lookup');
      if(!result.data.accepted)return reply({error:'Muitas tentativas. Aguarde antes de tentar novamente.'},429);
      if(!result.data.found)return reply({found:false});
      return reply({found:true,answer:result.data.answer??null,ticket:id,token});
    }
    if(body.action==='save'){
      if(!validParticipationTicket(body.ticket,body.token)||!['sim','nao'].includes(body.answer))return reply({error:'Resposta inválida.'},400);
      const result=await db.rpc('participation_save',{p_id:body.ticket,p_token_hash:await participationHash(key,'ticket',body.ticket+'|'+body.token),p_answer:body.answer,p_ip_hash:ipHash});
      if(result.error||!result.data)throw new Error('save');
      if(!result.data.ok)return reply({error:result.data.conflict?'Sua resposta foi atualizada em outra consulta. Consulte novamente.':'Sua consulta expirou ou já foi utilizada. Consulte novamente.'},409);
      return reply({ok:true,answer:result.data.answer,updated_at:result.data.updated_at});
    }
    return reply({error:'Operação inválida.'},400);
  }catch{
    console.error('Participation operation unavailable');
    return reply({error:'Serviço temporariamente indisponível. Tente novamente.'},503);
  }
});
