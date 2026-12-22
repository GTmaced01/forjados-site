import type { SupabaseClient } from "@supabase/supabase-js";
import { demoAuth, demoFrom } from "./demo-fixture";
export const supabase = {auth:demoAuth,from:demoFrom} as unknown as SupabaseClient;
