import { createClient } from '@supabase/supabase-js'
import { ADMIN_STORAGE_KEY, adminAuthStorage } from './admin-auth-storage'

export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  {auth:{storageKey:ADMIN_STORAGE_KEY,storage:adminAuthStorage,persistSession:true,autoRefreshToken:true}}
)