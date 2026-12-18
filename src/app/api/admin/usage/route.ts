import { NextResponse } from "next/server";
import { getUserClient } from "@/lib/supabase/server";
import { PORTALS, portalInfo } from "@/lib/types";

const APIFY = "https://api.apify.com/v2";

/** Usage is counted from this moment (USAGE_SINCE), so admins can reset it to 0. */
function usageSince() {
  const d = new Date(process.env.USAGE_SINCE ?? "");
  return Number.isNaN(d.getTime()) ? null : d;
}
const later = (a: Date, b: Date | null) => (b && b > a ? b : a);

async function apify<T>(path: string): Promise<T> {
  const res = await fetch(`${APIFY}${path}`, {
    headers: { Authorization: `Bearer ${process.env.APIFY_TOKEN}` },
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Apify ${res.status}`);
  return ((await res.json()) as { data: T }).data;
}

// Apify actor id → our portal key. Actor ids never change, so look them up once.
let actorIds: Promise<Map<string, string>> | null = null;
function portalByActorId() {
  actorIds ??= Promise.all(
    Object.entries(PORTALS).map(async ([portal, p]) => {
      const act = await apify<{ id: string }>(`/acts/${p.actor}`);
      return [act.id, portal] as const;
    }),
  )
    .then((pairs) => new Map(pairs))
    .catch((e) => {
      actorIds = null;
      throw e;
    });
  return actorIds;
}

interface ApifyCost {
  spentUsd: number;
  limitUsd: number | null;
  cycleStart: string;
  cycleEnd: string;
  byPortal: Record<string, number>;
}

/** This billing cycle's Apify spend, in total and per portal. */
async function apifyCost(since: Date | null): Promise<ApifyCost> {
  const limits = await apify<{
    monthlyUsageCycle: { startAt: string; endAt: string };
    current: { monthlyUsageUsd: number };
    limits: { maxMonthlyUsageUsd?: number };
  }>("/users/me/limits");
  const start = later(new Date(limits.monthlyUsageCycle.startAt), since).toISOString();
  const byActor = await portalByActorId();

  const byPortal: Record<string, number> = {};
  // Newest first; stop once runs are older than this cycle.
  for (let offset = 0; offset < 10_000; offset += 1000) {
    const page = await apify<{ items: { actId: string; startedAt: string; usageTotalUsd?: number }[] }>(
      `/actor-runs?desc=1&limit=1000&offset=${offset}`,
    );
    let older = false;
    for (const run of page.items) {
      if (run.startedAt < start) {
        older = true;
        break;
      }
      const key = byActor.get(run.actId) ?? "other";
      byPortal[key] = (byPortal[key] ?? 0) + (run.usageTotalUsd ?? 0);
    }
    if (older || page.items.length < 1000) break;
  }

  return {
    // Apify's own figure, unless usage was reset during this cycle.
    spentUsd:
      start === limits.monthlyUsageCycle.startAt
        ? limits.current.monthlyUsageUsd
        : Object.values(byPortal).reduce((n, v) => n + v, 0),
    limitUsd: limits.limits.maxMonthlyUsageUsd ?? null,
    cycleStart: limits.monthlyUsageCycle.startAt,
    cycleEnd: limits.monthlyUsageCycle.endAt,
    byPortal,
  };
}

/**
 * Usage overview for admins: listings brought in per portal (this month and in
 * total), searches, a 6-month trend, and what Apify has charged this cycle.
 */
export async function GET() {
  const auth = await getUserClient();
  if (!auth) return NextResponse.json({ error: "Niste prijavljeni" }, { status: 401 });
  if (auth.role !== "admin") return NextResponse.json({ error: "Samo administrator ima pristup" }, { status: 403 });
  const { supabase } = auth;

  const now = new Date();
  const since = usageSince();
  const monthStart = later(new Date(now.getFullYear(), now.getMonth(), 1), since);
  const trendStart = new Date(now.getFullYear(), now.getMonth() - 5, 1);

  // Every scrape run (admins can read all rows), 1000 at a time.
  const runs: { portal: string; item_count: number; status: string; created_at: string }[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from("scrape_runs")
      .select("portal, item_count, status, created_at")
      .gte("created_at", (since ?? new Date(0)).toISOString())
      .order("created_at")
      .range(from, from + 999);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    runs.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }

  const [allSearches, monthSearches, cost] = await Promise.all([
    supabase
      .from("searches")
      .select("id", { count: "exact", head: true })
      .gte("created_at", (since ?? new Date(0)).toISOString()),
    supabase.from("searches").select("id", { count: "exact", head: true }).gte("created_at", monthStart.toISOString()),
    apifyCost(since).then(
      (c) => ({ ok: true as const, ...c }),
      (e: Error) => ({ ok: false as const, error: e.message }),
    ),
  ]);

  const keys = [...Object.keys(PORTALS)];
  for (const r of runs) if (!keys.includes(r.portal)) keys.push(r.portal);

  const portals = keys.map((key) => {
    const mine = runs.filter((r) => r.portal === key);
    const thisMonth = mine.filter((r) => new Date(r.created_at) >= monthStart);
    const sum = (list: typeof runs) => list.reduce((n, r) => n + (r.item_count ?? 0), 0);
    return {
      key,
      label: portalInfo(key).label,
      color: portalInfo(key).color,
      active: key in PORTALS,
      listingsMonth: sum(thisMonth),
      listingsTotal: sum(mine),
      runsMonth: thisMonth.length,
      failedMonth: thisMonth.filter((r) => r.status === "failed").length,
      costUsd: cost.ok ? (cost.byPortal[key] ?? 0) : null,
    };
  });

  const trend = Array.from({ length: 6 }, (_, i) => {
    const from = new Date(trendStart.getFullYear(), trendStart.getMonth() + i, 1);
    const to = new Date(from.getFullYear(), from.getMonth() + 1, 1);
    return {
      month: from.toISOString(),
      listings: runs
        .filter((r) => {
          const d = new Date(r.created_at);
          return d >= from && d < to;
        })
        .reduce((n, r) => n + (r.item_count ?? 0), 0),
    };
  });

  return NextResponse.json({
    monthStart: new Date(now.getFullYear(), now.getMonth(), 1).toISOString(),
    since: since?.toISOString() ?? null,
    listingsMonth: portals.reduce((n, p) => n + p.listingsMonth, 0),
    listingsTotal: portals.reduce((n, p) => n + p.listingsTotal, 0),
    searchesMonth: monthSearches.count ?? 0,
    searchesTotal: allSearches.count ?? 0,
    portals: portals.filter((p) => p.active || p.listingsTotal > 0),
    trend,
    apify: cost.ok
      ? {
          spentUsd: cost.spentUsd,
          limitUsd: cost.limitUsd,
          cycleStart: cost.cycleStart,
          cycleEnd: cost.cycleEnd,
          otherUsd: cost.byPortal.other ?? 0,
        }
      : { error: "Apify trošak trenutno nije dostupan." },
  });
}
