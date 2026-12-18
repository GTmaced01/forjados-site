// Domain-separated internal Vercel -> Edge request authentication.
// The registration CAPTCHA secret stays on the two servers.
const enc=new TextEncoder();
const hex=(v:Uint8Array)=>Array.from(v,b=>b.toString(16).padStart(2,"0")).join("");
async function hmacKey(secret:string) {
  if(secret.length<64)throw new Error("Participation secret unavailable");
  return crypto.subtle.importKey("raw",enc.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);
}
export async function participationHash(secret:string,purpose:string,value:string) {
  return hex(new Uint8Array(await crypto.subtle.sign("HMAC",await hmacKey(secret),enc.encode("participation/hash/"+purpose+"|"+value))));
}
export async function signParticipationRequest(secret:string,body:string,now=Date.now()) {
  const expiry=Math.floor(now/1000)+120,nonce=crypto.randomUUID().replace(/-/g,"");
  const prefix=expiry+"."+nonce;
  const signature=hex(new Uint8Array(await crypto.subtle.sign("HMAC",await hmacKey(secret),enc.encode("participation/request/v1|"+prefix+"|"+body))));
  return prefix+"."+signature;
}
export async function verifyParticipationRequest(secret:string,body:string,signature:string,now=Date.now()) {
  const m=/^(\d{10})\.([0-9a-f]{32})\.([0-9a-f]{64})$/.exec(signature);
  if(!m)return null;
  const expiresAt=Number(m[1])*1000;
  if(expiresAt<=now||expiresAt>now+125000)return null;
  const bytes=Uint8Array.from(m[3].match(/../g)!,h=>parseInt(h,16));
  const valid=await crypto.subtle.verify("HMAC",await hmacKey(secret),bytes,enc.encode("participation/request/v1|"+m[1]+"."+m[2]+"|"+body));
  return valid?{nonce:m[2],expiresAt}:null;
}
export function normalizeParticipationCpf(value:unknown):string|null {
  if(typeof value!=="string"||value.length>20||!/^[\d.\-\s]+$/.test(value))return null;
  const cpf=value.replace(/\D/g,"");
  if(cpf.length!==11||/^(\d)\1{10}$/.test(cpf))return null;
  const digit=(len:number)=>{let sum=0;for(let i=0;i<len;i++)sum+=Number(cpf[i])*(len+1-i);const remainder=11-sum%11;return remainder>=10?0:remainder;};
  return digit(9)===Number(cpf[9])&&digit(10)===Number(cpf[10])?cpf:null;
}
export function validParticipationTicket(id:unknown,token:unknown):boolean {
  return typeof id==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)
    &&typeof token==="string"&&/^[0-9a-f]{64}$/.test(token);
}
export function participationToken() {return hex(crypto.getRandomValues(new Uint8Array(32)));}
