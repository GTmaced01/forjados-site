export async function paymentEnabled() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL,
    key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return false;
  try {
    const res = await fetch(
      new URL("/rest/v1/manual_payment_settings?select=enabled", url),
      {
        headers: { apikey: key },
        cache: "no-store",
        signal: AbortSignal.timeout(2500),
      },
    );
    return res.ok && (await res.json())?.[0]?.enabled === true;
  } catch {
    return false;
  }
}
