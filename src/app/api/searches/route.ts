import { NextResponse } from "next/server";
import { buildInputs, startRun } from "@/lib/apify";
import { getUserClient } from "@/lib/supabase/server";
import type { ChatMessage, Criteria, Portal } from "@/lib/types";
import { PORTALS } from "@/lib/types";

export async function GET() {
  const auth = await getUserClient();
  if (!auth) return NextResponse.json({ error: "Niste prijavljeni" }, { status: 401 });

  const { data, error } = await auth.supabase
    .from("searches")
    .select("id, client_name, prompt, criteria, status, created_at, properties(count)")
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data);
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
