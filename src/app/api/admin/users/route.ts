import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getUserClient, type Role } from "@/lib/supabase/server";

const FOREVER = "876000h"; // ~100 years: Supabase's way to block sign-in

async function requireAdmin() {
  const auth = await getUserClient();
  if (!auth) return { error: NextResponse.json({ error: "Niste prijavljeni" }, { status: 401 }) };
  if (auth.role !== "admin")
    return { error: NextResponse.json({ error: "Samo administrator ima pristup" }, { status: 403 }) };
  try {
    return { auth, admin: createAdminClient() };
  } catch (e) {
    return { error: NextResponse.json({ error: (e as Error).message }, { status: 500 }) };
  }
}

/** All users with role, status, search count and last sign-in. */
export async function GET() {
  const ctx = await requireAdmin();
  if ("error" in ctx) return ctx.error;
  const { admin } = ctx;

  const [{ data: profiles, error }, { data: list }, { data: searches }] = await Promise.all([
    admin.from("profiles").select("id, email, role, blocked, created_at").order("created_at"),
    admin.auth.admin.listUsers({ perPage: 1000 }),
    admin.from("searches").select("user_id"),
  ]);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const lastSignIn = new Map(list?.users.map((u) => [u.id, u.last_sign_in_at ?? null]));
  const counts = new Map<string, number>();
  for (const s of searches ?? []) counts.set(s.user_id, (counts.get(s.user_id) ?? 0) + 1);

  return NextResponse.json(
    (profiles ?? []).map((p) => ({
      ...p,
      last_sign_in_at: lastSignIn.get(p.id) ?? null,
      search_count: counts.get(p.id) ?? 0,
    })),
  );
}

/** Create a user with email + starting password. */
export async function POST(req: Request) {
  const ctx = await requireAdmin();
  if ("error" in ctx) return ctx.error;
  const { admin } = ctx;

  const body = (await req.json()) as { email?: string; password?: string; role?: Role };
  const email = body.email?.trim().toLowerCase();
  const role: Role = body.role === "admin" ? "admin" : "agent";
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    return NextResponse.json({ error: "Unesite ispravnu email adresu" }, { status: 400 });
  if (!body.password || body.password.length < 8)
    return NextResponse.json({ error: "Lozinka mora imati bar 8 karaktera" }, { status: 400 });

  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: body.password,
    email_confirm: true,
  });
  if (error) {
    const msg = /already|registered|exists/i.test(error.message)
      ? "Korisnik sa ovom email adresom već postoji"
      : error.message;
    return NextResponse.json({ error: msg }, { status: 400 });
  }
  await admin
    .from("profiles")
    .upsert({ id: data.user.id, email, role, blocked: false }, { onConflict: "id" });
  return NextResponse.json({ id: data.user.id });
}

/** Block / unblock a user, or change their role. */
export async function PATCH(req: Request) {
  const ctx = await requireAdmin();
  if ("error" in ctx) return ctx.error;
  const { admin, auth } = ctx;

  const body = (await req.json()) as { id?: string; blocked?: boolean; role?: Role };
  if (!body.id) return NextResponse.json({ error: "Nedostaje korisnik" }, { status: 400 });
  if (body.id === auth.user.id)
    return NextResponse.json({ error: "Ne možete menjati sopstveni nalog ovde" }, { status: 400 });

  const update: { blocked?: boolean; role?: Role } = {};
  if (typeof body.blocked === "boolean") {
    const { error } = await admin.auth.admin.updateUserById(body.id, {
      ban_duration: body.blocked ? FOREVER : "none",
    });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    update.blocked = body.blocked;
  }
  if (body.role === "admin" || body.role === "agent") update.role = body.role;

  const { error } = await admin.from("profiles").update(update).eq("id", body.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

/** Delete a user. Their searches move to the admin who deletes them, so nothing is lost. */
export async function DELETE(req: Request) {
  const ctx = await requireAdmin();
  if ("error" in ctx) return ctx.error;
  const { admin, auth } = ctx;

  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json({ error: "Nedostaje korisnik" }, { status: 400 });
  if (id === auth.user.id)
    return NextResponse.json({ error: "Ne možete obrisati sopstveni nalog" }, { status: 400 });

  for (const table of ["searches", "scrape_runs", "properties"]) {
    const { error } = await admin.from(table).update({ user_id: auth.user.id }).eq("user_id", id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }
  const { error } = await admin.auth.admin.deleteUser(id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
