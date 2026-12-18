import Image from "next/image";

/** Full-screen loading screen shown for ~2s after a successful login. */
export function LoginSplash() {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Učitavanje aplikacije"
      className="splash fixed inset-0 z-50 flex flex-col items-center justify-center bg-white"
      style={{ fontFamily: "var(--font-manrope), system-ui, sans-serif" }}
    >
      <div className="flex flex-col items-center">

        <Image
          src="/kw-cvetkovic-roskov-logo.png"
          alt="Keller Williams Serbia · Cvetković-Roškov"
          width={1600}
          height={522}
          priority
          className="splash-logo h-auto w-[240px] sm:w-[300px]"
        />

        <div className="mt-10 h-[2px] w-48 overflow-hidden rounded-full bg-zinc-200">
          <div className="splash-bar h-full w-full origin-left bg-brand" />
        </div>
        <p className="splash-caption mt-4 text-xs font-medium tracking-wide text-zinc-500">
          Pripremamo vaš radni prostor…
        </p>
      </div>

      <a
        href="https://darly.agency"
        target="_blank"
        rel="noopener noreferrer"
        className="splash-credit absolute bottom-8 text-xs text-zinc-400 transition-colors hover:text-ink"
      >
        Powered by <span className="font-semibold text-ink">darly.agency</span>
      </a>
    </div>
  );
}
