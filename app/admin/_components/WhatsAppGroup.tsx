"use client";

import { useState, useEffect } from "react";
import {
  groupStatus,
  inviteMessage,
  whatsappPhone,
  type GroupParticipant,
} from "../../lib/whatsapp-group";
import { csvCell } from "../../lib/backup";

type RequestAdmin = (query: string, init?: RequestInit) => Promise<Response>;
type Settings = {
  invite_url: string | null;
  enabled: boolean;
  revision: string;
};
type Progress = Pick<
  GroupParticipant,
  "whatsapp_aberto_em" | "whatsapp_confirmado_em"
>;
const labels = {
  todos: "Participantes",
  pendente: "Sem acesso registrado",
  aberto: "Convite acessado",
  confirmado: "Entrada confirmada",
};
export type GroupFilter = keyof typeof labels;
const options = Object.keys(labels) as GroupFilter[];
const outline =
  "rounded-xl border border-white/20 px-3 py-2 text-sm font-bold hover:border-amber-400 disabled:opacity-50";
const date = (value?: string | null) =>
  value ? new Date(value).toLocaleString("pt-BR") : "";
async function post(request: RequestAdmin, body: object) {
  return (
    await request("", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
  ).json();
}

function exportPending(rows: GroupParticipant[]) {
  const data = [
    ["Nome", "WhatsApp", "Grupo", "Primeiro acesso"],
    ...rows.map((item) => [
      item.nome,
      item.telefone,
      labels[groupStatus(item)!],
      date(item.whatsapp_aberto_em),
    ]),
  ];
  const csv = data.map((line) => line.map(csvCell).join(";")).join("\r\n");
  const url = URL.createObjectURL(
    new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }),
  );
  const link = document.createElement("a");
  link.href = url;
  link.download = "forjados-grupo-sem-confirmacao.csv";
  link.click();
  URL.revokeObjectURL(url);
}

export function GroupSettings({
  rows,
  request,
  filter,
  onFilter,
  onEnabled,
  complete,
}: {
  rows: GroupParticipant[];
  request: RequestAdmin;
  filter: GroupFilter;
  onFilter: (value: GroupFilter) => void;
  onEnabled: (enabled: boolean) => void;
  complete: boolean;
}) {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [link, setLink] = useState("");
  const [enabled, setEnabled] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let live = true;
    request("?action=whatsapp-settings")
      .then((r) => r.json())
      .then((s: Settings) => {
        if (!live) return;
        setSettings(s);
        setLink(s.invite_url ?? "");
        setEnabled(s.enabled);
        onEnabled(s.enabled);
        setMessage("");
      })
      .catch(() => {
        if (live) setMessage("Não foi possível carregar o grupo.");
      });
    return () => {
      live = false;
    };
  }, [request, onEnabled, attempt]);

  async function save() {
    if (!settings || busy) return;
    setBusy(true);
    setMessage("");
    try {
      const result: Settings = await post(request, {
        action: "whatsapp-settings",
        link: link.trim(),
        enabled,
        revision: settings.revision,
      });
      setSettings(result);
      setLink(result.invite_url ?? "");
      onEnabled(result.enabled);
      setEnabled(result.enabled);
      setMessage(
        result.enabled
          ? "Convite ativo para novas fichas de participantes."
          : "Convite desativado.",
      );
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "Erro ao salvar o grupo.");
    } finally {
      setBusy(false);
    }
  }
  const participants = rows.filter((item) => groupStatus(item) !== null);
  const pending = participants.filter((item) => !item.whatsapp_confirmado_em);
  return (
    <section className="rounded-2xl border border-[#35312a] bg-[#141414] p-5">
      <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-black">Grupo do WhatsApp</h2>
        {settings && (
          <span
            className={settings.enabled ? "text-emerald-300" : "text-gray-300"}
          >
            {settings.enabled ? "Convite ativo" : "Convite desativado"}
          </span>
        )}
      </div>
      <p className="mt-2 text-sm text-gray-300">
        Somente participantes. Confirme a entrada depois de conferir o número no
        WhatsApp. Acessar o convite não garante a entrada.
      </p>
      {settings && (
        <div className="mt-4 rounded-2xl border border-white/15 p-4">
          <label className="mt-4 block text-sm">
            Link de convite do WhatsApp
            <input
              type="url"
              value={link}
              autoComplete="off"
              disabled={busy}
              onChange={(e) => {
                setLink(e.target.value);
                setMessage("");
              }}
              placeholder="https://chat.whatsapp.com/…"
              maxLength={512}
              className="mt-2 w-full rounded-xl border border-white/25 bg-black p-3"
            />
          </label>
          <label className="my-4 flex items-center gap-3 text-sm">
            <input
              type="checkbox"
              checked={enabled}
              disabled={busy}
              onChange={(e) => {
                setEnabled(e.target.checked);
                setMessage("");
              }}
              className="h-5 w-5 accent-emerald-400"
            />
            Ativar convite após o envio da ficha de participante
          </label>
          <p className="mb-4 text-sm text-gray-300">
            Ative a aprovação de novos membros no WhatsApp. Cada convite pessoal
            vale 14 dias. Alterar a configuração invalida os convites pessoais
            anteriores. Para revogar o link do grupo já compartilhado,
            redefina-o no WhatsApp.
          </p>
          <button
            type="button"
            onClick={save}
            disabled={
              busy ||
              ((settings.invite_url ?? "") === link.trim() &&
                settings.enabled === enabled)
            }
            className="rounded-xl bg-emerald-400 px-5 py-3 font-bold text-black disabled:opacity-50"
          >
            {busy ? "Salvando…" : "Salvar configuração"}
          </button>
        </div>
      )}
      {message && (
        <p role="status" className="mt-3 text-sm text-amber-200">
          {message}{" "}
          {!settings && (
            <button
              type="button"
              className="underline"
              onClick={() => retry((i) => i + 1)}
            >
              Tentar novamente
            </button>
          )}
        </p>
      )}
      <h3 className="mt-6 text-sm font-bold">Acompanhamento da entrada</h3>
      {!complete && <p className="mt-2 text-sm text-gray-400">Aguardando lista completa de inscrições.</p>}
      <div className="my-4 grid grid-cols-2 gap-2">
        {options.map((key) => (
          <button
            type="button"
            key={key}
            aria-pressed={filter === key}
            disabled={!complete}
            onClick={() => onFilter(filter === key ? "todos" : key)}
            className={
              "rounded-2xl border p-3 text-left text-sm " +
              (filter === key
                ? "border-emerald-400 bg-emerald-400/10"
                : "border-white/15 bg-black/40")
            }
          >
            {labels[key]}
            <strong className="mt-2 block text-2xl text-emerald-200">
              {!complete ? "—" : key === "todos"
                ? participants.length
                : participants.filter((item) => groupStatus(item) === key)
                    .length}
            </strong>
          </button>
        ))}
      </div>
      <button
        type="button"
        disabled={!complete || !pending.length}
        className={outline}
        onClick={() => exportPending(pending)}
      >
        Exportar todos sem confirmação ({pending.length})
      </button>
      </div>
    </section>
  );
}

export function GroupActions({
  item,
  enabled,
  request,
  onChange,
}: {
  item: GroupParticipant;
  enabled: boolean;
  request: RequestAdmin;
  onChange: (id: string, progress: Progress) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const status = groupStatus(item);
  if (!status) return null;

  async function confirmEntry() {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await post(request, {
        action: "whatsapp-confirm",
        id: item.id,
        confirmed: !item.whatsapp_confirmado_em,
      });
      onChange(item.id, {
        whatsapp_aberto_em: result.whatsapp_aberto_em,
        whatsapp_confirmado_em: result.whatsapp_confirmado_em,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao registrar a entrada.");
    } finally {
      setBusy(false);
    }
  }
  async function invite() {
    if (busy || !enabled) return;
    if (!whatsappPhone(item.telefone)) {
      setError("Confira o telefone e o DDD.");
      return;
    }
    setBusy(true);
    setError("");
    const tab = window.open("about:blank", "_blank");
    try {
      if (!tab)
        throw new Error("Permita abrir uma nova aba para enviar o convite.");
      tab.opener = null;
      const result = await post(request, {
        action: "whatsapp-invite",
        id: item.id,
      });
      tab.location.replace(inviteMessage(item, result.ticket));
    } catch (e) {
      tab?.close();
      setError(e instanceof Error ? e.message : "Erro ao abrir o WhatsApp.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="mt-3 grid min-w-40 gap-2 whitespace-normal text-xs">
      <strong
        className={
          status === "confirmado" ? "text-emerald-300" : "text-amber-200"
        }
      >
        {labels[status]}
      </strong>
      {item.whatsapp_aberto_em && (
        <span>Primeiro acesso em {date(item.whatsapp_aberto_em)}</span>
      )}
      {item.whatsapp_confirmado_em && (
        <span>Entrada registrada em {date(item.whatsapp_confirmado_em)}</span>
      )}
      {enabled && status !== "confirmado" && (
        <button
          type="button"
          className={outline + " text-emerald-300"}
          disabled={busy}
          onClick={invite}
        >
          {status === "aberto" ? "Reenviar convite" : "Enviar convite"}
        </button>
      )}
      <button
        type="button"
        className={outline}
        disabled={busy}
        onClick={confirmEntry}
      >
        {status === "confirmado" ? "Desfazer confirmação" : "Confirmar entrada"}
      </button>
      {error && (
        <span role="alert" className="text-red-300">
          {error}
        </span>
      )}
    </div>
  );
}
