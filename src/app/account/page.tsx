"use client";

import { useState } from "react";
import { AlertCircle, CheckCircle2, Loader2 } from "lucide-react";
import { BackLink } from "@/components/BackLink";
import { Header } from "@/components/Header";
import { SupabaseEmailNote } from "@/components/SupabaseEmailNote";
import { useMe } from "@/components/useMe";
import { createClient } from "@/lib/supabase/client";
import { resetErrorText } from "@/lib/authErrors";

export default function AccountPage() {
  const me = useMe();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  // For agents who forgot their current password: Supabase emails a reset link.
  async function sendResetLink() {
    if (!me?.email) return;
    setSending(true);
    setSendError(null);
    const { error } = await createClient().auth.resetPasswordForEmail(me.email, {
      redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
    });
    setSending(false);
    if (error) return setSendError(resetErrorText(error.message));
    setSent(true);
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);
    if (next.length < 8) return setError("Nova lozinka mora imati bar 8 karaktera.");
    if (next !== repeat) return setError("Nove lozinke se ne poklapaju.");
    if (next === current) return setError("Nova lozinka mora biti drugačija od trenutne.");
    if (!me?.email) return;

    setSaving(true);
    const supabase = createClient();
    // Confirm the current password before changing it.
    const check = await supabase.auth.signInWithPassword({ email: me.email, password: current });
    if (check.error) {
      setSaving(false);
      return setError("Trenutna lozinka nije tačna.");
    }
    const { error } = await supabase.auth.updateUser({ password: next });
    setSaving(false);
    if (error) return setError(error.message);
    setSaved(true);
    setCurrent("");
    setNext("");
    setRepeat("");
  }

  const label = "mb-2 block text-sm font-semibold text-ink";
  const input = "field h-12 w-full px-4 text-[15px]";

  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <Header />
      <main className="mx-auto w-full max-w-[560px] flex-1 px-4 pb-24 pt-8 sm:px-6">
        <BackLink />
        <h1 className="mt-6 text-[30px] font-extrabold leading-tight tracking-[-0.03em] text-ink">Nalog</h1>

        <section className="panel mt-8 flex items-center gap-4 p-5">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-ink text-sm font-bold text-white">
            {me?.email.slice(0, 2).toUpperCase()}
          </span>
          <div className="min-w-0">
            <p className="truncate font-bold text-ink">{me?.email ?? "…"}</p>
            <p className="mt-0.5 text-sm text-muted">{me?.role === "admin" ? "Administrator" : "Agent"}</p>
          </div>
        </section>

        <form onSubmit={onSubmit} className="panel mt-4 space-y-5 p-5 sm:p-6">
          <div>
            <h2 className="text-lg font-bold text-ink">Promena lozinke</h2>
            <p className="mt-1 text-sm text-muted">Nova lozinka mora imati bar 8 karaktera.</p>
          </div>
          <div>
            <label htmlFor="current" className={label}>
              Trenutna lozinka
            </label>
            <input id="current" type="password" required autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} className={input} />
          </div>
          <div>
            <label htmlFor="next" className={label}>
              Nova lozinka
            </label>
            <input id="next" type="password" required autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} className={input} />
          </div>
          <div>
            <label htmlFor="repeat" className={label}>
              Ponovite novu lozinku
            </label>
            <input id="repeat" type="password" required autoComplete="new-password" value={repeat} onChange={(e) => setRepeat(e.target.value)} className={input} />
          </div>

          {error && (
            <p role="alert" className="flex items-center gap-2 rounded-xl bg-brand-tint px-4 py-3 text-sm font-semibold text-brand-dark">
              <AlertCircle size={16} /> {error}
            </p>
          )}
          {saved && (
            <p role="status" className="flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
              <CheckCircle2 size={16} /> Lozinka je promenjena.
            </p>
          )}

          <button
            type="submit"
            disabled={saving}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand text-[15px] font-bold text-white shadow-[0_1px_2px_rgb(180_1_1/0.3),inset_0_1px_0_rgb(255_255_255/0.15)] transition hover:bg-brand-dark disabled:opacity-70"
          >
            {saving && <Loader2 size={17} className="animate-spin" />}
            Sačuvaj novu lozinku
          </button>
        </form>

        <section className="panel mt-4 space-y-4 p-5 sm:p-6">
          <div>
            <h2 className="text-lg font-bold text-ink">Ne sećate se trenutne lozinke?</h2>
            <p className="mt-1 text-sm text-muted">
              Pošaljite sebi link za novu lozinku na <span className="font-semibold text-ink">{me?.email ?? "…"}</span>.
            </p>
          </div>
          <SupabaseEmailNote />
          {sendError && (
            <p role="alert" className="flex items-center gap-2 rounded-xl bg-brand-tint px-4 py-3 text-sm font-semibold text-brand-dark">
              <AlertCircle size={16} /> {sendError}
            </p>
          )}
          {sent ? (
            <p role="status" className="flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
              <CheckCircle2 size={16} /> Link je poslat. Proverite email.
            </p>
          ) : (
            <button
              type="button"
              onClick={sendResetLink}
              disabled={sending || !me}
              className="flex h-11 items-center justify-center gap-2 rounded-xl bg-field px-5 text-sm font-bold text-ink transition hover:bg-[#e6e8ec] disabled:opacity-60"
            >
              {sending && <Loader2 size={16} className="animate-spin" />}
              Pošalji link na email
            </button>
          )}
        </section>
      </main>
    </div>
  );
}

