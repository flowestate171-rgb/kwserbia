"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertCircle, Ban, CheckCircle2, Eye, EyeOff, Loader2, Trash2, UserPlus } from "lucide-react";
import { BackLink } from "@/components/BackLink";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { Header } from "@/components/Header";
import { useMe } from "@/components/useMe";

interface UserRow {
  id: string;
  email: string;
  role: "agent" | "admin";
  blocked: boolean;
  created_at: string;
  last_sign_in_at: string | null;
  search_count: number;
}

type Pending = { kind: "delete" | "block" | "unblock"; user: UserRow } | null;

const fmtDate = (d: string | null) =>
  d ? new Date(d).toLocaleDateString("sr-Latn-RS", { day: "numeric", month: "short", year: "numeric" }) : "Nikad";

export default function AdminUsersPage() {
  const me = useMe();
  const [users, setUsers] = useState<UserRow[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [role, setRole] = useState<"agent" | "admin">("agent");
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [created, setCreated] = useState<string | null>(null);

  const [pending, setPending] = useState<Pending>(null);
  const [busy, setBusy] = useState(false);

  // Bump to reload the list after a change.
  const [version, setVersion] = useState(0);
  const load = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    fetch("/api/admin/users", { cache: "no-store" })
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error);
        setLoadError(null);
        setUsers(data);
      })
      .catch((e: Error) => setLoadError(e.message));
  }, [version]);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    setCreated(null);
    setCreating(true);
    const res = await fetch("/api/admin/users", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password, role }),
    });
    const data = await res.json();
    setCreating(false);
    if (!res.ok) return setFormError(data.error);
    setCreated(email.trim().toLowerCase());
    setEmail("");
    setPassword("");
    setRole("agent");
    load();
  }

  async function confirmPending() {
    if (!pending) return;
    setBusy(true);
    const { kind, user } = pending;
    const res =
      kind === "delete"
        ? await fetch(`/api/admin/users?id=${user.id}`, { method: "DELETE" })
        : await fetch("/api/admin/users", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id: user.id, blocked: kind === "block" }),
          });
    setBusy(false);
    setPending(null);
    if (!res.ok) alert((await res.json()).error);
    load();
  }

  async function changeRole(user: UserRow, next: "agent" | "admin") {
    const res = await fetch("/api/admin/users", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: user.id, role: next }),
    });
    if (!res.ok) alert((await res.json()).error);
    load();
  }

  if (me && me.role !== "admin") {
    return (
      <div className="flex min-h-screen flex-col bg-canvas">
        <Header />
        <main className="mx-auto w-full max-w-[560px] px-4 pt-16 text-center">
          <BackLink />
          <h1 className="mt-6 text-2xl font-bold text-ink">Samo za administratore</h1>
          <p className="mt-2 text-muted">Korisnike mogu dodavati samo administratori kancelarije.</p>
        </main>
      </div>
    );
  }

  const label = "mb-2 block text-sm font-semibold text-ink";

  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <Header />
      <main className="mx-auto w-full max-w-[880px] flex-1 px-4 pb-24 pt-8 sm:px-6">
        <BackLink />
        <h1 className="mt-6 text-[30px] font-extrabold leading-tight tracking-[-0.03em] text-ink">Korisnici</h1>
        <p className="mt-2 text-muted">
          Dodajte agente i administratore. Agent vidi samo svoje pretrage, administrator vidi sve.
        </p>

        {/* Add user */}
        <form onSubmit={create} className="panel mt-8 p-5 sm:p-6">
          <h2 className="flex items-center gap-2 text-lg font-bold text-ink">
            <UserPlus size={19} className="text-brand" /> Novi korisnik
          </h2>
          <p className="mt-1 text-sm text-muted">
            Unesite email i početnu lozinku i prosledite ih korisniku. Lozinku kasnije menja sam, u Nalogu.
          </p>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="new-email" className={label}>
                Email adresa
              </label>
              <input id="new-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="ime.prezime@kwserbia.com" className="field h-12 w-full px-4 text-[15px]" />
            </div>
            <div>
              <label htmlFor="new-password" className={label}>
                Početna lozinka
              </label>
              <div className="relative">
                <input id="new-password" type={showPassword ? "text" : "password"} required minLength={8} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Bar 8 karaktera" className="field h-12 w-full px-4 pr-12 text-[15px]" />
                <button type="button" onClick={() => setShowPassword((v) => !v)} aria-label={showPassword ? "Sakrij lozinku" : "Prikaži lozinku"} className="absolute inset-y-0 right-0 flex w-12 items-center justify-center text-[#9aa0aa] hover:text-ink">
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
            </div>
          </div>

          <fieldset className="mt-4">
            <legend className={label}>Uloga</legend>
            <div className="inline-flex rounded-xl bg-field p-1">
              {(["agent", "admin"] as const).map((r) => (
                <label key={r} className={`cursor-pointer rounded-lg px-4 py-2 text-sm font-bold transition ${role === r ? "bg-white text-ink shadow-[0_1px_2px_rgb(26_29_35/0.12)]" : "text-muted hover:text-ink"}`}>
                  <input type="radio" name="role" value={r} checked={role === r} onChange={() => setRole(r)} className="sr-only" />
                  {r === "agent" ? "Agent" : "Administrator"}
                </label>
              ))}
            </div>
          </fieldset>

          {formError && (
            <p role="alert" className="mt-4 flex items-center gap-2 rounded-xl bg-brand-tint px-4 py-3 text-sm font-semibold text-brand-dark">
              <AlertCircle size={16} /> {formError}
            </p>
          )}
          {created && (
            <p role="status" className="mt-4 flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">
              <CheckCircle2 size={16} /> Nalog {created} je kreiran.
            </p>
          )}

          <button type="submit" disabled={creating} className="mt-5 flex h-12 items-center justify-center gap-2 rounded-xl bg-brand px-6 text-[15px] font-bold text-white shadow-[0_1px_2px_rgb(180_1_1/0.3),inset_0_1px_0_rgb(255_255_255/0.15)] transition hover:bg-brand-dark disabled:opacity-70">
            {creating && <Loader2 size={17} className="animate-spin" />}
            Dodaj korisnika
          </button>
        </form>

        {/* Users */}
        <h2 className="mb-4 mt-14 px-1 text-lg font-bold tracking-[-0.01em] text-ink">Svi korisnici</h2>
        {loadError ? (
          <p className="flex items-center gap-2 rounded-xl bg-brand-tint px-4 py-3 text-sm font-semibold text-brand-dark">
            <AlertCircle size={16} /> {loadError}
          </p>
        ) : !users ? (
          <div className="panel h-40 animate-pulse" />
        ) : (
          <ul className="panel divide-y divide-line overflow-hidden">
            {users.map((u) => {
              const self = u.id === me?.id;
              return (
                <li key={u.id} className={`flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:px-5 ${u.blocked ? "bg-[#fafafa]" : ""}`}>
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-bold ${u.blocked ? "bg-field text-[#9aa0aa]" : "bg-brand-tint text-brand"}`}>
                      {u.email.slice(0, 2).toUpperCase()}
                    </span>
                    <div className="min-w-0">
                      <p className="flex items-center gap-2">
                        <span className={`truncate font-semibold ${u.blocked ? "text-muted line-through" : "text-ink"}`}>{u.email}</span>
                        {self && <span className="rounded-full bg-field px-2 py-0.5 text-[11px] font-bold text-muted">Vi</span>}
                        {u.blocked && <span className="rounded-full bg-brand-tint px-2 py-0.5 text-[11px] font-bold text-brand">Blokiran</span>}
                      </p>
                      <p className="mt-0.5 text-xs text-muted">
                        {u.search_count} pretraga · poslednja prijava: {fmtDate(u.last_sign_in_at)}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 pl-[52px] sm:pl-0">
                    <select
                      value={u.role}
                      disabled={self}
                      onChange={(e) => changeRole(u, e.target.value as "agent" | "admin")}
                      aria-label={`Uloga za ${u.email}`}
                      className="field h-9 px-3 text-sm font-semibold disabled:opacity-60"
                    >
                      <option value="agent">Agent</option>
                      <option value="admin">Administrator</option>
                    </select>
                    {!self && (
                      <>
                        <button
                          onClick={() => setPending({ kind: u.blocked ? "unblock" : "block", user: u })}
                          className="flex h-9 items-center gap-1.5 rounded-lg bg-field px-3 text-sm font-semibold text-ink transition hover:bg-[#e9ebef]"
                        >
                          <Ban size={15} /> {u.blocked ? "Odblokiraj" : "Blokiraj"}
                        </button>
                        <button
                          onClick={() => setPending({ kind: "delete", user: u })}
                          aria-label={`Obriši ${u.email}`}
                          className="flex h-9 w-9 items-center justify-center rounded-lg text-muted transition hover:bg-brand-tint hover:text-brand"
                        >
                          <Trash2 size={16} />
                        </button>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </main>

      {pending && (
        <ConfirmDialog
          title={pending.kind === "delete" ? "Brisanje naloga" : pending.kind === "block" ? "Blokiranje naloga" : "Odblokiranje naloga"}
          message={
            pending.kind === "delete" ? (
              <>
                Nalog <b className="text-ink">{pending.user.email}</b> biće trajno obrisan. Njegove pretrage ({pending.user.search_count}) prelaze na vaš nalog. Ovo se ne može poništiti.
              </>
            ) : pending.kind === "block" ? (
              <>
                <b className="text-ink">{pending.user.email}</b> neće moći da se prijavi dok ga ne odblokirate. Pretrage ostaju sačuvane.
              </>
            ) : (
              <>
                <b className="text-ink">{pending.user.email}</b> će ponovo moći da se prijavi.
              </>
            )
          }
          confirmLabel={pending.kind === "delete" ? "Obriši" : pending.kind === "block" ? "Blokiraj" : "Odblokiraj"}
          busy={busy}
          onCancel={() => setPending(null)}
          onConfirm={confirmPending}
        />
      )}
    </div>
  );
}
