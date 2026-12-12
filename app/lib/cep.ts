import { BRAZIL_UFS } from "../../supabase/functions/_shared/address";
export type CepResult = { cep: string; logradouro: string; bairro: string; cidade: string; uf: string; referencia: string };
export function formatCep(value: string) { const digits=value.replace(/\D/g,"").slice(0,8); return digits.length>5?digits.slice(0,5)+"-"+digits.slice(5):digits; }
export function cepLookupPath(params: URLSearchParams) {
  const cep=params.get("cep");
  if(cep!==null) return /^\d{8}$/.test(cep)?cep+"/json/":null;
  const uf=params.get("uf")||"", cidade=(params.get("cidade")||"").trim(), rua=(params.get("logradouro")||"").trim();
  if(!BRAZIL_UFS.some(x=>x===uf)||cidade.length<3||cidade.length>120||rua.length<3||rua.length>120||!/[A-Za-zÀ-ÿ0-9]/.test(cidade)||!/[A-Za-zÀ-ÿ0-9]/.test(rua))return null;
  // Treat fields as individual path segments, not as user-controlled URLs.
  if(/[\/\\?#%\u0000-\u001f]/.test(cidade+rua))return null;
  return [uf,cidade,rua,"json",""].map(encodeURIComponent).join("/");
}
export function normalizeCep(value: unknown): CepResult | null {
  if(!value||typeof value!=="object")return null;
  const v=value as Record<string,unknown>;
  if(v.erro||typeof v.cep!=="string"||!/^\d{5}-?\d{3}$/.test(v.cep)||typeof v.localidade!=="string"||!v.localidade.trim()||typeof v.uf!=="string"||!BRAZIL_UFS.some(x=>x===v.uf))return null;
  const str=(key:string,max:number)=>typeof v[key]==="string"?v[key].trim().slice(0,max):"";
  return {cep:formatCep(v.cep),logradouro:str("logradouro",120),bairro:str("bairro",65),cidade:str("localidade",120),uf:v.uf,referencia:str("complemento",80)};
}
