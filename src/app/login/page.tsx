"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { ArrowLeft, ArrowRight, CheckCircle2, Eye, EyeOff, Loader2 } from "lucide-react";
import { resetErrorText } from "@/lib/authErrors";
import { SupabaseEmailNote } from "@/components/SupabaseEmailNote";
import { createClient } from "@/lib/supabase/client";
import { LoginSplash } from "@/components/LoginSplash";

const SPLASH_MS = 2000;

const inputClass = "field h-12 w-full px-4 text-[15px]";

const steps = [
  {
    n: "01",
    title: "Zahtev klijenta",
    text: "Opišite šta klijent traži, a sistem ga pretvara u precizne kriterijume pretrage.",
  },
  {
    n: "02",
    title: "Pretraga portala",
    text: "4zida, Nekretnine.rs, Halo Oglasi i KupujemProdajem pretražuju se istovremeno.",
  },
  {
    n: "03",
    title: "Ponuda u PDF-u",
    text: "Izaberite najbolje nekretnine i izvezite brendiranu ponudu jednim klikom.",
  },
];

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [entering, setEntering] = useState(false);
  const [mode, setMode] = useState<"login" | "forgot">("login");
  const [sent, setSent] = useState(false);
  // Set by /auth/callback when a reset link was old or opened in another browser.
  const linkExpired = useSyncExternalStore(
    () => () => {},
    () => window.location.search.includes("link=expired"),
    () => false,
  );

  function switchMode(next: "login" | "forgot") {
    setMode(next);
    setError(null);
    setSent(false);
  }

  async function onForgot(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const { error } = await createClient().auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
    });
    setLoading(false);
    if (error) return setError(resetErrorText(error.message));
    setSent(true);
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const { error } = await createClient().auth.signInWithPassword({ email, password });
    if (error) {
      setError("Pogrešan email ili lozinka.");
      setLoading(false);
      return;
    }
    // Show the branded loading screen while the app warms up, then open it.
    setEntering(true);
    router.prefetch("/");
    await new Promise((resolve) => setTimeout(resolve, SPLASH_MS));
    router.replace("/");
    router.refresh();
  }

  return (
    <main
      className="grid h-dvh overflow-hidden bg-white lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]"
      style={{ fontFamily: "var(--font-manrope), system-ui, sans-serif" }}
    >
      {entering && <LoginSplash />}

      {/* Form column */}
      <section className="flex min-h-0 flex-col overflow-y-auto px-6 py-6 sm:px-12 lg:py-8 lg:px-16 xl:px-24">
        <Image
          src="/kw-cvetkovic-roskov-logo.png"
          alt="Keller Williams Serbia · Cvetković-Roškov"
          width={1600}
          height={522}
          priority
          className="h-auto w-[170px] shrink-0 sm:w-[200px]"
        />

        <div className="flex min-h-0 flex-1 items-center py-6">
          <div className="w-full max-w-[400px] animate-fade-up">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand">
              Property Finder
            </p>
            {mode === "login" ? (
              <>
            <h1 className="mt-3 text-[32px] font-bold leading-[1.15] tracking-[-0.02em] text-ink">
              Prijava za agente
            </h1>
            <p className="mt-3 text-[15px] leading-relaxed text-zinc-500">
              Unesite podatke svog KW Serbia naloga.
            </p>

            <form onSubmit={onSubmit} className="mt-8 space-y-4">
              <div>
                <label htmlFor="email" className="mb-2 block text-sm font-semibold text-ink">
                  Email adresa
                </label>
                <input
                  id="email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ime.prezime@kwserbia.com"
                  className={inputClass}
                />
              </div>

              <div>
                <div className="mb-2 flex items-baseline justify-between gap-3">
                  <label htmlFor="password" className="block text-sm font-semibold text-ink">
                    Lozinka
                  </label>
                  <button
                    type="button"
                    onClick={() => switchMode("forgot")}
                    className="text-[13px] font-semibold text-brand transition hover:text-brand-dark hover:underline"
                  >
                    Zaboravili ste lozinku?
                  </button>
                </div>
                <div className="relative">
                  <input
                    id="password"
                    type={showPassword ? "text" : "password"}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Unesite lozinku"
                    className={`${inputClass} pr-12`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Sakrij lozinku" : "Prikaži lozinku"}
                    className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-r-xl text-[#9aa0aa] transition hover:text-ink focus-visible:text-ink focus-visible:outline-none"
                  >
                    {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              {linkExpired && !error && (
                <p role="alert" className="rounded-xl bg-brand-tint px-4 py-3 text-sm font-semibold text-brand-dark">
                  Link za novu lozinku je istekao ili je otvoren u drugom pregledaču. Zatražite novi.
                </p>
              )}
              {error && (
                <p
                  role="alert"
                  className="rounded-xl bg-brand-tint px-4 py-3 text-sm font-semibold text-brand-dark"
                >
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={loading}
                className="group mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand shadow-[0_1px_2px_rgb(180_1_1/0.3),inset_0_1px_0_rgb(255_255_255/0.15)] text-[15px] font-semibold text-white transition-colors hover:bg-brand-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-70"
              >
                {loading ? (
                  <>
                    <Loader2 size={18} className="animate-spin" />
                    Prijavljivanje…
                  </>
                ) : (
                  <>
                    Prijavi se
                    <ArrowRight size={18} className="transition-transform group-hover:translate-x-0.5" />
                  </>
                )}
              </button>
            </form>
              </>
            ) : (
              <>
            <button
              type="button"
              onClick={() => switchMode("login")}
              className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-muted transition hover:text-ink"
            >
              <ArrowLeft size={15} /> Nazad na prijavu
            </button>
            <h1 className="mt-3 text-[32px] font-bold leading-[1.15] tracking-[-0.02em] text-ink">
              Zaboravljena lozinka
            </h1>
            <p className="mt-3 text-[15px] leading-relaxed text-zinc-500">
              Unesite email naloga i poslaćemo Vam link za novu lozinku.
            </p>

            {sent ? (
              <div className="mt-8 space-y-4">
                <p role="status" className="flex items-start gap-2.5 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
                  <CheckCircle2 size={17} className="mt-px shrink-0" />
                  Ako nalog sa adresom {email.trim()} postoji, link je poslat.
                </p>
                <SupabaseEmailNote />
              </div>
            ) : (
              <form onSubmit={onForgot} className="mt-8 space-y-4">
                <div>
                  <label htmlFor="reset-email" className="mb-2 block text-sm font-semibold text-ink">
                    Email adresa
                  </label>
                  <input
                    id="reset-email"
                    type="email"
                    required
                    autoFocus
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="ime.prezime@kwserbia.com"
                    className={inputClass}
                  />
                </div>
                <SupabaseEmailNote />
                {error && (
                  <p role="alert" className="rounded-xl bg-brand-tint px-4 py-3 text-sm font-semibold text-brand-dark">
                    {error}
                  </p>
                )}
                <button
                  type="submit"
                  disabled={loading}
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand text-[15px] font-semibold text-white shadow-[0_1px_2px_rgb(180_1_1/0.3),inset_0_1px_0_rgb(255_255_255/0.15)] transition-colors hover:bg-brand-dark disabled:cursor-not-allowed disabled:opacity-70"
                >
                  {loading && <Loader2 size={18} className="animate-spin" />}
                  Pošalji link
                </button>
              </form>
            )}
              </>
            )}

            <p className="mt-6 text-sm text-zinc-500">
              Nemate pristup? Obratite se administratoru kancelarije.
            </p>
          </div>
        </div>

        <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs text-zinc-400">
          <p>© Keller Williams Serbia · Cvetković-Roškov</p>
          <a
            href="https://darly.agency"
            target="_blank"
            rel="noopener noreferrer"
            className="transition hover:text-ink"
          >
            Powered by darly.agency
          </a>
        </div>
      </section>

      {/* Brand column */}
      <section className="relative hidden overflow-hidden bg-[#232325] text-white lg:flex lg:min-h-0 lg:flex-col lg:justify-between">
        <div className="flex min-h-0 flex-1 items-end justify-end overflow-hidden pt-10">
          <RoofMark />
        </div>
        <div className="relative shrink-0 px-12 pb-10 pt-8 xl:px-16 xl:pb-12">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-white/50">
            Interni alat · od 1996
          </p>
          <h2 className="mt-4 max-w-lg text-[34px] xl:text-[38px] font-bold leading-[1.1] tracking-[-0.025em]">
            Sve nekretnine sa srpskih portala, u jednoj ponudi za klijenta.
          </h2>

          <ol className="mt-8 grid grid-cols-3 gap-px overflow-hidden rounded-lg bg-white/10">
            {steps.map((s) => (
              <li key={s.n} className="bg-[#232325] p-5">
                <span className="text-sm font-semibold tabular-nums text-brand">{s.n}</span>
                <p className="mt-3 text-[15px] font-semibold">{s.title}</p>
                <p className="mt-1.5 hidden text-sm leading-relaxed text-white/55 xl:block">{s.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </main>
  );
}

/** Large outline of the roof mark from the logo, used as a quiet architectural motif. */
function RoofMark() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 600 300"
      className="pointer-events-none -mr-16 h-full max-h-[340px] w-auto max-w-none"
      fill="none"
    >
      <g stroke="#b40101" strokeWidth="2">
        <path d="M20 280 L200 80 L380 280" opacity="0.9" />
        <path d="M60 280 L200 124 L340 280" opacity="0.35" />
        <path d="M220 280 L400 80 L580 280" opacity="0.9" />
        <path d="M260 280 L400 124 L540 280" opacity="0.35" />
      </g>
      <g stroke="white" strokeOpacity="0.08">
        <path d="M0 280 H600" />
      </g>
    </svg>
  );
}
