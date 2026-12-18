import { NextResponse } from "next/server";
import { buildInputs, startRun } from "@/lib/apify";
import { getUserClient } from "@/lib/supabase/server";
import type { ChatMessage, Criteria, Portal } from "@/lib/types";
import { PORTALS } from "@/lib/types";

const PAGE_SIZE = 20;
const PERIOD_DAYS: Record<string, number> = { today: 0, "7d": 7, "30d": 30, "90d": 90 };

/**
 * One typed word as an ilike pattern that ignores Serbian diacritics, so
 * "vracar" finds "Vračar" and "petrovic" finds "Petrović". Free: no AI involved.
 */
function wordPattern(word: string) {
  const safe = word.replace(/[%_*,()."'\\:]/g, "").toLowerCase();
  if (!safe) return null;
  return `*${safe.replace(/đ|dj/g, "*").replace(/[cčć]/g, "_").replace(/[sš]/g, "_").replace(/[zž]/g, "_")}*`;
}

/**
 * Search history, 20 per page. Agents get their own searches (enforced by RLS);
 * admins get everyone's and may narrow it down with ?agent=<user id>.
 */
export async function GET(req: Request) {
  const auth = await getUserClient();
  if (!auth) return NextResponse.json({ error: "Niste prijavljeni" }, { status: 401 });
  const { supabase, role } = auth;

  const params = new URL(req.url).searchParams;
  const page = Math.max(1, Number(params.get("page")) || 1);
  const agent = params.get("agent");
  const from = (page - 1) * PAGE_SIZE;

  let query = supabase
    .from("searches")
    .select("id, user_id, client_name, prompt, criteria, status, created_at, properties(count)", {
      count: "exact",
    })
    .order("created_at", { ascending: false })
    .range(from, from + PAGE_SIZE - 1);
  if (role === "admin" && agent && agent !== "all") query = query.eq("user_id", agent);

  // Text filter: every word must appear in the client name, the request or the AI summary.
  const words = (params.get("q") ?? "").trim().split(/\s+/).slice(0, 8);
  for (const w of words) {
    const pat = wordPattern(w);
    if (pat) query = query.or(`client_name.ilike.${pat},prompt.ilike.${pat},criteria->>summary.ilike.${pat}`);
  }
  const status = params.get("status");
  if (status === "running" || status === "done" || status === "failed") query = query.eq("status", status);
  const period = params.get("period") ?? "";
  if (period in PERIOD_DAYS) {
    const since = new Date();
    since.setHours(0, 0, 0, 0);
    since.setDate(since.getDate() - PERIOD_DAYS[period]);
    query = query.gte("created_at", since.toISOString());
  }

  const { data, error, count } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Admins see whose search it is.
  let agents: { id: string; email: string }[] = [];
  if (role === "admin") {
    const { data: profiles } = await supabase.from("profiles").select("id, email").order("email");
    agents = profiles ?? [];
  }
  const emailOf = new Map(agents.map((a) => [a.id, a.email]));

  return NextResponse.json({
    items: (data ?? []).map((s) => ({ ...s, agent_email: emailOf.get(s.user_id) ?? null })),
    total: count ?? 0,
    page,
    pageSize: PAGE_SIZE,
    role,
    agents,
  });
}

export async function POST(req: Request) {
  const auth = await getUserClient();
  if (!auth) return NextResponse.json({ error: "Niste prijavljeni" }, { status: 401 });
  const { supabase } = auth;

  const body = (await req.json()) as {
    clientName: string;
    conversation: ChatMessage[];
    criteria: Criteria;
  };
  const clientName = body.clientName?.trim();
  if (!clientName) return NextResponse.json({ error: "Unesite ime klijenta" }, { status: 400 });
  if (!body.criteria) return NextResponse.json({ error: "Nedostaju kriterijumi" }, { status: 400 });

  const prompt = body.conversation.find((m) => m.role === "user")?.content ?? "";
  const { data: search, error } = await supabase
    .from("searches")
    .insert({
      client_name: clientName,
      prompt,
      conversation: body.conversation,
      criteria: body.criteria,
      status: "running",
    })
    .select("id")
    .single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Start all scrapers in parallel; one failing does not block the others.
  const jobs = (
    await Promise.all(
      (Object.keys(PORTALS) as Portal[]).map(async (portal) =>
        (await buildInputs(portal, body.criteria)).map((input) => ({ portal, input })),
      ),
    )
  ).flat();
  const runs = await Promise.all(
    jobs.map(async ({ portal, input }) => {
      try {
        const { runId, datasetId } = await startRun(portal, input);
        return { portal, input, apify_run_id: runId, dataset_id: datasetId, status: "running" };
      } catch (e) {
        return {
          portal,
          input,
          status: "failed",
          error: e instanceof Error ? e.message : "Pokretanje nije uspelo",
          finished_at: new Date().toISOString(),
        };
      }
    }),
  );

  await supabase.from("scrape_runs").insert(runs.map((r) => ({ ...r, search_id: search.id })));
  if (runs.every((r) => r.status === "failed")) {
    await supabase.from("searches").update({ status: "failed" }).eq("id", search.id);
  }

  return NextResponse.json({ id: search.id });
}
