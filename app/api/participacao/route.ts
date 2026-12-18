import { checkBotId } from "botid/server";
import { normalizeParticipationCpf, signParticipationRequest, validParticipationTicket } from "../../../supabase/functions/_shared/participation-security";

export const runtime="nodejs";
const reply=(body:unknown,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store","Referrer-Policy":"no-referrer"}});
export async function POST(request:Request) {
  const secret=process.env.REGISTRATION_CHALLENGE_SECRET;
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
  if(!secret||!url||process.env.VERCEL!=="1")return reply({error:"Serviço temporariamente indisponível."},503);
  try {
    if(!request.headers.get("content-type")?.includes("application/json")||Number(request.headers.get("content-length")||0)>1024)return reply({error:"Formato inválido."},400);
    if(request.headers.get("sec-fetch-site")==="cross-site")return reply({error:"Origem não permitida."},403);
    const raw=await request.text();
    if(raw.length>1024)return reply({error:"Formato inválido."},400);
    const body=JSON.parse(raw);
    const cpf=body?.action==="lookup"?normalizeParticipationCpf(body.cpf):null;
    if(body?.action==="lookup"&&!cpf)return reply({error:"Informe um CPF válido."},400);
    if(body?.action==="save"&&(!validParticipationTicket(body.ticket,body.token)||!["sim","nao"].includes(body.answer)))return reply({error:"Resposta inválida."},400);
    if(!body||!["lookup","save"].includes(body.action))return reply({error:"Operação inválida."},400);
    const result=await checkBotId({advancedOptions:{checkLevel:"basic"},developmentOptions:{isDevelopment:false}});
    if(result.isBot!==false||result.isHuman!==true||result.isVerifiedBot!==false||result.bypassed===true)return reply({error:"Verificação de segurança não concluída. Atualize a página e tente novamente."},403);
    // Vercel sets this forwarding header at its trusted ingress. Never accept an IP supplied in JSON.
    const ip=(request.headers.get("x-vercel-forwarded-for")||request.headers.get("x-real-ip")||"unknown").split(",")[0].trim().slice(0,128);
    const internal=JSON.stringify(body.action==="lookup"?{action:"lookup",cpf,ip}:{action:"save",ticket:body.ticket,token:body.token,answer:body.answer,ip});
    const signature=await signParticipationRequest(secret,internal);
    const response=await fetch(new URL("/functions/v1/participation-confirmation",url),{method:"POST",headers:{"Content-Type":"application/json","X-Participation-Signature":signature},body:internal,cache:"no-store",signal:AbortSignal.timeout(10000)});
    const payload=await response.json().catch(()=>null);
    if(!response.ok||!payload)return reply({error:payload?.error||"Não foi possível concluir. Tente novamente."},response.status>=400&&response.status<500?response.status:503);
    // Whitelist the exact public fields instead of relaying internal responses.
    if(body.action==="lookup"){
      if(payload.found===false)return reply({found:false});
      if(payload.found===true&&validParticipationTicket(payload.ticket,payload.token)&&[null,"sim","nao","indefinido"].includes(payload.answer))return reply({found:true,answer:payload.answer,ticket:payload.ticket,token:payload.token});
    }else if(payload.ok===true&&["sim","nao"].includes(payload.answer))return reply({ok:true,answer:payload.answer,updated_at:payload.updated_at});
    return reply({error:"Serviço temporariamente indisponível."},503);
  }catch{return reply({error:"Serviço temporariamente indisponível. Tente novamente."},503);}
}
