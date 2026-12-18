"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AlertCircle, X } from "lucide-react";

interface Usage {
  monthStart: string;
  since: string | null;
  listingsMonth: number;
  listingsTotal: number;
  searchesMonth: number;
  searchesTotal: number;
  portals: {
    key: string;
    label: string;
    color: string;
    active: boolean;
    listingsMonth: number;
    listingsTotal: number;
    runsMonth: number;
    failedMonth: number;
    costUsd: number | null;
  }[];
  trend: { month: string; listings: number }[];
  apify:
    | { spentUsd: number; limitUsd: number | null; cycleStart: string; cycleEnd: string; otherUsd: number }
    | { error: string };
}

const num = (n: number) => n.toLocaleString("sr-Latn-RS");
const usd = (n: number) => `$${n.toFixed(2)}`;
const day = (iso: string) => new Date(iso).toLocaleDateString("sr-Latn-RS", { day: "numeric", month: "short" });
const monthName = (iso: string, style: "long" | "short" = "long") =>
  new Date(iso).toLocaleDateString("sr-Latn-RS", { month: style, ...(style === "long" ? { year: "numeric" } : {}) });

/** Admin overview: how many listings Apify brought in, from which portal, and what it cost. */
export function UsageModal({ onClose }: { onClose: () => void }) {
  const [data, setData] = useState<Usage | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    fetch("/api/admin/usage")
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error ?? "Greška");
        if (live) setData(d);
      })
      .catch((e: Error) => live && setError(e.message));
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      live = false;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
      <div className="absolute inset-0 bg-ink/40 animate-fade-in" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="usage-title"
        className="relative flex max-h-[92dvh] w-full max-w-[680px] flex-col overflow-hidden rounded-t-[24px] bg-canvas shadow-[0_24px_64px_-16px_rgb(26_29_35/0.35)] animate-fade-up sm:rounded-[24px]"
      >
        <div className="flex items-start justify-between gap-4 border-b border-line bg-white px-6 py-5">
          <div>
            <h2 id="usage-title" className="text-xl font-extrabold tracking-[-0.02em] text-ink">
              Potrošnja
            </h2>
            <p className="mt-0.5 text-sm text-muted">
              {data ? `Oglasi i Apify trošak, ${monthName(data.monthStart)}` : "Oglasi i Apify trošak"}
            </p>
          </div>
          <button
            onClick={onClose}
            aria-label="Zatvori"
            className="flex h-9 w-9 items-center justify-center rounded-full bg-field text-muted transition hover:bg-[#e6e8ec] hover:text-ink"
          >
            <X size={17} />
          </button>
        </div>

        <div className="overflow-y-auto px-4 py-5 sm:px-6">
          {error ? (
            <p role="alert" className="flex items-center gap-2 rounded-xl bg-brand-tint px-4 py-3 text-sm font-semibold text-brand-dark">
              <AlertCircle size={16} className="shrink-0" /> {error}
            </p>
          ) : !data ? (
            <Skeleton />
          ) : (
            <Content data={data} />
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

function Content({ data }: { data: Usage }) {
  const maxMonth = Math.max(1, ...data.portals.map((p) => p.listingsMonth));
  const maxTrend = Math.max(1, ...data.trend.map((t) => t.listings));
  const apify = "error" in data.apify ? null : data.apify;
  const pct = apify?.limitUsd ? Math.min(100, (apify.spentUsd / apify.limitUsd) * 100) : null;

  return (
    <div className="space-y-4">
      {/* Headline numbers */}
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Oglasa ovog meseca" value={num(data.listingsMonth)} sub={`${num(data.listingsTotal)} ukupno`} />
        <Stat label="Pretraga ovog meseca" value={num(data.searchesMonth)} sub={`${num(data.searchesTotal)} ukupno`} />
        <div className="panel p-4">
          <p className="text-[13px] font-semibold text-muted">Apify trošak</p>
          {apify ? (
            <>
              <p className="mt-1 text-[28px] font-extrabold leading-none tracking-[-0.02em] tabular-nums text-ink">
                {usd(apify.spentUsd)}
              </p>
              {pct != null && (
                <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-field">
                  <div
                    className={`h-full rounded-full ${pct > 80 ? "bg-brand" : "bg-ink"}`}
                    style={{ width: `${Math.max(pct, 2)}%` }}
                  />
                </div>
              )}
              <p className="mt-2 text-xs text-muted">
                {apify.limitUsd != null && <>od {usd(apify.limitUsd)} limita · </>}
                {day(apify.cycleStart)} – {day(apify.cycleEnd)}
              </p>
            </>
          ) : (
            <p className="mt-2 text-sm text-muted">{"error" in data.apify && data.apify.error}</p>
          )}
        </div>
      </div>

      {/* Per portal */}
      <section className="panel p-4 sm:p-5">
        <div className="flex items-baseline justify-between gap-3">
          <h3 className="font-bold text-ink">Po portalu</h3>
          <p className="flex gap-0 text-xs font-semibold text-muted">
            <span>oglasa ovog meseca</span>
            <span className="w-16 text-right">trošak</span>
          </p>
        </div>
        <ul className="mt-4 space-y-4">
          {data.portals.map((p) => (
            <li key={p.key}>
              <div className="flex items-center gap-3">
                <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: p.color }} />
                <span className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">
                  {p.label}
                  {!p.active && <span className="ml-2 text-xs font-medium text-muted">više se ne koristi</span>}
                </span>
                <span className="text-sm font-bold tabular-nums text-ink">{num(p.listingsMonth)}</span>
                <span className="w-16 text-right text-sm tabular-nums text-muted">
                  {p.costUsd != null ? usd(p.costUsd) : "–"}
                </span>
              </div>
              <div className="ml-[22px] mt-2 h-2 overflow-hidden rounded-full bg-field">
                <div
                  className="h-full rounded-full transition-[width] duration-500"
                  style={{ width: `${(p.listingsMonth / maxMonth) * 100}%`, background: p.color }}
                />
              </div>
              <p className="ml-[22px] mt-1.5 text-xs text-muted">
                {num(p.listingsTotal)} ukupno · {p.runsMonth} {p.runsMonth === 1 ? "pokretanje" : "pokretanja"} ovog meseca
                {p.failedMonth > 0 && <span className="font-semibold text-brand"> · {p.failedMonth} neuspešno</span>}
              </p>
            </li>
          ))}
        </ul>
        {apify && apify.otherUsd > 0.005 && (
          <p className="mt-4 border-t border-line pt-3 text-xs text-muted">
            Ostali Apify troškovi (testovi i alati van aplikacije): {usd(apify.otherUsd)}
          </p>
        )}
      </section>

      {/* Six-month trend */}
      <section className="panel p-4 sm:p-5">
        <h3 className="font-bold text-ink">Oglasi po mesecima</h3>
        <div className="mt-4 flex h-32 items-end gap-2 sm:gap-3">
          {data.trend.map((t, i) => {
            const current = i === data.trend.length - 1;
            return (
              <div key={t.month} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
                <span className={`text-xs tabular-nums ${current ? "font-bold text-ink" : "text-muted"}`}>
                  {t.listings > 0 ? num(t.listings) : ""}
                </span>
                <div
                  className={`w-full max-w-[56px] rounded-t-md ${current ? "bg-brand" : "bg-[#d5d8de]"}`}
                  style={{ height: `${Math.max((t.listings / maxTrend) * 100, t.listings > 0 ? 4 : 1.5)}%` }}
                />
                <span className={`text-xs capitalize ${current ? "font-bold text-ink" : "text-muted"}`}>
                  {monthName(t.month, "short")}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      <p className="px-1 text-xs leading-relaxed text-muted">
        {data.since && (
          <>
            Brojanje je resetovano{" "}
            {new Date(data.since).toLocaleString("sr-Latn-RS", { day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" })}
            ; ranije pretrage su i dalje u istoriji.{" "}
          </>
        )}
        Oglasi su nekretnine koje su ušle u pretrage agenata. Apify naplaćuje i oglase koje filter odbaci (npr. preko
        budžeta), pa trošak nije samo za prikazane oglase.
      </p>
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="panel p-4">
      <p className="text-[13px] font-semibold text-muted">{label}</p>
      <p className="mt-1 text-[28px] font-extrabold leading-none tracking-[-0.02em] tabular-nums text-ink">{value}</p>
      <p className="mt-2 text-xs text-muted">{sub}</p>
    </div>
  );
}

function Skeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Učitavanje">
      <div className="grid gap-3 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="panel h-[104px] animate-pulse" />
        ))}
      </div>
      <div className="panel h-64 animate-pulse" />
    </div>
  );
}
