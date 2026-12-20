"use client";
import { useState, useEffect } from "react";
import Image from "next/image";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import {
  type Charge,
  pixCode,
  money,
  MAX_RECEIPT,
  receiptType,
} from "../../supabase/functions/_shared/manual-payment";
import SiteFooter from "../_components/SiteFooter";

const messages: Record<string, string> = {
  missing: "Não encontramos a inscrição. Confira o CPF ou preencha sua ficha.",
  disabled:
    "Os pagamentos ainda não estão disponíveis. Volte mais tarde com o CPF da inscrição.",
  limited: "Muitas consultas. Aguarde uma hora para tentar novamente.",
  bot: "Não foi possível concluir a verificação de segurança. Atualize a página e tente novamente.",
  invalid: "Confira o CPF ou o formato do comprovante.",
  expired:
    "A consulta expirou ou mudou. Consulte o CPF novamente antes de reenviar. Se já pagou, não pague de novo.",
  unavailable:
    "Não conseguimos consultar o sistema. Se já enviou o comprovante, consulte novamente antes de reenviar.",
  blocked:
    "Procure a equipe do FORJADOS antes de fazer um pagamento para esta inscrição.",
  em_analise:
    "Comprovante recebido. A equipe vai conferir o pagamento. Você pode voltar aqui com seu CPF para consultar o resultado.",
  pago: "Pagamento confirmado. Não é necessário pagar novamente.",
};
const primary =
  "block w-full rounded-xl bg-[#E0B561] px-4 py-3.5 text-center font-extrabold text-black hover:bg-[#F1CB82] disabled:opacity-60";
const secondary =
  "rounded-xl border border-[#695333] px-4 py-3 font-bold text-[#E4BF79] hover:border-[#E4BF79]";
async function request(form: FormData) {
  const res = await fetch("/api/pagamento", {
    method: "POST",
    body: form,
    cache: "no-store",
  });
  return await res.json();
}
export default function Central() {
  const [charge, setCharge] = useState<Charge | null>(null);
  const [status, setStatus] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [method, setMethod] = useState<"pix" | "card">("pix");
  async function submit(form: FormData) {
    setBusy(true);
    setNotice("");
    try {
      const data = await request(form);
      if (data.status === "pendente" || data.status === "recusado") {
        setCharge(data);
        setStatus("");
        setMethod("pix");
      } else if (
        form.has("receipt") &&
        ["invalid", "bot", "unavailable"].includes(data.status)
      )
        setNotice(messages[data.status]);
      else {
        setCharge(null);
        setStatus(data.status in messages ? data.status : "unavailable");
      }
    } catch {
      setNotice(messages.unavailable);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    let recent;
    try {
      recent = sessionStorage.getItem("forjados.payment");
      sessionStorage.removeItem("forjados.payment");
    } catch {
      return;
    }
    if (recent) {
      const form = new FormData();
      form.set("recent", recent);
      queueMicrotask(() => void submit(form));
    }
  }, []);
  async function copy(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      setNotice(label + " copiado com sucesso.");
    } catch {
      setNotice("Selecione e copie a chave Pix manualmente.");
    }
  }
  const code = charge
    ? pixCode(charge.pix, charge.recipient, charge.city, charge.cents)
    : "";
  const finished = ["pago", "em_analise", "blocked", "disabled"].includes(
    status,
  );
  return (
    <>
      <main className="min-h-screen bg-[#0F0F10] px-4 py-10 text-white sm:py-16">
        <div className="mx-auto max-w-lg">
          <Link href="/" className="mx-auto block w-32">
            <Image width={509} height={490} unoptimized
              src="/logo-forjados.png"
              alt="FORJADOS · Início"
              className="w-full"
            />
          </Link>
          <h1 className="mb-7 mt-4 text-center text-3xl font-black tracking-tight">
            Central de pagamentos
          </h1>
          <section
            className="space-y-5 rounded-3xl border border-[#36332D] bg-[#191919] p-5 shadow-xl sm:p-8"
            aria-busy={busy}
          >
            {status && (
              <div role="status" className="space-y-2">
                {finished && (
                  <h2 className="text-xl font-bold text-[#E4BF79]">
                    {status === "pago"
                      ? "Pago"
                      : status === "em_analise"
                        ? "Em análise"
                        : status === "disabled"
                          ? "Abertura em breve"
                          : "Atendimento da equipe"}
                  </h2>
                )}
                <p className="leading-relaxed text-gray-200">
                  {messages[status]}
                </p>
                {status === "missing" && (
                  <div className="flex gap-5 text-[#E4BF79] underline">
                    <Link href="/inscricao">Participante</Link>
                    <Link href="/inscricaoequipe">Equipe</Link>
                  </div>
                )}
              </div>
            )}
            {!charge && !finished && (
              <form
                className="space-y-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  void submit(new FormData(e.currentTarget));
                }}
              >
                <label className="block font-semibold">
                  CPF da inscrição
                  <input
                    name="cpf"
                    required
                    autoComplete="off"
                    inputMode="numeric"
                    maxLength={14}
                    placeholder="000.000.000-00"
                    className="mt-2 w-full rounded-xl border border-[#494949] bg-[#101010] p-4 text-lg tracking-wide focus:border-[#E4BF79]"
                  />
                </label>
                <button disabled={busy} className={primary}>
                  {busy ? "Consultando…" : "Consultar inscrição"}
                </button>
              </form>
            )}
            {charge && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-semibold text-gray-200">
                    {charge.category === "equipe" ? "Equipe" : "Participante"}
                  </h2>
                  <strong className="text-3xl text-[#E4BF79]">
                    {money(charge.cents)}
                  </strong>
                </div>
                {charge.status === "recusado" && (
                  <p className="rounded-xl bg-red-950/40 p-3 text-red-200">
                    Comprovante recusado. Se já pagou, confira os dados e envie
                    o comprovante correto. Não repita o pagamento.
                  </p>
                )}
                {charge.link && (
                  <div className="flex gap-2 rounded-2xl bg-black/50 p-1.5">
                    {(["pix", "card"] as const).map((m) => (
                      <button
                        type="button"
                        key={m}
                        aria-pressed={m === method}
                        onClick={() => {
                          setMethod(m);
                          setNotice("");
                        }}
                        className={
                          "flex-1 rounded-xl py-3 font-bold " +
                          (m === method
                            ? "bg-[#E0B561] text-black"
                            : "text-gray-300")
                        }
                      >
                        {m === "pix" ? "Pix" : "Cartão"}
                      </button>
                    ))}
                  </div>
                )}
                {method === "pix" ? (
                  <div className="space-y-4 text-center">
                    <QRCodeSVG
                      value={code}
                      marginSize={4}
                      size={200}
                      title="QR Code Pix"
                      className="mx-auto rounded-xl"
                    />
                    <p className="text-sm text-gray-300">
                      Confira o beneficiário no banco
                      <br />
                      <strong className="text-base text-white">
                        {charge.recipient}
                      </strong>
                    </p>
                    <button
                      className={primary}
                      onClick={() => copy(code, "Código Pix")}
                    >
                      Copiar código Pix
                    </button>
                    <p className="select-all break-all text-sm text-gray-300">
                      {charge.pix}
                    </p>
                    <button
                      className="text-sm font-bold text-[#E4BF79] underline"
                      onClick={() => copy(charge.pix, "Pix")}
                    >
                      Copiar somente a chave
                    </button>
                  </div>
                ) : (
                  <div className="space-y-4">
                    <p>{charge.installments}</p>
                    <a
                      className={primary}
                      href={charge.link}
                      rel="noopener noreferrer"
                      target="_blank"
                    >
                      Pagar com cartão ↗
                    </a>
                    <p className="break-all text-sm text-gray-300">
                      Confira o valor em {new URL(charge.link).hostname}.
                      Depois, volte aqui e envie o comprovante.
                    </p>
                  </div>
                )}
                <form
                  className="space-y-4 border-t border-white/10 pt-5"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const form = new FormData(e.currentTarget);
                    const file = form.get("receipt");
                    if (
                      !(file instanceof File) ||
                      file.size > MAX_RECEIPT ||
                      !receiptType(new Uint8Array(await file.arrayBuffer()))
                    ) {
                      setNotice(
                        "Envie um arquivo JPG, PNG ou PDF de até 2 MB.",
                      );
                      return;
                    }
                    form.set("ticket", charge.ticket);
                    void submit(form);
                  }}
                >
                  <label className="block text-lg font-bold">
                    Já pagou?
                    <span className="mt-1 block text-sm font-normal text-gray-300">
                      Anexe o comprovante em JPG, PNG ou PDF de até 2 MB. Evite
                      enviar o extrato completo.
                    </span>
                    <input
                      name="receipt"
                      type="file"
                      required
                      accept="image/jpeg,image/png,application/pdf"
                      className="mt-3 w-full rounded-xl border border-dashed border-[#555] p-3 text-sm font-normal file:mr-2 file:rounded-md file:bg-[#393939] file:p-2 file:text-white"
                    />
                  </label>
                  <button disabled={busy} className={secondary + " w-full"}>
                    {busy ? "Enviando…" : "Enviar comprovante"}
                  </button>
                </form>
              </>
            )}
            <p role="status" className="text-sm text-[#E4BF79] empty:hidden">
              {notice}
            </p>
            {(charge || finished) && status !== "disabled" && (
              <button
                type="button"
                disabled={busy}
                onClick={() => {
                  setCharge(null);
                  setStatus("");
                  setNotice("");
                }}
                className="text-sm text-gray-300 underline"
              >
                Consultar outro CPF
              </button>
            )}
          </section>
          <Link
            href="/"
            className="mt-6 block text-center text-sm font-semibold text-[#E4BF79]"
          >
            Voltar ao site
          </Link>
        </div>
      </main>
      <SiteFooter preservePage />
    </>
  );
}
