export type Settings = {
  enabled: boolean;
  pix: string;
  recipient: string;
  city: string;
  equipe: number;
  participante: number;
  equipe_link: string;
  participante_link: string;
  installments: string;
  revision: string;
};
export type Charge = {
  status: "pendente" | "recusado";
  category: "equipe" | "participante";
  cents: number;
  pix: string;
  recipient: string;
  city: string;
  link: string;
  installments: string;
  ticket: string;
};
export const MAX_RECEIPT = 2 * 1024 * 1024;
export function safeLink(value: unknown) {
  if (
    typeof value !== "string" ||
    value.length > 2048 ||
    !/^https:\/\/[^\s\\]+$/.test(value)
  )
    return false;
  try {
    const u = new URL(value);
    return !u.username && !u.password && u.hostname.includes(".");
  } catch {
    return false;
  }
}
export function receiptType(bytes: Uint8Array) {
  if (bytes.length < 16 || bytes.length > MAX_RECEIPT) return null;
  const starts = (...head: number[]) => head.every((v, i) => bytes[i] === v);
  if (starts(255, 216, 255)) return { ext: "jpg", type: "image/jpeg" };
  if (starts(137, 80, 78, 71, 13, 10, 26, 10))
    return { ext: "png", type: "image/png" };
  if (starts(37, 80, 68, 70, 45))
    return { ext: "pdf", type: "application/pdf" };
  return null;
}
export function money(cents: number) {
  return (cents / 100).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}
function field(id: string, value: string) {
  if (!value.length || value.length > 99) throw new Error("Campo Pix inválido");
  return id + String(value.length).padStart(2, "0") + value;
}
function clean(text: string, max: number) {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9 ]/g, " ")
    .replace(/ +/g, " ")
    .trim()
    .slice(0, max)
    .trim();
}
export function pixCode(
  key: string,
  name: string,
  city: string,
  cents: number,
) {
  if (
    !Number.isSafeInteger(cents) ||
    cents < 1 ||
    cents > 99999999 ||
    key.length > 77 ||
    !/^(?:\d{11}|\d{14}|\+[1-9]\d{7,14}|[\w.+-]+@[\w.-]+\.[a-zA-Z]{2,}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i.test(
      key,
    )
  )
    throw new Error("Confira a chave Pix e o valor.");
  const data =
    "000201" +
    field("26", field("00", "br.gov.bcb.pix") + field("01", key)) +
    "520400005303986" +
    field("54", (cents / 100).toFixed(2)) +
    "5802BR" +
    field("59", clean(name, 25)) +
    field("60", clean(city, 15)) +
    "62070503***6304";
  let crc = 0xffff;
  for (const c of data) {
    crc ^= c.charCodeAt(0) << 8;
    for (let j = 0; j < 8; j++)
      crc = ((crc << 1) ^ (crc & 0x8000 ? 0x1021 : 0)) & 0xffff;
  }
  return data + crc.toString(16).toUpperCase().padStart(4, "0");
}
