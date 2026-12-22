import { validEdition, type Edition } from "./edition";
export async function readEdition(): Promise<Edition|null> {
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if(!url||!key) return null;
  try {
    const response=await fetch(new URL("/rest/v1/edition_settings?select=start_date,end_date,revision&id=eq.1",url),{headers:{apikey:key,Accept:"application/json"},cache:"no-store",signal:AbortSignal.timeout(4000)});
    if(!response.ok) return null;
    const rows=await response.json();
    return validEdition(rows?.[0])?rows[0]:null;
  } catch { return null; }
}
