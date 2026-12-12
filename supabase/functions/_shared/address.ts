export const BRAZIL_UFS = ['AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO'] as const;
export type AddressDetails = { cep: string | null; logradouro: string; numero_endereco: string; bairro: string | null; cidade: string; uf: string; complemento: string | null; endereco: string };
export function parseAddress(form: FormData): {errors: Record<string,string>; values: AddressDetails} {
  const errors: Record<string,string> = {};
  const read = (name:string, limit:number, label:string, required=true) => {
    const raw = form.get(name);
    if (raw !== null && typeof raw !== 'string') { errors[name]='Informe um texto válido.'; return ''; }
    const v = String(raw ?? '').replace(/\u0000/g,'').trim();
    if (required && !v) errors[name]='Informe '+label+'.';
    else if(v.length>limit) errors[name]='Use até '+limit+' caracteres.';
    return v;
  };
  const manual = form.get('cep_manual') === 'true';
  const cepRaw = read('cep',9,'o CEP',!manual);
  const cep = cepRaw.replace(/-/g,'');
  if (cepRaw && !/^\d{5}-?\d{3}$/.test(cepRaw)) errors.cep='Informe um CEP válido com 8 dígitos.';
  const logradouro=read('logradouro',120,'a rua ou logradouro');
  const numero=read('numero_endereco',25,'o número (ou S/N)');
  const bairro=read('bairro',65,'o bairro',false);
  const cidade=read('cidade',120,'a cidade');
  const uf=read('uf',2,'o estado');
  if (uf && !BRAZIL_UFS.some(x=>x===uf)) errors.uf='Selecione um estado válido.';
  const complemento=read('complemento',80,'o complemento',false);
  const formattedCep = cep ? cep.slice(0,5)+'-'+cep.slice(5) : null;
  const endereco=[logradouro,numero,bairro,complemento,formattedCep?'CEP '+formattedCep:''].filter(Boolean).join(', ');
  if(endereco.length>240) errors.logradouro='O endereço completo deve ter até 240 caracteres. Abrevie o logradouro ou complemento.';
  return {errors,values:{cep:formattedCep,logradouro,numero_endereco:numero,bairro:bairro||null,cidade,uf,complemento:complemento||null,endereco}};
}
