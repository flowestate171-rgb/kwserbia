"use client";

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { BarChart3, ChevronDown, LogOut, UserCog, UserPlus } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { ConfirmDialog } from "./ConfirmDialog";
import { Logo } from "./Logo";
import { UsageModal } from "./UsageModal";
import { useMe } from "./useMe";

export function Header() {
  const me = useMe();
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [showUsage, setShowUsage] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // Next keeps visited pages alive in the background: close the menu and the
  // logout dialog whenever this page is hidden, so they never reappear later.
  useLayoutEffect(() => {
    return () => {
      setOpen(false);
      setConfirming(false);
      setSigningOut(false);
      setShowUsage(false);
    };
  }, []);

  // Close the menu on outside click or Escape.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  async function logout() {
    setSigningOut(true);
    await createClient().auth.signOut();
    // A full page load drops every page Next kept in memory and the cached
    // account, so the next person to sign in starts from a clean app.
    window.location.replace("/login");
  }

  const closeUsage = useCallback(() => setShowUsage(false), []);

  const initials = me?.email ? me.email.slice(0, 2).toUpperCase() : "";
  const item =
    "flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-semibold text-ink transition hover:bg-field";

  return (
    <header className="sticky top-0 z-20 border-b border-line bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-4" aria-label="Početna">
          <Logo className="h-9 w-auto sm:h-10" />
          <span className="hidden rounded-full bg-field px-3 py-1 text-xs font-bold text-muted sm:inline">
            Property Finder
          </span>
        </Link>

        <div ref={menuRef} className="relative">
          <button
            onClick={() => setOpen((v) => !v)}
            aria-haspopup="menu"
            aria-expanded={open}
            className="flex h-10 items-center gap-2.5 rounded-full bg-field py-1 pl-1 pr-3 transition hover:bg-[#e9ebef]"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-ink text-[11px] font-bold text-white">
              {initials}
            </span>
            <span className="hidden max-w-[200px] truncate text-sm font-semibold text-ink sm:inline">
              {me?.email ?? "Nalog"}
            </span>
            <ChevronDown size={15} className={`text-muted transition-transform ${open ? "rotate-180" : ""}`} />
          </button>

          {open && (
            <div
              role="menu"
              className="absolute right-0 top-12 w-64 rounded-2xl bg-white p-1.5 shadow-[0_0_0_1px_rgb(26_29_35/0.06),0_16px_40px_-12px_rgb(26_29_35/0.25)] animate-fade-up"
            >
              <div className="px-3 pb-2 pt-2.5">
                <p className="truncate text-sm font-bold text-ink">{me?.email}</p>
                <p className="mt-0.5 text-xs font-semibold text-muted">
                  {me?.role === "admin" ? "Administrator" : "Agent"}
                </p>
              </div>
              <div className="my-1 h-px bg-line" />
              <Link href="/account" role="menuitem" className={item} onClick={() => setOpen(false)}>
                <UserCog size={17} className="text-muted" /> Nalog
              </Link>
              {me?.role === "admin" && (
                <Link href="/admin/users" role="menuitem" className={item} onClick={() => setOpen(false)}>
                  <UserPlus size={17} className="text-muted" /> Dodaj korisnike
                </Link>
              )}
              {me?.role === "admin" && (
                <button
                  role="menuitem"
                  onClick={() => {
                    setOpen(false);
                    setShowUsage(true);
                  }}
                  className={item}
                >
                  <BarChart3 size={17} className="text-muted" /> Potrošnja
                </button>
              )}
              <div className="my-1 h-px bg-line" />
              <button
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  setConfirming(true);
                }}
                className={`${item} text-brand hover:bg-brand-tint`}
              >
                <LogOut size={17} /> Odjava
              </button>
              <a
                href="https://darly.agency"
                target="_blank"
                rel="noopener noreferrer"
                className="mt-1 block border-t border-line px-3 pb-1 pt-2.5 text-[11px] text-[#9aa0aa] transition hover:text-muted"
              >
                Powered by darly.agency
              </a>
            </div>
          )}
        </div>
      </div>

      {showUsage && <UsageModal onClose={closeUsage} />}
      {confirming && (
        <ConfirmDialog
          title="Odjava"
          message="Da li ste sigurni da želite da se odjavite?"
          confirmLabel="Odjavi se"
          busy={signingOut}
          onCancel={() => setConfirming(false)}
          onConfirm={logout}
        />
      )}
    </header>
  );
}
