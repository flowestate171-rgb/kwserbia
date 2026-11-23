"use client";

import { useLayoutEffect, useState, type RefObject } from "react";
import { X } from "lucide-react";

export const TUTORIAL_KEY = "kw_tutorial_done";

export function tutorialDone() {
  try {
    return localStorage.getItem(TUTORIAL_KEY) === "1";
  } catch {
    return true; // storage blocked: don't nag on every visit
  }
}

export function markTutorialDone() {
  try {
    localStorage.setItem(TUTORIAL_KEY, "1");
  } catch {
    // ignore
  }
}

interface Props {
  /** Element to spotlight; omit for a centered dialog. */
  targetRef?: RefObject<HTMLElement | null>;
  step: number;
  total: number;
  title: string;
  body: string;
  action?: { label: string; disabled?: boolean; onClick: () => void };
  hint?: string;
  onSkip: () => void;
}

const PAD = 8;
const TIP_W = 320;

/** Spotlight overlay with a tooltip. Clicks pass through so the agent can use the highlighted field. */
export function Tutorial({ targetRef, step, total, title, body, action, hint, onSkip }: Props) {
  const [rect, setRect] = useState<DOMRect | null>(null);

  useLayoutEffect(() => {
    const target = targetRef?.current;
    if (!target) return;
    target.scrollIntoView({ block: "center", behavior: "smooth" });
    const update = () => setRect(target.getBoundingClientRect());
    const raf = requestAnimationFrame(update);
    const ro = new ResizeObserver(update);
    ro.observe(target);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [targetRef]);

  const card = (
    <div className="w-[min(320px,calc(100vw-32px))] rounded-2xl bg-white p-4 shadow-2xl ring-1 ring-black/5 animate-fade-up">
      <div className="mb-1 flex items-center justify-between">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-brand">
          {step > 0 ? `Korak ${step} od ${total}` : "Uputstvo"}
        </span>
        <button
          onClick={onSkip}
          aria-label="Zatvori uputstvo"
          className="rounded-md p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
        >
          <X size={14} />
        </button>
      </div>
      <h3 className="font-semibold">{title}</h3>
      <p className="mt-1 text-sm leading-relaxed text-zinc-600">{body}</p>
      <div className="mt-3 flex items-center justify-between gap-3">
        <button onClick={onSkip} className="text-xs text-zinc-500 hover:text-ink">
          Preskoči uputstvo
        </button>
        {action ? (
          <button
            onClick={action.onClick}
            disabled={action.disabled}
            className="rounded-lg bg-brand px-3.5 py-1.5 text-sm font-medium text-white transition hover:bg-brand-dark disabled:bg-zinc-200 disabled:text-zinc-400"
          >
            {action.label}
          </button>
        ) : hint ? (
          <span className="text-xs italic text-zinc-400">{hint}</span>
        ) : null}
      </div>
      {action?.disabled && hint && <p className="mt-2 text-xs italic text-zinc-400">{hint}</p>}
    </div>
  );

  // Centered welcome dialog
  if (!targetRef) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/55 p-4 backdrop-blur-[2px]">
        {card}
      </div>
    );
  }
  if (!rect) return null;

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const below = rect.bottom + PAD + 12 + 200 < vh || rect.top < 220;
  const left = Math.min(Math.max(16, rect.left + rect.width / 2 - TIP_W / 2), vw - TIP_W - 16);

  return (
    <div className="pointer-events-none fixed inset-0 z-50">
      {/* Spotlight: a transparent hole with a huge shadow dimming everything else */}
      <div
        className="absolute rounded-2xl ring-2 ring-brand transition-all duration-300"
        style={{
          top: rect.top - PAD,
          left: rect.left - PAD,
          width: rect.width + PAD * 2,
          height: rect.height + PAD * 2,
          boxShadow: "0 0 0 9999px rgba(22,24,29,0.55)",
        }}
      />
      <div
        className="pointer-events-auto absolute transition-all duration-300"
        style={
          below
            ? { top: rect.bottom + PAD + 12, left: Math.max(16, left) }
            : { bottom: vh - rect.top + PAD + 12, left: Math.max(16, left) }
        }
      >
        {card}
      </div>
    </div>
  );
}
