"use client";

export type AdminArea = "registrations" | "payments" | "messages" | "documents" | "settings";
export const areaInfo = {
  registrations: { short: "Inscrições", title: "Gestão de inscrições", description: "Acompanhe participantes e equipe, filtre fichas e gerencie os registros." },
  payments: { short: "Pagamentos", title: "Central de pagamentos", description: "Configure valores, Pix, links de cartão e disponibilidade da central." },
  messages: { short: "Mensagens e agendamentos", title: "Mensagens e agendamentos", description: "Organize avisos automáticos, programe mensagens e acompanhe os envios." },
  documents: { short: "Documentos", title: "Conferência de documentos", description: "Acompanhe a triagem local e faça a conferência humana dos anexos." },
  settings: { short: "Grupo e edição", title: "Grupo e configurações da edição", description: "Mantenha o convite de WhatsApp, as datas do evento e o prazo da equipe atualizados." },
} satisfies Record<AdminArea, { short: string; title: string; description: string }>;



export default function AdminNavigation({ area, onNavigate, label }: { area: AdminArea; onNavigate: (area: AdminArea) => void; label: string }) {
  return (
    <aside className="w-full shrink-0 border-b border-[#342e23] bg-[#101010] px-4 py-4 lg:sticky lg:top-0 lg:min-h-screen lg:w-[246px] lg:border-b-0 lg:border-r lg:p-5">
      <div className="flex items-center gap-3 border-b border-[#302b25] pb-4 lg:pb-6">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/logo-forjados.png" alt="FORJADOS" className="h-12 w-12 rounded-xl border border-[#50402a] bg-black object-contain p-1"/>
        <div><p className="text-sm font-bold tracking-[.12em] text-[#E4BF79]">FORJADOS</p><p className="text-xs text-gray-400">Administração</p></div>
      </div>
      <label className="mt-3 block text-xs font-semibold text-gray-400 sm:hidden">Área administrativa<select aria-label="Área administrativa" value={area} onChange={e=>onNavigate(e.target.value as AdminArea)} className="mt-1 block w-full rounded-xl border border-[#C79A4A]/60 bg-[#201b13] py-3 pl-3 pr-8 text-sm font-bold text-[#F5D594]">{(Object.keys(areaInfo) as AdminArea[]).map(key=><option key={key} value={key}>{areaInfo[key].short}</option>)}</select></label>
      <nav aria-label="Áreas administrativas" className="mt-4 hidden gap-2 sm:grid sm:grid-cols-3 lg:grid-cols-1">
        {(Object.keys(areaInfo) as AdminArea[]).map(key => <button key={key} type="button" onClick={()=>onNavigate(key)} aria-current={key===area?"page":undefined} className={"flex min-h-12 items-center gap-2 rounded-xl border px-3 py-3 text-left text-sm font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#E4BF79] " +(key===area?"border-[#C79A4A]/60 bg-[#C79A4A]/15 text-[#F5D594]":"border-transparent text-gray-300 hover:border-[#38342c] hover:bg-white/5")}>
          <span aria-hidden="true" className={"h-2 w-2 shrink-0 rounded-full "+(key===area?"bg-[#E4BF79]":"bg-gray-700")}/>
          <span>{areaInfo[key].short}</span>
        </button>)}
      </nav>
      <div className="mt-3 rounded-xl border border-[#3a3122] bg-[#C79A4A]/5 p-3 sm:mt-6 lg:mt-10 lg:p-4"><p className="text-xs font-semibold text-gray-400">Próxima edição</p><p className="mt-1 text-sm font-bold leading-relaxed text-[#E4BF79]">{label}</p><a href="/" target="_blank" rel="noreferrer" className="mt-2 inline-block text-xs text-gray-300 underline underline-offset-4">Abrir site público</a></div>
    </aside>
  );
}
