import { validParticipationDeadline } from "./participation";

export async function readParticipationDeadline(): Promise<string|null> {
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if(!url || !key) return null;
  try {
    const response=await fetch(new URL("/rest/v1/participation_settings?select=deadline&id=eq.1",url),{
      headers:{apikey:key,Accept:"application/json"},cache:"no-store",signal:AbortSignal.timeout(4000),
    });
    if(!response.ok)return null;
    const rows=await response.json();
    return validParticipationDeadline(rows?.[0]?.deadline)?rows[0].deadline:null;
  } catch { return null; }
}
