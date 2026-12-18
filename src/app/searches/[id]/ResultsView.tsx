"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Braces,
  ExternalLink,
  FileDown,
  FileLock2,
  ImageOff,
  Loader2,
  Search,
  Wand2,
  X,
} from "lucide-react";
import { Header } from "@/components/Header";
import { CriteriaChips } from "@/components/CriteriaChips";
import { Pagination } from "@/components/Pagination";
import { StatusBadge } from "@/components/StatusBadge";
import {
  applyFilter,
  fold,
  isEmptyFilter,
  parseFilter,
  type ResultFilter,
} from "@/lib/filterQuery";
import type { Portal, PropertyRow, ScrapeRunRow, SearchRow } from "@/lib/types";
import { PORTALS, portalInfo } from "@/lib/types";

interface Data {
  search: SearchRow;
  runs: ScrapeRunRow[];
  properties: PropertyRow[];
}

type SortField = "price" | "ppm" | "area" | "rooms";
type SortKey = "match" | `${SortField}-${"asc" | "desc"}`;
type PdfVariant = "agent" | "client";

const PAGE_SIZE = 20;

const SORT_GROUPS: { label: string; options: { key: SortKey; label: string }[] }[] = [
  { label: "Preporučeno", options: [{ key: "match", label: "Najbolje poklapanje" }] },
  {
    label: "Cena",
    options: [
      { key: "price-asc", label: "Cena: najniža prvo" },
      { key: "price-desc", label: "Cena: najviša prvo" },
    ],
  },
  {
    label: "Cena po m²",
    options: [
      { key: "ppm-asc", label: "€/m²: najniža prvo" },
      { key: "ppm-desc", label: "€/m²: najviša prvo" },
    ],
  },
  {
    label: "Površina",
    options: [
      { key: "area-desc", label: "Površina: najveća prvo" },
      { key: "area-asc", label: "Površina: najmanja prvo" },
    ],
  },
  {
    label: "Sobe",
    options: [
      { key: "rooms-desc", label: "Sobe: najviše prvo" },
      { key: "rooms-asc", label: "Sobe: najmanje prvo" },
    ],
  },
];

/** Direction a column starts with when its header is clicked. */
const FIRST_DIR: Record<SortField, "asc" | "desc"> = { price: "asc", ppm: "asc", area: "desc", rooms: "desc" };

const num = (n: number | null | undefined, suffix = "") =>
  n == null ? "—" : new Intl.NumberFormat("sr-Latn-RS").format(Math.round(n)) + suffix;

const ppm = (p: PropertyRow) => (p.price && p.area_m2 ? p.price / p.area_m2 : null);

/** Human-readable chips for what the filter understood. */
function filterChips(f: ResultFilter) {
  const r = (min: number | null, max: number | null, fmt: (n: number) => string) =>
    min != null && max != null ? `${fmt(min)} – ${fmt(max)}` : min != null ? `od ${fmt(min)}` : max != null ? `do ${fmt(max)}` : null;
  return [
    r(f.minPrice, f.maxPrice, (n) => num(n, " €")),
    r(f.minArea, f.maxArea, (n) => `${n} m²`),
    r(f.minRooms, f.maxRooms, (n) => `${n}`)?.concat(" sobe"),
    ...f.portals.map((p) => portalInfo(p).label),
    ...f.words.map((w) => `„${w}“`),
  ].filter((x): x is string => Boolean(x));
}

export function ResultsView() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [portalFilter, setPortalFilter] = useState<Portal | "all">("all");
  const [sort, setSort] = useState<SortKey>("match");
  const [query, setQuery] = useState("");
  const [aiFilter, setAiFilter] = useState<{ text: string; filter: ResultFilter } | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [showJson, setShowJson] = useState(false);
  const [pdfLoading, setPdfLoading] = useState<PdfVariant | null>(null);
  const [hidePhotos, setHidePhotos] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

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
      ].map(fold),
    [data],
  );
  const isMatch = useCallback(
    (p: PropertyRow) =>
      neighborhoods.length > 0 &&
      neighborhoods.some((n) => fold(`${p.location ?? ""} ${p.title ?? ""}`).includes(n)),
    [neighborhoods],
  );

  // The local parser is free; the AI result is used only for the exact text it was asked about.
  const filter = useMemo<ResultFilter>(() => {
    const f = aiFilter && aiFilter.text === query ? aiFilter.filter : parseFilter(query);
    return portalFilter === "all" ? f : { ...f, portals: [portalFilter] };
  }, [query, aiFilter, portalFilter]);

  const rows = useMemo(() => {
    if (!data) return [];
    const by = (v: (p: PropertyRow) => number | null, asc: boolean) => (a: PropertyRow, b: PropertyRow) => {
      const va = v(a);
      const vb = v(b);
      if (va == null) return 1;
      if (vb == null) return -1;
      return asc ? va - vb : vb - va;
    };
    const value: Record<SortField, (p: PropertyRow) => number | null> = {
      price: (p) => p.price,
      ppm,
      area: (p) => p.area_m2,
      rooms: (p) => p.rooms,
    };
    const [field, dir] = sort === "match" ? (["price", "asc"] as const) : (sort.split("-") as [SortField, "asc" | "desc"]);
    const cmp = by(value[field], dir === "asc");
    // Ties fall back to the cheaper listing first.
    const tie = by(value.price, true);
    return applyFilter(data.properties, filter).sort((a, b) => {
      if (sort === "match") {
        const m = Number(isMatch(b)) - Number(isMatch(a));
        if (m) return m;
      }
      return cmp(a, b) || tie(a, b);
    });
  }, [data, filter, sort, isMatch]);

  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageRows = rows.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  function sortBy(field: SortField) {
    setSort((cur) => {
      if (cur.startsWith(field + "-")) return cur.endsWith("asc") ? `${field}-desc` : `${field}-asc`;
      return `${field}-${FIRST_DIR[field]}`;
    });
    setPage(1);
  }

  function goToPage(n: number) {
    setPage(n);
    listRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function toggle(pid: string) {
    setSelected((s) => (s.includes(pid) ? s.filter((x) => x !== pid) : [...s, pid]));
  }
  const allPageSelected = pageRows.length > 0 && pageRows.every((r) => selected.includes(r.id));
  function togglePage() {
    setSelected((s) =>
      allPageSelected
        ? s.filter((x) => !pageRows.some((r) => r.id === x))
        : [...new Set([...s, ...pageRows.map((r) => r.id)])],
    );
  }

  async function askAi() {
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await fetch("/api/filter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: query }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      setAiFilter({ text: query, filter: json });
      setPage(1);
    } catch (e) {
      setAiError(e instanceof Error ? e.message : "AI tumačenje nije uspelo");
    } finally {
      setAiLoading(false);
    }
  }

  async function downloadPdf(variant: PdfVariant) {
    setPdfLoading(variant);
    try {
      const res = await fetch(`/api/searches/${id}/pdf`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ propertyIds: selected, variant, hidePhotos: variant === "client" && hidePhotos }),
      });
      if (!res.ok) throw new Error((await res.json()).error);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Ponuda-${data?.search.client_name ?? "klijent"}${variant === "client" ? "" : "-sa-linkovima"}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      alert(e instanceof Error ? e.message : "Greška pri generisanju PDF-a");
    } finally {
      setPdfLoading(null);
    }
  }

  if (error) {
    return (
      <div className="flex min-h-screen flex-col bg-canvas">
        <Header />
        <div className="mx-auto mt-20 px-4 text-center">
          <p className="text-lg font-semibold text-ink">{error}</p>
          <Link href="/" className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:underline">
            <ArrowLeft size={15} /> Nazad na pretrage
          </Link>
        </div>
      </div>
    );
  }

  const chips = filterChips(filter);
  const filtering = !isEmptyFilter(filter);
  const unparsedOnly =
    query.trim() !== "" && rows.length === 0 && (!aiFilter || aiFilter.text !== query);

  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <Header />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-64 pt-8 sm:pb-48 sm:px-6">
        <Link
          href="/"
          className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white px-3.5 text-sm font-semibold text-muted shadow-[0_0_0_1px_rgb(26_29_35/0.08)] transition hover:text-ink"
        >
          <ArrowLeft size={15} /> Nova pretraga
        </Link>

        {!data ? (
          <div className="mt-12 flex items-center gap-2 text-muted">
            <Loader2 className="animate-spin" size={18} /> Učitavanje…
          </div>
        ) : (
          <>
            {/* Title */}
            <div className="mt-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-3">
                  <h1 className="text-[28px] font-extrabold leading-tight tracking-[-0.03em] text-ink sm:text-[34px]">
                    {data.search.client_name}
                  </h1>
                  <StatusBadge status={data.search.status} />
                </div>
                <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-muted">„{data.search.prompt}“</p>
                <div className="mt-4">
                  <CriteriaChips criteria={data.search.criteria} />
                </div>
              </div>
              <button
                onClick={() => setShowJson((v) => !v)}
                className="flex h-9 shrink-0 items-center gap-1.5 self-start rounded-full bg-white px-3.5 text-xs font-bold text-muted shadow-[0_0_0_1px_rgb(26_29_35/0.08)] hover:text-ink"
              >
                <Braces size={13} /> JSON
              </button>
            </div>
            {showJson && (
              <pre className="mt-4 max-h-80 overflow-auto rounded-2xl bg-ink p-4 font-mono text-xs leading-relaxed text-zinc-200">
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

            {/* Portals */}
            <div className="mt-8 flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]">
              {(Object.keys(PORTALS) as Portal[]).map((portal) => {
                const portalRuns = data.runs.filter((r) => r.portal === portal);
                const status = !portalRuns.length
                  ? "none"
                  : portalRuns.some((r) => r.status === "running")
                    ? "running"
                    : portalRuns.every((r) => r.status === "failed")
                      ? "failed"
                      : "done";
                const count = data.properties.filter((p) => p.portal === portal).length;
                const err = portalRuns.find((r) => r.error)?.error ?? null;
                const active = portalFilter === portal;
                return (
                  <button
                    key={portal}
                    onClick={() => {
                      setPortalFilter(active ? "all" : portal);
                      setPage(1);
                    }}
                    title={status === "failed" ? err ?? "Neuspešno" : undefined}
                    aria-pressed={active}
                    className={`flex h-11 shrink-0 items-center gap-2.5 rounded-full pl-3 pr-4 text-sm font-semibold transition ${
                      active
                        ? "bg-ink text-white"
                        : "bg-white text-ink shadow-[0_0_0_1px_rgb(26_29_35/0.08)] hover:shadow-[0_0_0_1px_rgb(26_29_35/0.2)]"
                    }`}
                  >
                    {status === "running" ? (
                      <Loader2 size={16} className={`animate-spin ${active ? "text-white/70" : "text-muted"}`} />
                    ) : status === "failed" ? (
                      <AlertCircle size={16} className="text-brand" />
                    ) : status === "none" ? (
                      <span className="h-2.5 w-2.5 rounded-full bg-line" />
                    ) : (
                      <span className="h-2.5 w-2.5 rounded-full" style={{ background: portalInfo(portal).color }} />
                    )}
                    {portalInfo(portal).label}
                    <span className={`tabular-nums ${active ? "text-white/60" : "text-muted"}`}>
                      {status === "running" ? "…" : status === "failed" ? "greška" : status === "none" ? "—" : count}
                    </span>
                  </button>
                );
              })}
            </div>
            {data.search.status === "running" && (
              <p className="mt-3 text-sm text-muted">
                Portali se pretražuju uživo, obično 1–4 minuta. Rezultati se pojavljuju čim koji portal završi.
              </p>
            )}

            {/* Filter */}
            <div ref={listRef} className="panel mt-6 scroll-mt-24 p-3 sm:p-4">
              <div className="flex flex-col gap-3 md:flex-row">
                <div className="field flex h-12 flex-1 items-center gap-2.5 px-3.5">
                  <Search size={18} className="shrink-0 text-[#9aa0aa]" />
                  <label htmlFor="result-filter" className="sr-only">
                    Filtriraj rezultate
                  </label>
                  <input
                    id="result-filter"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setPage(1);
                      setAiError(null);
                    }}
                    placeholder="Suzite rezultate, npr. dvosoban do 150k, 60–80 m², terasa, Halo Oglasi"
                    className="h-full w-full min-w-0 text-[15px] text-ink"
                  />
                  {query && (
                    <button
                      onClick={() => {
                        setQuery("");
                        setAiFilter(null);
                        setPage(1);
                      }}
                      aria-label="Obriši filter"
                      className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-muted hover:bg-field hover:text-ink"
                    >
                      <X size={15} />
                    </button>
                  )}
                </div>
                <label className="sr-only" htmlFor="result-sort">
                  Sortiranje
                </label>
                <select
                  id="result-sort"
                  value={sort}
                  onChange={(e) => {
                    setSort(e.target.value as SortKey);
                    setPage(1);
                  }}
                  className="field h-12 cursor-pointer px-3.5 text-sm font-semibold md:w-56"
                >
                  {SORT_GROUPS.map((g) => (
                    <optgroup key={g.label} label={g.label}>
                      {g.options.map((o) => (
                        <option key={o.key} value={o.key}>
                          {o.label}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-2 px-1">
                <p className="mr-1 text-sm text-muted">
                  <span className="font-bold tabular-nums text-ink">{rows.length}</span>
                  {filtering ? ` od ${data.properties.length}` : ""} nekretnina
                </p>
                {chips.map((c) => (
                  <span key={c} className="rounded-full bg-brand-tint px-2.5 py-1 text-xs font-bold text-brand">
                    {c}
                  </span>
                ))}
                {aiFilter && aiFilter.text === query && (
                  <span className="text-xs font-semibold text-muted">· protumačeno pomoću AI</span>
                )}
              </div>
            </div>

            {/* List */}
            <div className="panel mt-4 overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[860px] text-sm">
                  <thead className="border-b border-line text-left text-xs font-semibold text-muted">
                    <tr>
                      <th className="w-12 py-3.5 pl-5 pr-2">
                        <input
                          type="checkbox"
                          checked={allPageSelected}
                          onChange={togglePage}
                          className="h-4 w-4 cursor-pointer accent-brand"
                          aria-label="Izaberi sve na ovoj strani"
                        />
                      </th>
                      <th className="px-2 py-3.5">Nekretnina</th>
                      <th className="px-3 py-3.5">Portal</th>
                      {(
                        [
                          ["price", "Cena"],
                          ["area", "m²"],
                          ["rooms", "Sobe"],
                          ["ppm", "€/m²"],
                        ] as [SortField, string][]
                      ).map(([field, label]) => {
                        const active = sort.startsWith(field + "-");
                        const asc = sort.endsWith("asc");
                        return (
                          <th
                            key={field}
                            className="px-1.5 py-2 text-right"
                            aria-sort={active ? (asc ? "ascending" : "descending") : "none"}
                          >
                            <button
                              type="button"
                              onClick={() => sortBy(field)}
                              title={`Sortiraj po: ${label}`}
                              className={`inline-flex h-8 items-center gap-1 rounded-lg px-1.5 transition hover:bg-field hover:text-ink ${
                                active ? "text-ink" : ""
                              }`}
                            >
                              {label}
                              {active ? (
                                asc ? <ArrowUp size={13} /> : <ArrowDown size={13} />
                              ) : (
                                <ArrowDown size={13} className="opacity-0" />
                              )}
                            </button>
                          </th>
                        );
                      })}
                      <th className="w-14 py-3.5 pr-5" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {pageRows.map((p) => {
                      const checked = selected.includes(p.id);
                      return (
                        <tr
                          key={p.id}
                          onClick={() => toggle(p.id)}
                          className={`cursor-pointer transition-colors ${checked ? "bg-brand-tint/60" : "hover:bg-[#f8f9fa]"}`}
                        >
                          <td className="py-3 pl-5 pr-2">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggle(p.id)}
                              onClick={(e) => e.stopPropagation()}
                              className="h-4 w-4 cursor-pointer accent-brand"
                              aria-label={`Izaberi ${p.title ?? "nekretninu"}`}
                            />
                          </td>
                          <td className="px-2 py-3">
                            <div className="flex items-center gap-3.5">
                              {p.image_url ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={p.image_url}
                                  alt=""
                                  loading="lazy"
                                  referrerPolicy="no-referrer"
                                  className="h-16 w-24 shrink-0 rounded-xl bg-field object-cover"
                                />
                              ) : (
                                <div className="flex h-16 w-24 shrink-0 items-center justify-center rounded-xl bg-field text-[#9aa0aa]">
                                  <ImageOff size={17} />
                                </div>
                              )}
                              <div className="min-w-0 max-w-sm">
                                <p className="line-clamp-1 font-semibold text-ink">{p.title}</p>
                                <p className="mt-0.5 line-clamp-1 text-xs text-muted">{p.location}</p>
                                {isMatch(p) && (
                                  <span className="mt-1 inline-block rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-bold text-emerald-700">
                                    Traženi deo grada
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="px-3 py-3">
                            <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-semibold text-muted">
                              <span className="h-2 w-2 rounded-full" style={{ background: portalInfo(p.portal).color }} />
                              {portalInfo(p.portal).label}
                            </span>
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 text-right text-[15px] font-bold tabular-nums text-ink">
                            {num(p.price, " €")}
                          </td>
                          <td className="px-3 py-3 text-right tabular-nums">{num(p.area_m2)}</td>
                          <td className="px-3 py-3 text-right tabular-nums">{p.rooms ?? "—"}</td>
                          <td className="whitespace-nowrap px-3 py-3 text-right tabular-nums text-muted">{num(ppm(p))}</td>
                          <td className="py-3 pr-5 text-right">
                            {p.url && (
                              <a
                                href={p.url}
                                target="_blank"
                                rel="noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-muted transition hover:bg-field hover:text-ink"
                                aria-label="Otvori oglas na portalu"
                                title="Otvori oglas na portalu"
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
                        <td colSpan={8} className="px-4 py-16 text-center">
                          {data.search.status === "running" && data.properties.length === 0 ? (
                            <span className="inline-flex items-center gap-2 text-muted">
                              <Loader2 size={16} className="animate-spin" /> Čekamo prve rezultate…
                            </span>
                          ) : data.properties.length === 0 ? (
                            <p className="text-muted">Nema rezultata za ove kriterijume.</p>
                          ) : (
                            <div className="mx-auto max-w-md">
                              <p className="font-semibold text-ink">Nijedna nekretnina ne odgovara filteru.</p>
                              <p className="mt-1 text-sm text-muted">
                                Izbacite neki uslov
                                {unparsedOnly ? " ili pustite AI da protumači vaš tekst." : "."}
                              </p>
                              {unparsedOnly && (
                                <button
                                  onClick={askAi}
                                  disabled={aiLoading}
                                  className="mt-4 inline-flex h-10 items-center gap-2 rounded-xl bg-ink px-4 text-sm font-bold text-white transition hover:bg-black disabled:opacity-70"
                                >
                                  {aiLoading ? <Loader2 size={16} className="animate-spin" /> : <Wand2 size={16} />}
                                  Protumači pomoću AI
                                </button>
                              )}
                              {aiError && <p className="mt-3 text-sm font-semibold text-brand">{aiError}</p>}
                            </div>
                          )}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="mt-5">
              <Pagination page={currentPage} total={rows.length} pageSize={PAGE_SIZE} onChange={goToPage} />
            </div>
          </>
        )}
      </main>

      {/* Sticky action bar */}
      {data && data.properties.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white/95 backdrop-blur-md">
          <div className="mx-auto max-w-6xl px-4 pt-3 sm:px-6">
            <p
              role="note"
              className="flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-xs leading-relaxed text-amber-900 shadow-[inset_0_0_0_1px_rgb(217_119_6/0.25)]"
            >
              <AlertTriangle size={15} className="mt-px shrink-0 text-amber-600" />
              <span>
                Upotreba tuđih fotografija bez dozvole autora može potpasti pod slovo Zakona o autorskom i srodnim
                pravima. Slanje radite na sopstvenu odgovornost.
              </span>
            </p>
          </div>
          <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div className="flex items-center gap-3 text-sm text-muted">
              <span>
                <span className="font-bold tabular-nums text-ink">{selected.length}</span> izabrano za ponudu
              </span>
              {selected.length > 0 && (
                <button onClick={() => setSelected([])} className="font-semibold text-muted underline-offset-2 hover:text-ink hover:underline">
                  Poništi izbor
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
              <label
                className="col-span-2 flex h-11 cursor-pointer select-none items-center justify-between gap-3 rounded-xl px-3 text-sm font-semibold text-ink transition hover:bg-field sm:col-span-1 sm:justify-start"
                title="Važi samo za PDF za klijenta: umesto fotografije ide opis oglasa"
              >
                <span>Bez fotografija</span>
                <span className="relative inline-flex">
                  <input
                    type="checkbox"
                    role="switch"
                    checked={hidePhotos}
                    onChange={(e) => setHidePhotos(e.target.checked)}
                    className="peer sr-only"
                    aria-describedby="hide-photos-hint"
                  />
                  <span className="h-6 w-10 rounded-full bg-[#d5d8de] transition peer-checked:bg-ink peer-focus-visible:ring-2 peer-focus-visible:ring-brand peer-focus-visible:ring-offset-2" />
                  <span className="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition peer-checked:translate-x-4" />
                </span>
                <span id="hide-photos-hint" className="sr-only">
                  Važi samo za PDF za klijenta. Umesto fotografije prikazuje se opis oglasa.
                </span>
              </label>
              <button
                onClick={() => downloadPdf("agent")}
                disabled={selected.length === 0 || pdfLoading !== null}
                title="PDF sa linkovima ka originalnim oglasima"
                className="flex h-11 items-center justify-center gap-2 rounded-xl bg-field px-4 text-sm font-bold text-ink transition hover:bg-[#e9ebef] disabled:opacity-50"
              >
                {pdfLoading === "agent" ? <Loader2 size={16} className="animate-spin" /> : <FileDown size={16} />}
                PDF sa linkovima
              </button>
              <button
                onClick={() => downloadPdf("client")}
                disabled={selected.length === 0 || pdfLoading !== null}
                title={
                  hidePhotos
                    ? "PDF bez linkova, naziva portala i fotografija, sa opisom oglasa"
                    : "PDF bez linkova i bez naziva portala"
                }
                className="flex h-11 items-center justify-center gap-2 rounded-xl bg-brand px-4 text-sm font-bold text-white shadow-[0_1px_2px_rgb(180_1_1/0.3),inset_0_1px_0_rgb(255_255_255/0.15)] transition hover:bg-brand-dark disabled:bg-[#e4e6eb] disabled:text-[#9aa0aa] disabled:shadow-none"
              >
                {pdfLoading === "client" ? <Loader2 size={16} className="animate-spin" /> : <FileLock2 size={16} />}
                PDF za klijenta
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
