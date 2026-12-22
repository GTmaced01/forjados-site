export type Edition = { start_date: string; end_date: string; revision?: string };
export const DEFAULT_EDITION: Edition = { start_date: "2027-03-12", end_date: "2027-03-14" };
export function validEditionDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < "2020-01-01" || value > "2100-12-31") return false;
  const date = new Date(value + "T00:00:00Z");
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0,10) === value;
}
export function validEdition(value: unknown): value is Edition {
  if (!value || typeof value !== "object") return false;
  const {start_date,end_date}=value as Edition;
  return validEditionDate(start_date) && validEditionDate(end_date) && start_date <= end_date;
}
const month = (day: string) => new Date(day+"T12:00:00Z").toLocaleDateString("pt-BR",{month:"long",timeZone:"UTC"});
export function formatEditionDate(day: string, year=true) {
  return new Date(day+"T12:00:00Z").toLocaleDateString("pt-BR",{day:"numeric",month:"long",...(year?{year:"numeric"}:{}),timeZone:"UTC"});
}
export function formatEdition(edition: Edition | null) {
  if (!edition) return "Data a confirmar";
  const {start_date:start,end_date:end}=edition;
  if(start===end) return formatEditionDate(start);
  if(start.slice(0,7)===end.slice(0,7)){
    const a=Number(start.slice(8)),b=Number(end.slice(8));
    const days=b-a===2?`${a}, ${a+1} e ${b}`:b-a===1?`${a} e ${b}`:`${a} a ${b}`;
    return `${days} de ${month(start)} de ${end.slice(0,4)}`;
  }
  return `${formatEditionDate(start,start.slice(0,4)!==end.slice(0,4))} a ${formatEditionDate(end)}`;
}
export const EDITION_DATE_LABEL=formatEdition(DEFAULT_EDITION);
export const EDITION_START=Date.parse(DEFAULT_EDITION.start_date+"T00:00:00-03:00");
export const EDITION_END=Date.parse(DEFAULT_EDITION.end_date+"T00:00:00-03:00")+86400000;

export function getEditionCountdown(now: number, edition: Edition = DEFAULT_EDITION) {
  const start=Date.parse(edition.start_date+"T00:00:00-03:00");
  const end=Date.parse(edition.end_date+"T00:00:00-03:00")+86400000;
  const status = now < start ? "upcoming" : now < end ? "edition" : "past";
  const secondsLeft = Math.max(0, Math.ceil((start - now) / 1000));
  return {status,days:Math.floor(secondsLeft/86400),hours:Math.floor(secondsLeft/3600)%24,minutes:Math.floor(secondsLeft/60)%60,seconds:secondsLeft%60} as const;
}
