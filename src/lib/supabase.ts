import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { getEnvConfig } from "./env";

let cachedClient: SupabaseClient | null = null;
let cachedSignature = "";

export function getSupabaseAdmin(): SupabaseClient | null {
  const env = getEnvConfig();
  if (!env.supabaseConfigured) {
    return null;
  }

  const signature = `${env.supabaseUrl}:${env.supabaseKey.slice(0, 12)}`;
  if (cachedClient && cachedSignature === signature) {
    return cachedClient;
  }

  cachedClient = createClient(env.supabaseUrl, env.supabaseKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
  cachedSignature = signature;
  return cachedClient;
}

/**
 * Serializes a numeric embedding into pgvector's bracketed text literal format
 * so PostgREST RPC calls and upserts always parse cleanly into vector(768).
 */
export function toPgVector(values: number[]): string {
  return `[${values.join(",")}]`;
}
