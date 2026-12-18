"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  AlertCircle,
  ArrowUp,
  Braces,
  CheckCircle2,
  ChevronRight,
  CircleHelp,
  Loader2,
  MessageCircleQuestion,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  User,
  X,
} from "lucide-react";
import { Header } from "@/components/Header";
import { Pagination } from "@/components/Pagination";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { CriteriaChips } from "@/components/CriteriaChips";
import { StatusBadge } from "@/components/StatusBadge";
import { Tutorial, markTutorialDone, tutorialDone } from "@/components/Tutorial";
import type { AssistantReply, ChatMessage, Criteria, RunStatus } from "@/lib/types";

interface HistoryPage {
  items: HistoryItem[];
  total: number;
  page: number;
  pageSize: number;
  role: "agent" | "admin";
  agents: { id: string; email: string }[];
}

interface HistoryItem {
  agent_email: string | null;
  id: string;
  client_name: string;
  prompt: string;
  criteria: Criteria;
  status: RunStatus;
  created_at: string;
  properties: { count: number }[];
}

type TourStep = "welcome" | "name" | "prompt" | "send" | "wait" | "answer" | "search";

function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="rounded-md bg-white px-1.5 py-0.5 font-sans text-[11px] font-semibold text-muted shadow-[0_0_0_1px_rgb(26_29_35/0.08)]">
      {children}
    </kbd>
  );
}

const EXAMPLES = [
  "Dvosoban stan na Vračaru ili Dorćolu do 180.000€, obavezno terasa",
  "Kuća za izdavanje u Novom Sadu",
  "Trosoban stan u Beogradu, 70–90 m², budžet oko 200k",
];

export default function HomePage() {
  const router = useRouter();
  const [clientName, setClientName] = useState("");
  const [nameTouched, setNameTouched] = useState(false);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [reply, setReply] = useState<AssistantReply | null>(null);
  const [thinking, setThinking] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showJson, setShowJson] = useState(false);
  const [historyPage, setHistoryPage] = useState<HistoryPage | null>(null);
  const [page, setPage] = useState(1);
  const [agentFilter, setAgentFilter] = useState("all");
  const [queryText, setQueryText] = useState("");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [period, setPeriod] = useState("all");
  const [toDelete, setToDelete] = useState<HistoryItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  // Bumped after a delete so the list is fetched again.
  const [reloadKey, setReloadKey] = useState(0);
  // Set once a search was started; the page is then cleared when Next hides it.
  const submitted = useRef(false);
  const historyRef = useRef<HTMLElement>(null);
  const history = historyPage?.items ?? null;
  const textRef = useRef<HTMLTextAreaElement>(null);

  // First-visit guided tour
  // undefined = not decided yet: show the tour only if this browser hasn't finished it before
  const [tourState, setTour] = useState<TourStep | null | undefined>(undefined);
  const seenTutorial = useSyncExternalStore(
    () => () => {},
    tutorialDone,
    () => true, // server render: no tour
  );
  const tour = tourState === undefined ? (seenTutorial ? null : "welcome") : tourState;
  const nameRowRef = useRef<HTMLDivElement>(null);
  const promptRef = useRef<HTMLDivElement>(null);
  const sendRef = useRef<HTMLButtonElement>(null);
  const questionsRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLDivElement>(null);

  function finishTour() {
    markTutorialDone();
    setTour(null);
  }

  // Wait until the agent stops typing before asking the server.
  useEffect(() => {
    const t = setTimeout(() => {
      setQuery(queryText.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [queryText]);

  // Runs again whenever this page is shown, so new searches appear after coming back.
  useEffect(() => {
    let live = true;
    const q = new URLSearchParams({ page: String(page), agent: agentFilter, q: query, status: statusFilter, period });
    const empty: HistoryPage = { items: [], total: 0, page: 1, pageSize: 20, role: "agent", agents: [] };
    fetch(`/api/searches?${q}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: HistoryPage | null) => live && setHistoryPage(d ?? empty))
      .catch(() => live && setHistoryPage(empty));
    return () => {
      live = false;
    };
  }, [page, agentFilter, query, statusFilter, period, reloadKey]);

  // Next keeps this page alive in the background after "Pretraži sve portale".
  // Clear it when it's hidden so coming back shows a fresh form, not a spinning button.
  useLayoutEffect(() => {
    return () => {
      if (!submitted.current) return;
      submitted.current = false;
      setStarting(false);
      setClientName("");
      setNameTouched(false);
      setMessages([]);
      setReply(null);
      setInput("");
      setError(null);
      setShowJson(false);
    };
  }, []);

  const filtersActive = query !== "" || statusFilter !== "all" || period !== "all" || agentFilter !== "all";
  function clearFilters() {
    setQueryText("");
    setQuery("");
    setStatusFilter("all");
    setPeriod("all");
    setAgentFilter("all");
    setPage(1);
  }

  async function deleteSearch() {
    if (!toDelete) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      const res = await fetch(`/api/searches/${toDelete.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "Brisanje nije uspelo");
      // Step back a page when the last item on this one was removed.
      if (history?.length === 1 && page > 1) setPage(page - 1);
      setReloadKey((k) => k + 1);
      setToDelete(null);
    } catch (e) {
      setDeleteError(e instanceof Error ? e.message : "Brisanje nije uspelo");
    } finally {
      setDeleting(false);
    }
  }

  function goToPage(n: number) {
    setPage(n);
    historyRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const nameError = nameTouched && !clientName.trim();
  const initials = clientName
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  /** The client name is required: flag the field and move focus to it. */
  function requireClientName() {
    if (clientName.trim()) return true;
    setNameTouched(true);
    nameInputRef.current?.focus();
    return false;
  }

  async function send(text = input) {
    const content = text.trim();
    if (!content || thinking) return;
    if (!requireClientName()) return;
    const touring = tour === "send" || tour === "answer" || tour === "prompt";
    if (touring) setTour("wait");
    const next: ChatMessage[] = [...messages, { role: "user", content }];
    setMessages(next);
    setInput("");
    setThinking(true);
    setError(null);
    try {
      const res = await fetch("/api/assistant", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: next }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      const r = data as AssistantReply;
      setReply(r);
      setMessages([
        ...next,
        { role: "assistant", content: [r.message, ...r.questions].join("\n") },
      ]);
      if (r.status === "ask") setTimeout(() => textRef.current?.focus(), 50);
      // Continue the tour based on what the AI answered.
      if (touring) setTour(r.status === "ready" ? "search" : "answer");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Greška");
      if (touring) setTour("send");
      setMessages(messages);
      setInput(content);
    } finally {
      setThinking(false);
    }
  }

  async function startSearch() {
    if (!reply?.criteria) return;
    if (!requireClientName()) return;
    if (tour) finishTour();
    setStarting(true);
    setError(null);
    try {
      const res = await fetch("/api/searches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientName, conversation: messages, criteria: reply.criteria }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      submitted.current = true;
      router.push(`/searches/${data.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Greška");
      setStarting(false);
    }
  }

  function reset() {
    setMessages([]);
    setReply(null);
    setInput("");
    setError(null);
    setShowJson(false);
  }

  const userTurns = messages.filter((m) => m.role === "user");
  const isReady = reply?.status === "ready";

  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <Header />

      <main className="mx-auto w-full max-w-[760px] flex-1 px-4 pb-24 pt-10 sm:px-6 sm:pt-16">
        {/* Page heading */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <h1 className="text-[30px] font-extrabold leading-[1.1] tracking-[-0.03em] text-ink sm:text-[40px]">
              Šta traži Vaš klijent?
            </h1>
            <p className="mt-3 max-w-[520px] text-[15px] leading-relaxed text-muted sm:text-base">
              Opišite zahtev svojim rečima, a mi pretražujemo 4zida, Nekretnine.rs, Halo Oglase
              i KupujemProdajem u isto vreme.
            </p>
          </div>
          <button
            onClick={() => setTour("welcome")}
            aria-label="Kako funkcioniše?"
            title="Kako funkcioniše?"
            className="mt-1 flex h-10 shrink-0 items-center gap-2 rounded-full bg-white px-3.5 text-sm font-semibold text-muted shadow-[0_0_0_1px_rgb(26_29_35/0.08)] transition hover:text-ink sm:px-4"
          >
            <CircleHelp size={16} />
            <span className="hidden sm:inline">Kako funkcioniše?</span>
          </button>
        </div>

        {/* Composer */}
        <div className="panel mt-8 sm:mt-10">
          {/* Client */}
          <div ref={nameRowRef} className="p-3 pb-0 sm:p-4 sm:pb-0">
            <label htmlFor="client-name" className="sr-only">
              Ime i prezime klijenta
            </label>
            <div className="field flex h-16 items-center gap-3 px-3">
              <span
                aria-hidden
                className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold transition-colors ${
                  initials
                    ? "bg-brand text-white"
                    : nameError
                      ? "bg-brand-tint text-brand"
                      : "bg-white text-[#9aa0aa] shadow-[0_0_0_1px_rgb(26_29_35/0.06)]"
                }`}
              >
                {initials || <User size={18} />}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold text-muted">Klijent</p>
                <input
                  id="client-name"
                  ref={nameInputRef}
                  value={clientName}
                  onChange={(e) => setClientName(e.target.value)}
                  onBlur={() => setNameTouched(true)}
                  placeholder="Ime i prezime"
                  autoComplete="off"
                  aria-invalid={nameError}
                  aria-describedby={nameError ? "client-name-error" : undefined}
                  className="w-full text-base font-semibold text-ink placeholder:font-medium"
                />
              </div>
              {messages.length > 0 && (
                <button
                  onClick={reset}
                  className="flex h-9 shrink-0 items-center gap-1.5 rounded-full bg-white px-3 text-xs font-semibold text-muted shadow-[0_0_0_1px_rgb(26_29_35/0.08)] transition hover:text-ink"
                >
                  <RotateCcw size={13} /> Nova pretraga
                </button>
              )}
            </div>
            {nameError && (
              <p id="client-name-error" className="mt-2 flex items-center gap-1.5 px-1 text-sm font-medium text-brand">
                <AlertCircle size={15} /> Unesite ime i prezime klijenta.
              </p>
            )}
          </div>

          {/* Conversation so far */}
          {userTurns.length > 0 && (
            <ol className="space-y-2 px-3 pt-4 sm:px-4">
              {userTurns.map((m, i) => (
                <li key={i} className="flex justify-end">
                  <p className="max-w-[85%] rounded-2xl rounded-br-md bg-ink px-4 py-2.5 text-[15px] leading-relaxed text-white">
                    {m.content}
                  </p>
                </li>
              ))}
            </ol>
          )}

          {/* Follow-up questions */}
          {reply?.status === "ask" && !thinking && (
            <div ref={questionsRef} className="px-3 pt-3 sm:px-4">
              <div className="max-w-[85%] rounded-2xl rounded-bl-md bg-brand-tint px-4 py-3.5 animate-fade-up">
                <p className="flex items-start gap-2 text-[15px] font-semibold text-ink">
                  <MessageCircleQuestion size={18} className="mt-0.5 shrink-0 text-brand" />
                  {reply.message}
                </p>
                {reply.questions.length > 0 && (
                  <ol className="mt-2 space-y-1 pl-[26px] text-[15px] leading-relaxed text-[#3d424b]">
                    {reply.questions.map((q, i) => (
                      <li key={i} className="list-decimal marker:font-semibold marker:text-brand/60">
                        {q}
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            </div>
          )}

          {/* Prompt */}
          {!isReady && (
            <div className="p-3 sm:p-4">
              <label htmlFor="client-request" className="sr-only">
                Zahtev klijenta
              </label>
              <div ref={promptRef} className="field">
                <textarea
                  id="client-request"
                  ref={textRef}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey) {
                      e.preventDefault();
                      send();
                    }
                  }}
                  rows={4}
                  disabled={thinking}
                  placeholder={
                    reply?.status === "ask"
                      ? "Odgovorite na pitanja…"
                      : "Npr. dvosoban stan na Vračaru do 180.000 €, sa terasom i parkingom"
                  }
                  className="block w-full resize-none px-4 pt-4 text-base leading-relaxed text-ink disabled:text-[#9aa0aa]"
                />
                <div className="flex items-center justify-between gap-3 p-2.5 pl-4">
                  <p className="hidden text-xs text-[#9aa0aa] sm:block">
                    <Kbd>Enter</Kbd> za slanje, <Kbd>Shift</Kbd> <Kbd>Enter</Kbd> za novi red
                  </p>
                  <button
                    ref={sendRef}
                    onClick={() => send()}
                    disabled={!input.trim() || thinking}
                    className="ml-auto flex h-11 items-center gap-2 rounded-xl bg-brand pl-4 pr-3.5 text-sm font-bold text-white shadow-[0_1px_2px_rgb(180_1_1/0.3),inset_0_1px_0_rgb(255_255_255/0.15)] transition hover:bg-brand-dark active:scale-[0.98] disabled:bg-[#e4e6eb] disabled:text-[#9aa0aa] disabled:shadow-none"
                  >
                    {thinking ? (
                      <>
                        Obrađujem <Loader2 size={17} className="animate-spin" />
                      </>
                    ) : (
                      <>
                        Pošalji <ArrowUp size={17} strokeWidth={2.5} />
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Examples */}
          {messages.length === 0 && (
            <div className="flex gap-2 overflow-x-auto border-t border-line px-3 py-3 [scrollbar-width:none] sm:flex-wrap sm:px-4">
              {EXAMPLES.map((ex) => (
                <button
                  key={ex}
                  onClick={() => {
                    setInput(ex);
                    textRef.current?.focus();
                  }}
                  className="shrink-0 rounded-full bg-field px-3.5 py-2 text-left text-[13px] font-medium text-muted transition hover:bg-brand-tint hover:text-brand"
                >
                  {ex}
                </button>
              ))}
            </div>
          )}

          {/* Ready: criteria + start */}
          {isReady && reply.criteria && (
            <div className="p-3 pt-4 sm:p-4">
              <div className="rounded-2xl bg-field p-4 sm:p-5 animate-fade-up">
                <p className="flex items-center gap-2 text-[15px] font-bold text-ink">
                  <CheckCircle2 size={18} className="text-emerald-600" /> Spremno za pretragu
                </p>
                <p className="mt-1.5 text-sm leading-relaxed text-muted">{reply.message}</p>
                <div className="mt-4">
                  <CriteriaChips criteria={reply.criteria} />
                </div>
                <button
                  onClick={() => setShowJson((v) => !v)}
                  className="mt-4 flex items-center gap-1.5 text-xs font-semibold text-muted hover:text-ink"
                >
                  <Braces size={13} /> {showJson ? "Sakrij" : "Prikaži"} JSON zahtev
                </button>
                {showJson && (
                  <pre className="mt-2 max-h-64 overflow-auto rounded-xl bg-ink p-3 font-mono text-xs leading-relaxed text-zinc-200">
                    {JSON.stringify(reply.criteria, null, 2)}
                  </pre>
                )}
              </div>
              <div ref={searchRef} className="mt-3 flex flex-col gap-2 sm:flex-row">
                <button
                  onClick={startSearch}
                  disabled={starting}
                  className="flex h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-brand px-4 text-[15px] font-bold text-white shadow-[0_1px_2px_rgb(180_1_1/0.3),inset_0_1px_0_rgb(255_255_255/0.15)] transition hover:bg-brand-dark active:scale-[0.99] disabled:opacity-60"
                >
                  {starting ? <Loader2 size={17} className="animate-spin" /> : <Search size={17} />}
                  Pretraži sve portale
                </button>
                <button
                  onClick={() => setReply({ ...reply, status: "ask", questions: [], message: "Dopunite ili ispravite zahtev:" })}
                  className="h-12 rounded-xl bg-field px-6 text-[15px] font-bold text-ink transition hover:bg-[#e9ebef]"
                >
                  Izmeni
                </button>
              </div>
            </div>
          )}

          {error && (
            <div className="px-3 pb-3 sm:px-4 sm:pb-4">
              <p role="alert" className="flex items-start gap-2 rounded-xl bg-brand-tint px-4 py-3 text-sm font-semibold text-brand-dark">
                <AlertCircle size={16} className="mt-px shrink-0" /> {error}
              </p>
            </div>
          )}
        </div>

        {/* History */}
        <section ref={historyRef} className="mt-16 scroll-mt-24">
          <div className="mb-4 flex items-baseline justify-between gap-3 px-1">
            <h2 className="text-lg font-bold tracking-[-0.01em] text-ink">
              {historyPage?.role === "admin" ? "Sve pretrage" : "Istorija pretraga"}
            </h2>
            {historyPage && (
              <span className="text-sm font-medium tabular-nums text-muted">
                {filtersActive ? `${historyPage.total} pronađeno` : `${historyPage.total} ukupno`}
              </span>
            )}
          </div>

          {/* Filters: plain text search on the server, no AI cost */}
          <div className="panel mb-4 p-3">
            <div className="field flex h-12 items-center gap-2.5 px-3.5">
              <Search size={18} className="shrink-0 text-[#9aa0aa]" />
              <input
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
                placeholder="Pretražite po klijentu ili zahtevu, npr. Marko, Vračar, dvosoban"
                aria-label="Pretraga istorije"
                className="h-full min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-[#9aa0aa]"
              />
              {query !== queryText.trim() && (
                <Loader2 size={16} className="shrink-0 animate-spin text-muted" />
              )}
              {queryText && (
                <button
                  type="button"
                  onClick={() => setQueryText("")}
                  aria-label="Obriši pretragu"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-muted transition hover:bg-white hover:text-ink"
                >
                  <X size={15} />
                </button>
              )}
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <SlidersHorizontal size={15} className="mr-0.5 text-muted" aria-hidden />
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(1);
                }}
                aria-label="Status"
                className="field h-9 cursor-pointer px-3 text-[13px] font-semibold"
              >
                <option value="all">Svi statusi</option>
                <option value="done">Završeno</option>
                <option value="running">U toku</option>
                <option value="failed">Greška</option>
              </select>
              <select
                value={period}
                onChange={(e) => {
                  setPeriod(e.target.value);
                  setPage(1);
                }}
                aria-label="Period"
                className="field h-9 cursor-pointer px-3 text-[13px] font-semibold"
              >
                <option value="all">Bilo kada</option>
                <option value="today">Danas</option>
                <option value="7d">Poslednjih 7 dana</option>
                <option value="30d">Poslednjih 30 dana</option>
                <option value="90d">Poslednja 3 meseca</option>
              </select>
              {historyPage?.role === "admin" && (
                <select
                  value={agentFilter}
                  onChange={(e) => {
                    setAgentFilter(e.target.value);
                    setPage(1);
                  }}
                  aria-label="Agent"
                  className="field h-9 max-w-[240px] cursor-pointer px-3 text-[13px] font-semibold"
                >
                  <option value="all">Svi agenti</option>
                  {historyPage.agents.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.email}
                    </option>
                  ))}
                </select>
              )}
              {filtersActive && (
                <button
                  type="button"
                  onClick={clearFilters}
                  className="ml-auto rounded-full px-3 py-1.5 text-[13px] font-semibold text-brand transition hover:bg-brand-tint"
                >
                  Poništi filtere
                </button>
              )}
            </div>
          </div>

          {history === null ? (
            <div className="panel divide-y divide-line overflow-hidden">
              {[0, 1, 2].map((i) => (
                <div key={i} className="flex items-center gap-4 px-4 py-4">
                  <div className="h-11 w-11 animate-pulse rounded-full bg-field" />
                  <div className="flex-1 space-y-2">
                    <div className="h-3 w-1/3 animate-pulse rounded bg-field" />
                    <div className="h-3 w-2/3 animate-pulse rounded bg-field" />
                  </div>
                </div>
              ))}
            </div>
          ) : history.length === 0 ? (
            <div className="rounded-[20px] border-2 border-dashed border-line px-4 py-12 text-center">
              {filtersActive ? (
                <>
                  <p className="text-sm font-semibold text-ink">Nijedna pretraga ne odgovara filterima</p>
                  <p className="mt-1 text-sm text-muted">Probajte drugu reč ili poništite filtere.</p>
                  <button
                    type="button"
                    onClick={clearFilters}
                    className="mt-4 rounded-full bg-ink px-4 py-2 text-sm font-semibold text-white transition hover:bg-black"
                  >
                    Poništi filtere
                  </button>
                </>
              ) : (
                <>
                  <p className="text-sm font-semibold text-ink">Još nema pretraga</p>
                  <p className="mt-1 text-sm text-muted">Pokrenite prvu pretragu iznad i ona će se sačuvati ovde.</p>
                </>
              )}
            </div>
          ) : (
            <ul className="panel divide-y divide-line overflow-hidden">
              {history.map((h) => (
                <li key={h.id} className="group/row relative">
                  <Link
                    href={`/searches/${h.id}`}
                    className="group flex items-center gap-4 py-4 pl-4 pr-14 transition-colors hover:bg-[#f8f9fa] sm:pl-5 sm:pr-16"
                  >
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-brand-tint text-[13px] font-bold text-brand">
                      {h.client_name
                        .split(" ")
                        .map((w) => w[0])
                        .slice(0, 2)
                        .join("")
                        .toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-semibold text-ink">{h.client_name}</span>
                        <StatusBadge status={h.status} />
                      </div>
                      {historyPage?.role === "admin" && h.agent_email && (
                        <p className="mt-0.5 truncate text-xs font-semibold text-brand/80">{h.agent_email}</p>
                      )}
                      <p className="mt-0.5 truncate text-sm text-muted">
                        {h.criteria?.summary || h.prompt}
                      </p>
                    </div>
                    <div className="hidden shrink-0 text-right sm:block">
                      <p className="text-sm font-semibold tabular-nums text-ink">
                        {h.properties?.[0]?.count ?? 0} nekretnina
                      </p>
                      <p className="mt-0.5 text-xs tabular-nums text-[#9aa0aa]">
                        {new Date(h.created_at).toLocaleString("sr-Latn-RS", {
                          day: "numeric",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </p>
                    </div>
                    <ChevronRight
                      size={18}
                      className="shrink-0 text-[#c3c7ce] transition group-hover:translate-x-0.5 group-hover:text-ink"
                    />
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteError(null);
                      setToDelete(h);
                    }}
                    aria-label={`Obriši pretragu za ${h.client_name}`}
                    title="Obriši pretragu"
                    className="absolute right-2.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-[#9aa0aa] transition hover:bg-brand-tint hover:text-brand focus-visible:opacity-100 sm:right-3.5 sm:opacity-0 sm:group-hover/row:opacity-100"
                  >
                    <Trash2 size={16} />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {historyPage && (
            <div className="mt-5">
              <Pagination
                page={historyPage.page}
                total={historyPage.total}
                pageSize={historyPage.pageSize}
                onChange={goToPage}
              />
            </div>
          )}
        </section>

        <p className="mt-16 text-center text-xs text-[#9aa0aa]">
          <a
            href="https://darly.agency"
            target="_blank"
            rel="noopener noreferrer"
            className="transition hover:text-muted"
          >
            Powered by darly.agency
          </a>
        </p>
      </main>

      {toDelete && (
        <ConfirmDialog
          title="Obriši pretragu"
          message={
            <>
              Pretraga za <span className="font-semibold text-ink">{toDelete.client_name}</span> i{" "}
              {toDelete.properties?.[0]?.count ?? 0} pronađenih nekretnina biće trajno obrisani. Ovo ne može da se
              poništi.
              {deleteError && <span className="mt-2 block font-semibold text-brand">{deleteError}</span>}
            </>
          }
          confirmLabel="Obriši"
          busy={deleting}
          onCancel={() => setToDelete(null)}
          onConfirm={deleteSearch}
        />
      )}

      {tour === "welcome" && (
        <Tutorial
                    step={0}
          total={4}
          title="Dobrodošli u KW Property Finder 👋"
          body="Pokazaćemo Vam u nekoliko koraka kako da pronađete nekretnine za klijenta sa 4zida, Nekretnine.rs, Halo Oglasa i KupujemProdajem i napravite PDF ponudu."
          action={{ label: "Započni", onClick: () => setTour("name") }}
          onSkip={finishTour}
        />
      )}
      {tour === "name" && (
        <Tutorial
          targetRef={nameRowRef}
          step={1}
          total={4}
          title="Upišite ime klijenta"
          body="Ovde unesite ime i prezime klijenta. Pod ovim imenom pretraga se čuva u istoriji, a ime se pojavljuje i na PDF ponudi."
          action={{ label: "Dalje", disabled: !clientName.trim(), onClick: () => setTour("prompt") }}
          hint="Upišite ime da biste nastavili"
          onSkip={finishTour}
        />
      )}
      {tour === "prompt" && (
        <Tutorial
          targetRef={promptRef}
          step={2}
          total={4}
          title="Opišite šta klijent traži"
          body="Napišite zahtev svojim rečima: grad i deo grada, kupovina ili zakup, tip nekretnine, budžet, broj soba, kvadratura i posebne želje (terasa, parking…)."
          action={{ label: "Dalje", disabled: input.trim().length < 5, onClick: () => setTour("send") }}
          hint="Upišite zahtev klijenta da biste nastavili"
          onSkip={finishTour}
        />
      )}
      {tour === "send" && (
        <Tutorial
          targetRef={sendRef}
          step={3}
          total={4}
          title="Pošaljite zahtev"
          body="Kliknite crveno dugme sa strelicom ili pritisnite Enter. AI će pretvoriti zahtev u kriterijume pretrage, a ako nešto nedostaje, postaviće Vam par pitanja."
          hint="Kliknite dugme za slanje"
          onSkip={finishTour}
        />
      )}
      {tour === "answer" && reply?.status === "ask" && (
        <Tutorial
          targetRef={questionsRef}
          step={3}
          total={4}
          title="Odgovorite na pitanja"
          body="Nedostaje još par informacija. Upišite odgovore u polje iznad pitanja i ponovo kliknite dugme za slanje."
          hint="Odgovorite i pošaljite"
          onSkip={finishTour}
        />
      )}
      {tour === "search" && isReady && (
        <Tutorial
          targetRef={searchRef}
          step={4}
          total={4}
          title="Pokrenite pretragu"
          body="Proverite kriterijume i kliknite „Pretraži sve portale“. Rezultati stižu za 1–2 minuta. Zatim označite najbolje nekretnine i kliknite „Generiši PDF ponudu“."
          action={{ label: "Razumem", onClick: finishTour }}
          onSkip={finishTour}
        />
      )}
    </div>
  );
}
