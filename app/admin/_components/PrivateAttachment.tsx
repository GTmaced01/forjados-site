import { demoFetch } from "../../lib/demo-fixture";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { supabase } from "../../lib/supabase";

function trustedFileUrl(value: string) {
  try {
    const url = new URL(value);
    const origin = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL!).origin;
    if (url.origin === origin && url.pathname === "/functions/v1/registration-file" &&
        /^[a-f0-9]{64}$/i.test(url.searchParams.get("token") || "") && !url.username && !url.password) return url;
  } catch { /* Invalid reference; never send a session token elsewhere. */ }
  throw new Error("Referência de documento inválida.");
}

async function getFile(value: string, signal?: AbortSignal) {
  const url = trustedFileUrl(value);
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session) throw new Error("Entre novamente no painel.");
  const response = await demoFetch(url, { headers: { Authorization: "Bearer " + data.session.access_token },
    cache: "no-store", credentials: "omit", redirect: "error", signal });
  if (!response.ok) throw new Error("Não foi possível acessar o documento. Atualize sua sessão.");
  return response.blob();
}

export function PrivateAttachment({ url, className, children }: { url: string; className?: string; children: ReactNode }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function download() {
    setBusy(true); setError("");
    try {
      const blob = await getFile(url, AbortSignal.timeout(60000));
      const extensions: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "application/pdf": "pdf" };
      const objectUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = objectUrl;
      link.download = "documento-forjados." + (extensions[blob.type] || "bin");
      link.click();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
    } catch (err) { setError(err instanceof Error ? err.message : "Não foi possível baixar o documento."); }
    finally { setBusy(false); }
  }
  return <div>
    <button type="button" onClick={download} disabled={busy} className={className}>{busy ? "Baixando..." : children}</button>
    {error && <p role="alert" className="mt-1 text-xs text-red-300">{error}</p>}
  </div>;
}

export function PrivatePhoto({ url, alt, className }: { url: string; alt: string; className: string }) {
  const [photo, setPhoto] = useState<{ url: string; src: string } | null>(null);
  const [failedUrl, setFailedUrl] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    let local = "";
    getFile(url, controller.signal).then(blob => {
      if (controller.signal.aborted) return;
      if (!["image/jpeg", "image/png", "image/webp"].includes(blob.type)) throw new Error("Foto inválida");
      local = URL.createObjectURL(blob);
      setPhoto({ url, src: local });
    }).catch(() => { if (!controller.signal.aborted) setFailedUrl(url); });
    return () => { controller.abort(); if (local) URL.revokeObjectURL(local); };
  }, [url]);
  return <PrivateAttachment url={url} className="block" >
    {photo?.url === url && failedUrl !== url ? <img src={photo.src} alt={alt} className={className} /> : <span className="text-xs text-gray-400">{failedUrl === url ? "Foto indisponível" : "Carregando foto..."}</span>}
  </PrivateAttachment>;
}
