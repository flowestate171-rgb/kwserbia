"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  ArrowUp,
  Braces,
  ChevronRight,
  CircleHelp,
  Clock,
  Loader2,
  MessageCircleQuestion,
  RotateCcw,
  Search,
  Sparkles,
  User,
} from "lucide-react";
import { Header } from "@/components/Header";
import { CriteriaChips } from "@/components/CriteriaChips";
import { StatusBadge } from "@/components/StatusBadge";
import { Tutorial, markTutorialDone, tutorialDone } from "@/components/Tutorial";
import type { AssistantReply, ChatMessage, Criteria, RunStatus } from "@/lib/types";

interface HistoryItem {
  id: string;
  client_name: string;
  prompt: string;
  criteria: Criteria;
  status: RunStatus;
  created_at: string;
  properties: { count: number }[];
}

type TourStep = "welcome" | "name" | "prompt" | "send" | "wait" | "answer" | "search";

const EXAMPLES = [
  "Dvosoban stan na Vračaru ili Dorćolu do 180.000€, obavezno terasa",
  "Kuća za izdavanje u Novom Sadu",
  "Trosoban stan u Beogradu, 70–90 m², budžet oko 200k",
];

export default function HomePage() {
  const router = useRouter();
  const [clientName, setClientName] = useState("");
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [reply, setReply] = useState<AssistantReply | null>(null);
  const [thinking, setThinking] = useState(false);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showJson, setShowJson] = useState(false);
  const [history, setHistory] = useState<HistoryItem[] | null>(null);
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

  useEffect(() => {
    fetch("/api/searches")
      .then((r) => (r.ok ? r.json() : []))
      .then(setHistory)
      .catch(() => setHistory([]));
  }, []);

  async function send(text = input) {
    const content = text.trim();
    if (!content || thinking) return;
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
    if (!clientName.trim()) {
      setError("Unesite ime klijenta pre pokretanja pretrage.");
      return;
    }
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
    <div className="bg-grid flex min-h-screen flex-col">
      <Header />

      <main className="mx-auto w-full max-w-3xl flex-1 px-4 pb-20 pt-12 sm:pt-20">
        <div className="mb-8 text-center animate-fade-up">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-brand/15 bg-brand/5 px-3 py-1 text-xs font-medium text-brand">
            <Sparkles size={13} /> 4zida · Nekretnine.rs · Halo Oglasi
          </span>
          <h1 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">
            Šta traži Vaš klijent?
          </h1>
          <p className="mt-2 text-zinc-500">
            Opišite zahtev svojim rečima. Ako nešto nedostaje, postaviću par pitanja.
          </p>
          <button
            onClick={() => setTour("welcome")}
            className="mt-3 inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-ink"
          >
            <CircleHelp size={13} /> Kako funkcioniše?
          </button>
        </div>

        {/* Prompt card */}
        <div className="overflow-hidden rounded-2xl border border-black/[0.07] bg-white shadow-[0_1px_2px_rgba(0,0,0,0.04),0_12px_40px_-12px_rgba(0,0,0,0.12)] animate-fade-up">
          <div ref={nameRowRef} className="flex items-center gap-2 border-b border-zinc-100 px-4 py-3">
            <User size={16} className="text-zinc-400" />
            <input
              value={clientName}
              onChange={(e) => setClientName(e.target.value)}
              placeholder="Ime i prezime klijenta"
              className="w-full bg-transparent text-sm font-medium outline-none placeholder:font-normal placeholder:text-zinc-400"
            />
            {messages.length > 0 && (
              <button
                onClick={reset}
                className="flex shrink-0 items-center gap-1 rounded-md px-2 py-1 text-xs text-zinc-500 hover:bg-zinc-100"
              >
                <RotateCcw size={12} /> Nova pretraga
              </button>
            )}
          </div>

          {userTurns.length > 0 && (
            <div className="space-y-2 border-b border-zinc-100 bg-zinc-50/60 px-4 py-3">
              {userTurns.map((m, i) => (
                <p key={i} className="text-sm text-zinc-700">
                  <span className="mr-2 text-xs font-medium uppercase tracking-wide text-zinc-400">
                    {i === 0 ? "Zahtev" : "Odgovor"}
                  </span>
                  {m.content}
                </p>
              ))}
            </div>
          )}

          {!isReady && (
            <div ref={promptRef} className="relative">
              <textarea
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
                    ? "Odgovorite na pitanja ispod…"
                    : "npr. Klijent traži dvosoban stan na Vračaru, do 180.000€, sa terasom i parkingom…"
                }
                className="block w-full resize-none px-4 py-4 pr-16 text-[15px] leading-relaxed outline-none placeholder:text-zinc-400 disabled:bg-white"
              />
              <button
                ref={sendRef}
                onClick={() => send()}
                disabled={!input.trim() || thinking}
                aria-label="Pošalji"
                className="absolute bottom-3 right-3 flex h-9 w-9 items-center justify-center rounded-xl bg-brand text-white shadow-sm transition hover:bg-brand-dark disabled:bg-zinc-200 disabled:text-zinc-400"
              >
                {thinking ? <Loader2 size={17} className="animate-spin" /> : <ArrowUp size={17} />}
              </button>
            </div>
          )}

          {/* Follow-up questions, shown inside the same box */}
          {reply?.status === "ask" && !thinking && (
            <div
              ref={questionsRef}
              className="border-t border-amber-100 bg-amber-50/60 px-4 py-4 animate-fade-up"
            >
              <p className="flex items-center gap-2 text-sm font-medium text-amber-900">
                <MessageCircleQuestion size={16} /> {reply.message}
              </p>
              <ol className="mt-2.5 space-y-1.5 pl-6 text-sm text-amber-950/80">
                {reply.questions.map((q, i) => (
                  <li key={i} className="list-decimal">
                    {q}
                  </li>
                ))}
              </ol>
            </div>
          )}

          {isReady && reply.criteria && (
            <div className="px-4 py-4 animate-fade-up">
              <p className="text-sm text-zinc-600">{reply.message}</p>
              <div className="mt-3">
                <CriteriaChips criteria={reply.criteria} />
              </div>
              <button
                onClick={() => setShowJson((v) => !v)}
                className="mt-3 flex items-center gap-1.5 text-xs text-zinc-500 hover:text-ink"
              >
                <Braces size={13} /> {showJson ? "Sakrij" : "Prikaži"} JSON zahtev
              </button>
              {showJson && (
                <pre className="mt-2 max-h-64 overflow-auto rounded-xl bg-ink p-3 font-mono text-xs leading-relaxed text-emerald-300">
                  {JSON.stringify(reply.criteria, null, 2)}
                </pre>
              )}
              <div ref={searchRef} className="mt-4 flex flex-col gap-2 sm:flex-row">
                <button
                  onClick={startSearch}
                  disabled={starting}
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-brand-dark disabled:opacity-60"
                >
                  {starting ? <Loader2 size={16} className="animate-spin" /> : <Search size={16} />}
                  Pretraži sva 3 portala
                </button>
                <button
                  onClick={() => setReply({ ...reply, status: "ask", questions: [], message: "Dopunite ili ispravite zahtev:" })}
                  className="rounded-xl border border-zinc-200 px-4 py-2.5 text-sm text-zinc-700 hover:bg-zinc-50"
                >
                  Izmeni
                </button>
              </div>
            </div>
          )}

          {error && (
            <p className="border-t border-red-100 bg-red-50 px-4 py-2.5 text-sm text-red-700">{error}</p>
          )}
        </div>

        {messages.length === 0 && (
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {EXAMPLES.map((ex) => (
              <button
                key={ex}
                onClick={() => setInput(ex)}
                className="rounded-full border border-zinc-200 bg-white/70 px-3 py-1.5 text-xs text-zinc-600 transition hover:border-zinc-300 hover:bg-white hover:text-ink"
              >
                {ex}
              </button>
            ))}
          </div>
        )}

        {/* History */}
        <section className="mt-16">
          <h2 className="mb-3 flex items-center gap-2 text-sm font-semibold text-zinc-700">
            <Clock size={15} /> Istorija pretraga
          </h2>
          {history === null ? (
            <div className="space-y-2">
              {[0, 1, 2].map((i) => (
                <div key={i} className="h-[68px] animate-pulse rounded-xl bg-white/70" />
              ))}
            </div>
          ) : history.length === 0 ? (
            <p className="rounded-xl border border-dashed border-zinc-300 px-4 py-8 text-center text-sm text-zinc-500">
              Još nema pretraga. Vaša prva pretraga će se pojaviti ovde.
            </p>
          ) : (
            <ul className="space-y-2">
              {history.map((h) => (
                <li key={h.id}>
                  <Link
                    href={`/searches/${h.id}`}
                    className="group flex items-center gap-4 rounded-xl border border-black/[0.06] bg-white px-4 py-3 transition hover:border-black/10 hover:shadow-sm"
                  >
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-zinc-100 text-sm font-semibold text-zinc-600">
                      {h.client_name
                        .split(" ")
                        .map((w) => w[0])
                        .slice(0, 2)
                        .join("")
                        .toUpperCase()}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-medium">{h.client_name}</span>
                        <StatusBadge status={h.status} />
                      </div>
                      <p className="truncate text-sm text-zinc-500">
                        {h.criteria?.summary || h.prompt}
                      </p>
                    </div>
                    <div className="hidden shrink-0 text-right sm:block">
                      <p className="text-sm font-medium">
                        {h.properties?.[0]?.count ?? 0} nekretnina
                      </p>
                      <p className="text-xs text-zinc-400">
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
                      className="shrink-0 text-zinc-300 transition group-hover:translate-x-0.5 group-hover:text-zinc-500"
                    />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>

      {tour === "welcome" && (
        <Tutorial
                    step={0}
          total={4}
          title="Dobrodošli u KW Property Finder 👋"
          body="Pokazaćemo Vam u nekoliko koraka kako da pronađete nekretnine za klijenta sa 4zida, Nekretnine.rs i Halo Oglasa i napravite PDF ponudu."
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
          body="Proverite kriterijume i kliknite „Pretraži sva 3 portala“. Rezultati stižu za 1–2 minuta. Zatim označite najbolje nekretnine i kliknite „Generiši PDF ponudu“."
          action={{ label: "Razumem", onClick: finishTour }}
          onSkip={finishTour}
        />
      )}
    </div>
  );
}
