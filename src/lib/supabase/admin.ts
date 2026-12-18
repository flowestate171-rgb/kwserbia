import { createClient } from "@supabase/supabase-js";

/**
 * Server-only client with the service role key, used for managing user accounts.
 * Never import this from client components.
 */
export function createAdminClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) {
    throw new Error(
      "Nedostaje SUPABASE_SERVICE_ROLE_KEY u .env.local (Supabase → Project Settings → API Keys).",
    );
  }
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}
