"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowUpDown,
  Braces,
  CheckCircle2,
  ExternalLink,
  FileDown,
  ImageOff,
  Loader2,
} from "lucide-react";
import { Header } from "@/components/Header";
import { CriteriaChips } from "@/components/CriteriaChips";
import { StatusBadge } from "@/components/StatusBadge";
import type { Portal, PropertyRow, ScrapeRunRow, SearchRow } from "@/lib/types";
import { PORTALS } from "@/lib/types";

interface Data {
  search: SearchRow;
  runs: ScrapeRunRow[];
  properties: PropertyRow[];
}

type SortKey = "price" | "area_m2" | "ppm";

const num = (n: number | null | undefined, suffix = "") =>
  n == null ? "—" : new Intl.NumberFormat("sr-Latn-RS").format(Math.round(n)) + suffix;

const norm = (s: string) =>
  s.toLowerCase().replace(/đ/g, "dj").normalize("NFD").replace(/[̀-ͯ]/g, "");

export function ResultsView() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [portalFilter, setPortalFilter] = useState<Portal | "all">("all");
  const [sort, setSort] = useState<{ key: SortKey; asc: boolean }>({ key: "price", asc: true });
  const [showJson, setShowJson] = useState(false);
  const [pdfLoading, setPdfLoading] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch(`/api/searches/${id}`, { cache: "no-store" });
    const json = await res.json();
    if (!res.ok) {
      setError(json.error);
      return null;
    }
    setData(json);
    return json as Data;
  }, [id]);

  // Poll while the scrapers are still running.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let cancelled = false;
    const tick = async () => {
      const d = await load().catch(() => null);
      if (!cancelled && (!d || d.search.status === "running")) timer = setTimeout(tick, 5000);
    };
    tick();
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [load]);

  const neighborhoods = useMemo(
    () =>
      [
        ...(data?.search.criteria.neighborhoods ?? []),
        ...(data?.search.criteria.municipalities ?? []).map((m) => m.name),
      ].map(norm),
    [data],
  );
  const isMatch = useCallback(
    (p: PropertyRow) =>
      neighborhoods.length > 0 &&
      neighborhoods.some((n) => norm(`${p.location ?? ""} ${p.title ?? ""}`).includes(n)),
    [neighborhoods],
  );

  const rows = useMemo(() => {
    if (!data) return [];
    const val = (p: PropertyRow) =>
      sort.key === "ppm"
        ? p.price && p.area_m2
          ? p.price / p.area_m2
          : null
        : p[sort.key];
    return data.properties
      .filter((p) => portalFilter === "all" || p.portal === portalFilter)
      .sort((a, b) => {
        const m = Number(isMatch(b)) - Number(isMatch(a));
        if (m) return m;
        const va = val(a);
        const vb = val(b);
        if (va == null) return 1;
        if (vb == null) return -1;
        return sort.asc ? va - vb : vb - va;
      });
  }, [data, portalFilter, sort, isMatch]);

  function toggle(pid: string) {
    setSelected((s) => (s.includes(pid) ? s.filter((x) => x !== pid) : [...s, pid]));
  }
  const allVisibleSelected = rows.length > 0 && rows.every((r) => selected.includes(r.id));
  function toggleAll() {
    setSelected((s) =>
      allVisibleSelected
        ? s.filter((x) => !rows.some((r) => r.id === x))
        : [...new Set([...s, ...rows.map((r) => r.id)])],
    );
  }

  async function downloadPdf() {
    setPdfLoading(true);
    try {
      const res = await fetch(`/api/searches/${id}/pdf`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ propertyIds: selected }),
      });
      if (!res.ok) throw new Error((await res.json()).error);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Ponuda-${data?.search.client_name ?? "klijent"}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      alert(e instanceof Error ? e.message : "Greška pri generisanju PDF-a");
    } finally {
      setPdfLoading(false);
    }
  }

  function sortBy(key: SortKey) {
    setSort((s) => ({ key, asc: s.key === key ? !s.asc : true }));
  }

  if (error) {
    return (
      <div className="flex min-h-screen flex-col">
        <Header />
        <div className="mx-auto mt-20 text-center">
          <p className="text-zinc-600">{error}</p>
          <Link href="/" className="mt-4 inline-block text-sm text-brand hover:underline">
            ← Nazad
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen flex-col">
      <Header />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-32 pt-8">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm text-zinc-500 hover:text-ink"
        >
          <ArrowLeft size={15} /> Nova pretraga
        </Link>

        {!data ? (
          <div className="mt-10 flex items-center gap-2 text-zinc-500">
            <Loader2 className="animate-spin" size={18} /> Učitavanje…
          </div>
        ) : (
          <>
            {/* Title */}
            <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <p className="text-xs font-medium uppercase tracking-wider text-zinc-400">Klijent</p>
                <h1 className="mt-0.5 flex items-center gap-3 text-2xl font-semibold tracking-tight">
                  {data.search.client_name}
                  <StatusBadge status={data.search.status} />
                </h1>
                <p className="mt-1 max-w-2xl text-sm text-zinc-500">“{data.search.prompt}”</p>
                <div className="mt-3">
                  <CriteriaChips criteria={data.search.criteria} />
                </div>
              </div>
              <button
                onClick={() => setShowJson((v) => !v)}
                className="flex shrink-0 items-center gap-1.5 self-start rounded-lg border border-zinc-200 bg-white px-3 py-1.5 text-xs text-zinc-600 hover:bg-zinc-50"
              >
                <Braces size={13} /> JSON
              </button>
            </div>
            {showJson && (
              <pre className="mt-4 max-h-80 overflow-auto rounded-xl bg-ink p-4 font-mono text-xs leading-relaxed text-emerald-300">
                {JSON.stringify(
                  {
                    criteria: data.search.criteria,
                    apifyRuns: data.runs.map((r) => ({
                      portal: r.portal,
                      input: (r as unknown as { input: unknown }).input,
                    })),
                  },
                  null,
                  2,
                )}
              </pre>
            )}

            {/* Portal status */}
            <div className="mt-6 grid gap-3 sm:grid-cols-3">
              {(Object.keys(PORTALS) as Portal[]).map((portal) => {
                const portalRuns = data.runs.filter((r) => r.portal === portal);
                const run = portalRuns.length
                  ? {
                      status: portalRuns.some((r) => r.status === "running")
                        ? "running"
                        : portalRuns.every((r) => r.status === "failed")
                          ? "failed"
                          : "done",
                      item_count: portalRuns.reduce((n, r) => n + r.item_count, 0),
                      error: portalRuns.find((r) => r.error)?.error ?? null,
                    }
                  : null;
                const active = portalFilter === portal;
                return (
                  <button
                    key={portal}
                    onClick={() => setPortalFilter(active ? "all" : portal)}
                    className={`flex items-center gap-3 rounded-xl border bg-white px-4 py-3 text-left transition ${
                      active ? "border-ink ring-1 ring-ink" : "border-black/[0.07] hover:border-black/15"
                    }`}
                  >
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ background: PORTALS[portal].color }}
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">{PORTALS[portal].label}</p>
                      <p className="truncate text-xs text-zinc-500">
                        {!run || run.status === "running"
                          ? "Pretraga u toku…"
                          : run.status === "failed"
                            ? run.error?.slice(0, 80) || "Neuspešno"
                            : `${run.item_count} rezultata`}
                      </p>
                    </div>
                    {!run || run.status === "running" ? (
                      <Loader2 size={18} className="shrink-0 animate-spin text-blue-500" />
                    ) : run.status === "failed" ? (
                      <AlertCircle size={18} className="shrink-0 text-red-500" />
                    ) : (
                      <CheckCircle2 size={18} className="shrink-0 text-emerald-500" />
                    )}
                  </button>
                );
              })}
            </div>
            {data.search.status === "running" && (
              <p className="mt-3 text-xs text-zinc-500">
                Portali se pretražuju uživo, obično traje 1–4 minuta. Rezultati se pojavljuju čim
                koji portal završi.
              </p>
            )}

            {/* Table */}
            <div className="mt-6 overflow-hidden rounded-2xl border border-black/[0.07] bg-white">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[820px] text-sm">
                  <thead className="border-b border-zinc-100 bg-zinc-50/70 text-left text-xs font-medium text-zinc-500">
                    <tr>
                      <th className="w-10 px-4 py-3">
                        <input
                          type="checkbox"
                          checked={allVisibleSelected}
                          onChange={toggleAll}
                          className="h-4 w-4 accent-brand"
                          aria-label="Izaberi sve"
                        />
                      </th>
                      <th className="px-2 py-3">Nekretnina</th>
                      <th className="px-3 py-3">Portal</th>
                      <SortTh label="Cena" k="price" sort={sort} onSort={sortBy} />
                      <SortTh label="m²" k="area_m2" sort={sort} onSort={sortBy} />
                      <th className="px-3 py-3 text-right">Sobe</th>
                      <SortTh label="€/m²" k="ppm" sort={sort} onSort={sortBy} />
                      <th className="px-4 py-3" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {rows.map((p) => {
                      const checked = selected.includes(p.id);
                      return (
                        <tr
                          key={p.id}
                          onClick={() => toggle(p.id)}
                          className={`cursor-pointer transition ${checked ? "bg-brand/[0.04]" : "hover:bg-zinc-50"}`}
                        >
                          <td className="px-4 py-3">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggle(p.id)}
                              onClick={(e) => e.stopPropagation()}
                              className="h-4 w-4 accent-brand"
                              aria-label="Izaberi"
                            />
                          </td>
                          <td className="px-2 py-3">
                            <div className="flex items-center gap-3">
                              {p.image_url ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={p.image_url}
                                  alt=""
                                  loading="lazy"
                                  referrerPolicy="no-referrer"
                                  className="h-14 w-20 shrink-0 rounded-lg bg-zinc-100 object-cover"
                                />
                              ) : (
                                <div className="flex h-14 w-20 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-zinc-400">
                                  <ImageOff size={16} />
                                </div>
                              )}
                              <div className="min-w-0 max-w-sm">
                                <p className="line-clamp-1 font-medium">{p.title}</p>
                                <p className="line-clamp-1 text-xs text-zinc-500">{p.location}</p>
                                {isMatch(p) && (
                                  <span className="mt-0.5 inline-block rounded bg-emerald-50 px-1.5 text-[10px] font-medium text-emerald-700">
                                    Traženi deo grada
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs text-zinc-600">
                              <span
                                className="h-2 w-2 rounded-full"
                                style={{ background: PORTALS[p.portal].color }}
                              />
                              {PORTALS[p.portal].label}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 text-right font-semibold">
                            {num(p.price, " €")}
                          </td>
                          <td className="px-3 py-3 text-right">{num(p.area_m2)}</td>
                          <td className="px-3 py-3 text-right">{p.rooms ?? "—"}</td>
                          <td className="whitespace-nowrap px-3 py-3 text-right text-zinc-500">
                            {p.price && p.area_m2 ? num(p.price / p.area_m2) : "—"}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {p.url && (
                              <a
                                href={p.url}
                                target="_blank"
                                rel="noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="inline-flex rounded-md p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-ink"
                                aria-label="Otvori oglas"
                              >
                                <ExternalLink size={15} />
                              </a>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                    {rows.length === 0 && (
                      <tr>
                        <td colSpan={8} className="px-4 py-14 text-center text-sm text-zinc-500">
                          {data.search.status === "running" ? (
                            <span className="inline-flex items-center gap-2">
                              <Loader2 size={16} className="animate-spin" /> Čekamo prve
                              rezultate…
                            </span>
                          ) : (
                            "Nema rezultata za ove kriterijume."
                          )}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </main>

      {/* Sticky action bar */}
      {data && data.properties.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-black/5 bg-white/90 backdrop-blur">
          <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
            <p className="text-sm text-zinc-600">
              <span className="font-semibold text-ink">{selected.length}</span> izabrano od{" "}
              {data.properties.length}
            </p>
            <button
              onClick={downloadPdf}
              disabled={selected.length === 0 || pdfLoading}
              className="flex items-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-brand-dark disabled:bg-zinc-200 disabled:text-zinc-400"
            >
              {pdfLoading ? <Loader2 size={16} className="animate-spin" /> : <FileDown size={16} />}
              Generiši PDF ponudu
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function SortTh({
  label,
  k,
  sort,
  onSort,
}: {
  label: string;
  k: SortKey;
  sort: { key: SortKey; asc: boolean };
  onSort: (k: SortKey) => void;
}) {
  return (
    <th className="px-3 py-3 text-right">
      <button
        onClick={() => onSort(k)}
        className={`inline-flex items-center gap-1 hover:text-ink ${sort.key === k ? "text-ink" : ""}`}
      >
        {label} <ArrowUpDown size={11} />
      </button>
    </th>
  );
}
