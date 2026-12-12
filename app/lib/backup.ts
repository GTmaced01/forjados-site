import { Zip, ZipPassThrough, strToU8 } from "fflate";

export type BackupFile = {
  registration_id: string;
  kind: "foto" | "comprovante" | "autorizacao" | "pastoral";
  expected_token: string;
  archive_path: string;
};
export type BackupManifest = {
  version: number;
  exported_at: string;
  registrations: Record<string, unknown>[];
  files: BackupFile[];
};
export function csvCell(value: unknown) {
    let text = value === null || value === undefined ? "" :
      typeof value === "object" ? JSON.stringify(value) : String(value);
    if (/^[\s]*[=+\-@]/.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"', '""') + '"';
}
export function registrationsCsv(rows: Record<string, unknown>[]) {
  const columns = Array.from(new Set(rows.flatMap(row => Object.keys(row))));
  return "\uFEFF" + [columns.map(csvCell).join(";"), ...rows.map(row => columns.map(key => csvCell(row[key])).join(";"))].join("\r\n");
}
export async function buildBackup(
  manifest: BackupManifest,
  download: (file: BackupFile) => Promise<Uint8Array>,
  progress: (message: string) => void = () => {},
) {
  const chunks: ArrayBuffer[] = [];
  let error: Error | undefined;
  let finished = false;
  let totalBytes = 0;
  const paths = new Set<string>();
  const zip = new Zip((failure, data, final) => {
    if (failure) { error = failure; return; }
    chunks.push(new Uint8Array(data).buffer);
    finished = final;
  });
  function add(path: string, bytes: Uint8Array) {
    if (paths.has(path)) throw new Error("Anexo duplicado. O backup não foi concluído.");
    paths.add(path);
    totalBytes += bytes.byteLength;
    if (totalBytes > 1024 * 1024 * 1024) throw new Error("O backup excedeu a capacidade de download deste navegador.");
    const entry = new ZipPassThrough(path);
    zip.add(entry);
    entry.push(bytes, true);
    if (error) throw error;
  }
  try {
    add("inscricoes.json", strToU8(JSON.stringify(manifest.registrations, null, 2)));
    add("inscricoes.csv", strToU8(registrationsCsv(manifest.registrations)));
    const files = [];
    for (let index = 0; index < manifest.files.length; index++) {
      const file = manifest.files[index];
      if (!/^anexos\/[a-f0-9-]{36}\/(foto|comprovante|autorizacao|pastoral)\.(jpg|jpeg|png|webp|pdf|bin)$/i.test(file.archive_path)) {
        throw new Error("Nome de anexo inválido. O backup não foi concluído.");
      }
      progress("Baixando anexos: " + (index + 1) + " de " + manifest.files.length);
      const bytes = await download(file);
      if (!bytes.byteLength) throw new Error("Um anexo está vazio. O backup não foi concluído.");
      const digest = await crypto.subtle.digest("SHA-256", new Uint8Array(bytes).buffer);
      const sha256 = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
      add(file.archive_path, bytes);
      files.push({ registration_id: file.registration_id, kind: file.kind, archive_path: file.archive_path, bytes: bytes.byteLength, sha256 });
    }
    add("manifesto.json", strToU8(JSON.stringify({
      version: manifest.version, exported_at: manifest.exported_at,
      registration_count: manifest.registrations.length, attachment_count: files.length, files,
    }, null, 2)));
    add("LEIA-ME.txt", strToU8(
      "BACKUP GERAL FORJADOS\n\n" +
      "inscricoes.json contém todos os campos originais das inscrições, sem filtros.\n" +
      "inscricoes.csv contém os mesmos campos em formato de planilha; valores que parecem fórmulas são protegidos.\n" +
      "anexos/ contém os arquivos originais, separados pelo identificador da inscrição.\n" +
      "manifesto.json relaciona os anexos e seus hashes SHA-256 para conferir a integridade.\n" +
      "Os links originais no JSON podem deixar de funcionar após exclusões; use os arquivos da pasta anexos.\n" +
      "A restauração deste arquivo é manual. Guarde o ZIP em local protegido, pois contém dados pessoais e de saúde.\n"
    ));
    progress("Finalizando backup...");
    zip.end();
    if (error) throw error;
    if (!finished) throw new Error("Não foi possível concluir o ZIP.");
    return new Blob(chunks, { type: "application/zip" });
  } catch (failure) {
    zip.terminate();
    throw failure;
  }
}
