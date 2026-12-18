"use client";

import Link from "next/link";
import { useState } from "react";
import { AlertCircle, CheckCircle2, Eye, EyeOff, Loader2 } from "lucide-react";
import { Logo } from "@/components/Logo";
import { createClient } from "@/lib/supabase/client";

/** Reached from the reset link in the Supabase email; the link already signed the user in. */
export default function ResetPasswordPage() {
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [show, setShow] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < 8) return setError("Lozinka mora imati bar 8 karaktera.");
    if (password !== repeat) return setError("Lozinke se ne poklapaju.");
    setSaving(true);
    const { error } = await createClient().auth.updateUser({ password });
    setSaving(false);
    if (error) {
      return setError(
        /different from the old/i.test(error.message)
          ? "Nova lozinka mora biti drugačija od stare."
          : error.message,
      );
    }
    setDone(true);
  }

  const input = "field h-12 w-full px-4 text-[15px]";

  return (
    <main className="flex min-h-dvh items-center justify-center bg-canvas px-4 py-10">
      <div className="w-full max-w-[420px]">
        <Logo className="mx-auto h-12 w-auto" />
        <div className="panel mt-8 p-6 sm:p-8">
          {done ? (
            <div className="text-center">
              <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
                <CheckCircle2 size={24} />
              </span>
              <h1 className="mt-4 text-xl font-extrabold tracking-[-0.02em] text-ink">Lozinka je promenjena</h1>
              <p className="mt-2 text-sm text-muted">Od sada se prijavljujete novom lozinkom.</p>
              <Link
                href="/"
                className="mt-6 flex h-12 w-full items-center justify-center rounded-xl bg-brand text-[15px] font-bold text-white transition hover:bg-brand-dark"
              >
                Otvori Property Finder
              </Link>
            </div>
          ) : (
            <form onSubmit={onSubmit} className="space-y-4">
              <div>
                <h1 className="text-xl font-extrabold tracking-[-0.02em] text-ink">Nova lozinka</h1>
                <p className="mt-1 text-sm text-muted">Unesite novu lozinku, najmanje 8 karaktera.</p>
              </div>
              <div>
                <label htmlFor="password" className="mb-2 block text-sm font-semibold text-ink">
                  Nova lozinka
                </label>
                <div className="field flex items-center pr-1.5">
                  <input
                    id="password"
                    type={show ? "text" : "password"}
                    required
                    autoFocus
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="h-12 min-w-0 flex-1 bg-transparent px-4 text-[15px] outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShow((v) => !v)}
                    aria-label={show ? "Sakrij lozinku" : "Prikaži lozinku"}
                    className="flex h-9 w-9 items-center justify-center rounded-lg text-muted transition hover:text-ink"
                  >
                    {show ? <EyeOff size={17} /> : <Eye size={17} />}
                  </button>
                </div>
              </div>
              <div>
                <label htmlFor="repeat" className="mb-2 block text-sm font-semibold text-ink">
                  Ponovite lozinku
                </label>
                <input
                  id="repeat"
                  type={show ? "text" : "password"}
                  required
                  autoComplete="new-password"
                  value={repeat}
                  onChange={(e) => setRepeat(e.target.value)}
                  className={input}
                />
              </div>
              {error && (
                <p role="alert" className="flex items-center gap-2 rounded-xl bg-brand-tint px-4 py-3 text-sm font-semibold text-brand-dark">
                  <AlertCircle size={16} className="shrink-0" /> {error}
                </p>
              )}
              <button
                type="submit"
                disabled={saving}
                className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand text-[15px] font-bold text-white transition hover:bg-brand-dark disabled:opacity-70"
              >
                {saving && <Loader2 size={17} className="animate-spin" />}
                Sačuvaj lozinku
              </button>
            </form>
          )}
        </div>
      </div>
    </main>
  );
}
