import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

/**
 * Client Supabase SERVER-SIDE (service_role).
 * Hanya boleh dipakai di Route Handler / Server Action / Server Component,
 * dan hanya SETELAH lolos checkKegiatanAccess() untuk data kegiatan.
 * JANGAN pernah import file ini dari Client Component.
 */

let cached: SupabaseClient | null = null;

export function getSupabaseAdmin(): SupabaseClient {
  if (cached) return cached;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url) {
    throw new Error("Env NEXT_PUBLIC_SUPABASE_URL belum diisi.");
  }
  if (!serviceRoleKey) {
    throw new Error("Env SUPABASE_SERVICE_ROLE_KEY belum diisi.");
  }

  cached = createClient(url, serviceRoleKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });

  return cached;
}

/** Alias singkat: `const { data } = await supabase().from("users")...` */
export const supabase = getSupabaseAdmin;