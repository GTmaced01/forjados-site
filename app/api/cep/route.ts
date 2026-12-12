import { cepLookupPath, normalizeCep } from "../../lib/cep";
export async function GET(request: Request) {
  const path=cepLookupPath(new URL(request.url).searchParams);
  if(!path)return Response.json({error:"Informe um CEP de oito dígitos ou UF, cidade e logradouro válidos."},{status:400});
  try {
    const response=await fetch("https://viacep.com.br/ws/"+path,{signal:AbortSignal.timeout(7000),redirect:"error",cache:"force-cache",next:{revalidate:86400}});
    if(!response.ok)throw new Error("Consulta indisponível");
    const raw=await response.json();
    const results=(Array.isArray(raw)?raw:[raw]).map(normalizeCep).filter(Boolean).slice(0,50);
    return Response.json({results},{headers:{"Cache-Control":"no-store"}});
  }catch{
    return Response.json({error:"Não foi possível consultar o CEP agora. Tente novamente ou preencha o endereço manualmente."},{status:503,headers:{"Cache-Control":"no-store"}});
  }
}
