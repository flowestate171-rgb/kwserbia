import { NextResponse } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getItems, getRunStatus, keepPerRun, matchesCriteria, normalize } from "@/lib/apify";
import { getUserClient } from "@/lib/supabase/server";
import type { Criteria, ScrapeRunRow } from "@/lib/types";

const TERMINAL = ["SUCCEEDED", "FAILED", "ABORTED", "TIMED-OUT"];

/** Checks Apify for every unfinished run and saves results of the finished ones. */
async function syncRuns(
  supabase: SupabaseClient,
  searchId: string,
  ownerId: string,
  criteria: Criteria,
) {
  const { data: runs } = await supabase
    .from("scrape_runs")
    .select("*")
    .eq("search_id", searchId)
    .returns<ScrapeRunRow[]>();
  if (!runs) return;

  await Promise.all(
    runs
      .filter((r) => r.status === "running" && r.apify_run_id && r.dataset_id)
      .map(async (run) => {
        const status = await getRunStatus(run.apify_run_id!).catch(() => null);
        if (!status || !TERMINAL.includes(status.status)) return;

        // Claim the run so concurrent polls don't insert the same results twice.
        const { data: claimed } = await supabase
          .from("scrape_runs")
          .update({ status: "done", finished_at: new Date().toISOString() })
          .eq("id", run.id)
          .eq("status", "running")
          .select("id");
        if (!claimed?.length) return;

        try {
          const items = await getItems(run.dataset_id!);
          const keep = keepPerRun(runs.filter((r) => r.portal === run.portal).length);
          const rows = items
            .map((it) => normalize(run.portal, it))
            .filter((p) => p.url && matchesCriteria(p, criteria))
            .filter((p, i, all) => all.findIndex((q) => q.url === p.url) === i)
            .slice(0, keep)
            .map((p) => ({ ...p, search_id: searchId, user_id: ownerId }));
          if (rows.length) {
            const { error } = await supabase
              .from("properties")
              .upsert(rows, { onConflict: "search_id,url", ignoreDuplicates: true });
            if (error) throw new Error(error.message);
          }
          const failed = status.status !== "SUCCEEDED" && rows.length === 0;
          await supabase
            .from("scrape_runs")
            .update({
              item_count: rows.length,
              status: failed ? "failed" : "done",
              error: failed ? status.statusMessage || status.status : null,
            })
            .eq("id", run.id);
        } catch (e) {
          await supabase
            .from("scrape_runs")
            .update({ status: "failed", error: e instanceof Error ? e.message : "Greška" })
            .eq("id", run.id);
        }
      }),
  );
}

export async function GET(_req: Request, ctx: RouteContext<"/api/searches/[id]">) {
  const auth = await getUserClient();
  if (!auth) return NextResponse.json({ error: "Niste prijavljeni" }, { status: 401 });
  const { supabase } = auth;
  const { id } = await ctx.params;

  const { data: search, error } = await supabase
    .from("searches")
    .select("*")
    .eq("id", id)
    .single();
  if (error || !search) return NextResponse.json({ error: "Pretraga nije pronađena" }, { status: 404 });

  if (search.status === "running") {
    await syncRuns(supabase, id, search.user_id, search.criteria);
    const { data: runs } = await supabase.from("scrape_runs").select("status").eq("search_id", id);
    if (runs && runs.every((r) => r.status !== "running")) {
      const status = runs.every((r) => r.status === "failed") ? "failed" : "done";
      await supabase.from("searches").update({ status }).eq("id", id);
      search.status = status;
    }
  }

  const [{ data: runs }, { data: properties }] = await Promise.all([
    supabase.from("scrape_runs").select("*").eq("search_id", id).order("portal"),
    supabase
      .from("properties")
      .select("id, search_id, portal, url, title, price, currency, area_m2, rooms, location, image_url, images, description")
      .eq("search_id", id)
      .order("price", { ascending: true, nullsFirst: false }),
  ]);

  return NextResponse.json({ search, runs: runs ?? [], properties: properties ?? [] });
}

export async function DELETE(_req: Request, ctx: RouteContext<"/api/searches/[id]">) {
  const auth = await getUserClient();
  if (!auth) return NextResponse.json({ error: "Niste prijavljeni" }, { status: 401 });
  const { id } = await ctx.params;
  // Listings and scrape runs go with it (on delete cascade).
  const { data, error } = await auth.supabase.from("searches").delete().eq("id", id).select("id");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data?.length) return NextResponse.json({ error: "Pretraga nije pronađena" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
