export type ExportScope="participante"|"equipe"|"todos";
export type ExportKind="todos"|"pagos"|"pendentes"|"cancelados"|"menores"|"aniversariantes"|"camisas"|"participacao_sim"|"participacao_nao"|"participacao_indefinido"|"participacao_sem_resposta";
type ExportRow={categoria?:string|null;pagamento_status:string;camisa?:string|null;participacao_status?:string|null};
export function selectExport<T extends ExportRow>(rows:readonly T[],scope:ExportScope,kind:ExportKind,isMinor:(row:T)=>boolean,birthday:(row:T)=>boolean):T[]{
  return rows.filter(row=>{
    if(scope!=="todos"&&(row.categoria||"participante")!==scope)return false;
    if(kind.startsWith("participacao_")){
      if(row.categoria!=="equipe")return false;
      const expected=kind.slice("participacao_".length);
      return expected==="sem_resposta"?!row.participacao_status:row.participacao_status===expected;
    }
    const paid=row.pagamento_status==="pago"||row.pagamento_status==="approved";
    if(kind==="pagos")return paid;
    if(kind==="pendentes")return !paid&&row.pagamento_status!=="cancelado";
    if(kind==="cancelados")return row.pagamento_status==="cancelado";
    if(kind==="menores")return isMinor(row);
    if(kind==="aniversariantes")return birthday(row);
    return true;
  });
}
export function shirtCounts(rows:readonly ExportRow[]){
  return ["PP","P","M","G","GG","XG","EXG"].map(tamanho=>({tamanho,quantidade:rows.filter(row=>String(row.camisa||"").trim().toUpperCase()===tamanho).length}));
}
export function exportFilename(scope:ExportScope,kind:ExportKind){
  return `forjados-${scope==="participante"?"participantes":scope}-${kind==="camisas"?"quantidade-camisas":kind}.csv`;
}
