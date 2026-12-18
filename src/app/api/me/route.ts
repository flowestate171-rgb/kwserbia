import { NextResponse } from "next/server";
import { getUserClient } from "@/lib/supabase/server";

export async function GET() {
  const auth = await getUserClient();
  if (!auth) return NextResponse.json({ error: "Niste prijavljeni" }, { status: 401 });
  return NextResponse.json({ id: auth.user.id, email: auth.user.email, role: auth.role });
}
