import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

export async function createClient() {
  const cookieStore = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options),
            );
          } catch {
            // Called from a Server Component; the proxy refreshes sessions.
          }
        },
      },
    },
  );
}

export type Role = "agent" | "admin";

/**
 * Returns the signed-in user, their role and a client scoped to them, or null.
 * Blocked accounts are treated as signed out.
 */
export async function getUserClient() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("role, blocked")
    .eq("id", user.id)
    .maybeSingle();
  // Before the roles migration has run there is no profiles table: everyone is an agent.
  if (profile?.blocked) return null;
  const role: Role = !error && profile?.role === "admin" ? "admin" : "agent";
  return { supabase, user, role };
}
