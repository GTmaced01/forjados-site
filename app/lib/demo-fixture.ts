// ONLY in preview/admin-workspaces-demo. No external network or real credentials.
import { DEFAULT_EDITION, validEdition } from "./edition";
const key="forjados-fictitious-preview-v1";
const now=()=>new Date().toISOString();
const id=(i:number)=>"00000000-0000-4000-8000-"+String(i).padStart(12,"0");
const token=(i:number)=>String(i).padStart(64,"0");
const names=["Participante exemplo A","Participante exemplo B","Participante exemplo C","Membro da equipe A","Membro da equipe B","Participante exemplo D"];
function seed(){
  const rows=names.map((nome,i)=>({id:id(i+1),nome,cpf:"00000000000",telefone:"00000000000",email:"exemplo"+(i+1)+"@example.invalid",cidade:"Cidade fictícia",endereco:"Endereço fictício",idade:"24",data_nascimento:i===5?"2011-02-10":"2002-01-01",igreja:"Exemplo",camisa:["M","G","P","GG","M","P"][i],sexo:i%2===0?"homem":"mulher",gestante:"nao",aceitou_termo:true,aceitou_politica:true,autoriza_uso_imagem:false,alergias:"Não",medicamentos:"Não",condicao_saude:"Não",restricao_alimentar:"Não",contato_emergencia_nome:"Exemplo",contato_emergencia_telefone:"00000000000",foto_url:"",comprovante_url:"",autorizacao_menor_url:"",autorizacao_pastoral_url:null,pagamento_status:["pago","pendente","em_analise","pago","pendente","recusado"][i],participacao_status:i===3?"sim":i===4?"indefinido":null,categoria:i===3||i===4?"equipe":"participante",observacao_admin:"",created_at:"2026-12-"+String(12+i).padStart(2,"0")+"T12:00:00Z",whatsapp_aberto_em:i===0?now():null,whatsapp_confirmado_em:i===0?now():null}));
  const documents=[{kind:"comprovante",state:"analyzed",result:{amount:17990,recipient:"Recebedor fictício",payer:"Participante exemplo A",method:"ocr",transactionStatus:"completed",recipientCheck:"match",amountCheck:"match",nameCheck:"match",payerCheck:"match"}},{kind:"autorizacao",state:"pending",result:null},{kind:"pastoral",state:"analyzed",result:{nameCheck:"different"}}].map((d,i)=>({...d,file_token:token(i+1),registration_id:rows[i].id,full_name:rows[i].nome,file_url:"https://preview.invalid/functions/v1/registration-file?token="+token(i+1),submitted_at:now(),expected_amount:i===0?17990:null,expected_recipient:"Recebedor fictício",amount_basis:"configured",decision:"pending",analyzed_at:d.state==="analyzed"?now():null,reviewed_at:null,review_attested:false,duplicate:false}));
  const ruleNames=[["registration","Ficha recebida"],["payment_confirmed","Pagamento confirmado"],["payment_pending","Pagamento pendente"],["documents_pending","Documentação pendente"],["event_guidance","Orientações da edição"],["event_countdown","Contagem regressiva"],["document_alert","Alerta de triagem"],["document_correction","Solicitação de correção"],["document_reviewed","Conferência concluída"]];
  const rules=ruleNames.map(([ruleId,title])=>({id:ruleId,title,body:ruleId.startsWith("event_")?"Exemplo fictício: próxima edição {{data_forjados}}.":"Mensagem fictícia — "+title,offset_days:ruleId.startsWith("event_")?7:ruleId.endsWith("pending")?3:0,enabled_at:null,revision:"demo-"+ruleId,reserved:0,sent:0}));
  return {rows,documents,rules,edition:{...DEFAULT_EDITION,id:1,revision:"demo-edition"},payment:{id:1,enabled:false,equipe:8990,participante:17990,pix:"00000000000",recipient:"Recebedor fictício",city:"Cidade fictícia",equipe_link:"",participante_link:"",installments:"Até 3x",revision:"demo-payment"},group:{invite_url:null as string|null,enabled:false,revision:"demo-group"},deadline:"2027-03-05",campaigns:[{id:"demo-existing",title:"Aviso demonstrativo",body:"Mensagem de exemplo. Nenhuma mensagem foi enviada.",audience:"test",scheduled_at:"2027-01-10T13:00:00Z",state:"scheduled",counts:{total:1,pending:1,dispatching:0,sent:0,skipped:0,uncertain:0,cancelled:0}}],worker:{enabled:false,paired:true,last_seen:now()}};
}
type State=ReturnType<typeof seed>;
function get():State{try{if(typeof window!=="undefined"){const raw=window.localStorage.getItem(key);if(raw)return JSON.parse(raw);}}catch{}return seed();}
function save(state:State){if(typeof window!=="undefined")try{window.localStorage.setItem(key,JSON.stringify(state));}catch{}}
export function resetDemo(){if(typeof window!=="undefined"){window.localStorage.removeItem(key);window.location.reload();}}
const result=(data:unknown,status=200)=>Response.json(data,{status});
const fail=(message:string)=>result({error:message},400);
let signedIn=true;
export const demoSession={access_token:"DEMO-ONLY-NOT-A-JWT",user:{id:id(99),email:"demo@example.invalid"}};
export const demoAuth={
  getSession:async()=>({data:{session:signedIn?demoSession:null},error:null}),
  mfa:{getAuthenticatorAssuranceLevel:async()=>({data:{currentLevel:"aal2",nextLevel:"aal2"},error:null})},
  onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),
  signInWithPassword:async()=>{signedIn=true;return {data:{session:demoSession,user:demoSession.user},error:null};},
  signOut:async()=>{signedIn=false;return {error:null};},
  resetPasswordForEmail:async()=>({error:{message:"Ambiente fictício: não envia e-mail."}}),
};
// In-memory Supabase-shaped query object for the actual admin UI, not a real client.
type Row=Record<string,unknown>;
export function demoFrom(table:string){
  let patch:Row|null=null,limit=Infinity,cursor="",one=false;
  const filters: [string,unknown,boolean][]=[];
  function execute(){
    const state=get();
    const source:Row[]=table==="inscritos"?state.rows:table==="edition_settings"?[state.edition]:table==="manual_payment_settings"?[state.payment]:[];
    const rows=source.filter(r=>filters.every(([f,v,negate])=>negate?r[f]!==v:r[f]===v)&&(!cursor||String(r.id)>cursor)).slice(0,limit);
    if(patch){if(table==="edition_settings"&&!validEdition({...rows[0],...patch}))return {data:null,error:{message:"Datas inválidas"}};for(const row of rows)Object.assign(row,patch);save(state);}
    return {data:one?(rows[0]||null):rows,error:null};
  }
  const query={
    select(){return query;},order(){return query;},limit(v:number){limit=v;return query;},
    gt(_f:string,v:string){cursor=v;return query;},eq(f:string,v:unknown){filters.push([f,v,false]);return query;},neq(f:string,v:unknown){filters.push([f,v,true]);return query;},
    is(f:string,v:unknown){filters.push([f,v,false]);return query;},update(v:Row){patch=v;return query;},
    abortSignal(){return query;},single(){one=true;return query;},maybeSingle(){one=true;return query;},
    then(resolve:(value:ReturnType<typeof execute>)=>unknown,reject?:(reason:unknown)=>unknown){return Promise.resolve().then(execute).then(resolve,reject);}
  };
  return query;
}
// Strict dispatch: no fallback to native fetch, no calls to production services.
export async function demoFetch(input:RequestInfo|URL,init:RequestInit={}):Promise<Response>{
  if(init.signal?.aborted)throw new DOMException("Aborted","AbortError");
  const url=new URL(typeof input==="string"?input:input instanceof URL?input.href:input.url,"https://preview.invalid");
  const state=get();
  const body=typeof init.body==="string"?JSON.parse(init.body):{};
  const action=body.action??url.searchParams.get("action");
  if(url.pathname==="/api/edition")return result({edition:state.edition});
  if(url.pathname.endsWith("/admin-registrations")){
    if(!signedIn)return result({error:"Sessão fictícia encerrada"},401);
    if(action==="session")return result({ok:true,mfa_required:false,reauth_required:false,expires_at:new Date(Date.now()+3600000).toISOString(),trusted_until:null});
    if(action==="pending")return result({jobs:[]});
    if(action==="participation-settings")return result({deadline:state.deadline});
    if(action==="participation-statuses")return result({rows:state.rows.filter(r=>r.categoria==="equipe")});
    if(action==="participation-history")return result({history:[]});
    if(action==="participation-deadline"){state.deadline=body.deadline;save(state);return result({ok:true,deadline:state.deadline});}
    if(action==="whatsapp-settings"){
      if(init.method==="POST"){
        if(body.enabled&&!/^https:\/\/chat\.whatsapp\.com\/[A-Za-z0-9]+$/.test(body.link))return fail("Use um link de exemplo do WhatsApp.");
        state.group={invite_url:body.link||null,enabled:body.enabled,revision:crypto.randomUUID()};save(state);
      }return result(state.group);
    }
    if(action==="whatsapp-confirm"){const row=state.rows.find(r=>r.id===body.id);if(row){row.whatsapp_confirmado_em=body.confirmed?now():null;save(state);}return result({ok:true,whatsapp_confirmado_em:row?.whatsapp_confirmado_em??null,whatsapp_aberto_em:row?.whatsapp_aberto_em??null});}
    if(action==="whatsapp-invite")return fail("Convite simulado: nenhum link real será aberto.");
    if(action==="backup")return result({version:1,exported_at:now(),registrations:state.rows,files:[]});
    if(action==="delete"){state.rows=state.rows.filter(r=>r.id!==body.id);save(state);return result({ok:true,cleanup_pending:false});}
    if(action==="revoke"||action==="cleanup")return result({ok:true,cleanup_pending:false});
  }
  if(url.pathname.endsWith("/document-review")){
    if(action==="list"){state.worker.last_seen=now();const docs=state.documents.filter(d=>body.kind==="all"||d.kind===body.kind);return result({worker:state.worker,total:docs.length,documents:docs.slice(body.offset??0,(body.offset??0)+25)});}
    if(action==="enable"){state.worker.enabled=body.enabled;save(state);return result({ok:true});}
    if(action==="pair"){state.worker.enabled=false;save(state);return result({token:"DEMONSTRAÇÃO-SEM-CHAVE-REAL"});}
    if(action==="review"||action==="retry"){const doc=state.documents.find(d=>d.file_token===body.fileToken);if(doc){if(action==="review"){doc.decision=body.decision;doc.review_attested=body.attested;Object.assign(doc,{reviewed_at:now()});}else{doc.state="pending";}save(state);}return result({ok:true});}
  }
  if(url.pathname.endsWith("/scheduled-whatsapp")||url.pathname.endsWith("/event-reminders")){
    const events=url.pathname.endsWith("/event-reminders");
    if(action==="list")return result(events?{rules:state.rules}:{campaigns:state.campaigns});
    if(action==="preview")return result({count:body.audience==="test"?1:state.rows.filter(r=>r.categoria==="participante").length});
    if(action==="schedule"||action==="test"){state.campaigns.unshift({id:body.id,title:body.title||"Teste fictício",body:body.body||"",audience:body.audience||"test",scheduled_at:body.scheduledAt||now(),state:"scheduled",counts:{total:1,pending:1,dispatching:0,sent:0,skipped:0,uncertain:0,cancelled:0}});save(state);return result({ok:true});}
    if(action==="cancel"){const c=state.campaigns.find(c=>c.id===body.id);if(c){c.state="cancelled";c.counts.pending=0;c.counts.cancelled=1;save(state);}return result({ok:true});}
    if(action==="save"){const rule=state.rules.find(r=>r.id===body.ruleId);if(rule){Object.assign(rule,{body:body.body,offset_days:body.offsetDays,enabled_at:body.enabled?now():null,revision:crypto.randomUUID()});save(state);}return result({ok:true});}
  }
  if(url.pathname.endsWith("/registration-file"))return new Response("DOCUMENTO FICTÍCIO — sem conteúdo real",{headers:{"Content-Type":"text/plain"}});
  return fail("Operação indisponível na prévia sem dados reais.");
}
