import { ChevronLeft, ChevronRight } from "lucide-react";

/** Page numbers to show: at most `window` around the current page. */
function pageWindow(page: number, pages: number, window = 5) {
  const start = Math.max(1, Math.min(page - Math.floor(window / 2), pages - window + 1));
  return Array.from({ length: Math.min(window, pages) }, (_, i) => start + i);
}

export function Pagination({
  page,
  total,
  pageSize,
  onChange,
}: {
  page: number;
  total: number;
  pageSize: number;
  onChange: (page: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, total);
  const btn =
    "flex h-9 min-w-9 items-center justify-center rounded-lg px-2 text-sm font-semibold transition disabled:pointer-events-none disabled:opacity-35";

  return (
    <nav aria-label="Stranice" className="flex flex-col items-center justify-between gap-3 sm:flex-row">
      <p className="text-sm text-muted">
        <span className="font-semibold text-ink tabular-nums">
          {from}–{to}
        </span>{" "}
        od <span className="tabular-nums">{total}</span>
      </p>
      <div className="flex items-center gap-1">
        <button
          onClick={() => onChange(page - 1)}
          disabled={page === 1}
          aria-label="Prethodna stranica"
          className={`${btn} text-muted hover:bg-white hover:text-ink`}
        >
          <ChevronLeft size={17} />
        </button>
        {pageWindow(page, pages).map((n) => (
          <button
            key={n}
            onClick={() => onChange(n)}
            aria-current={n === page ? "page" : undefined}
            className={`${btn} tabular-nums ${
              n === page
                ? "bg-ink text-white"
                : "text-muted hover:bg-white hover:text-ink hover:shadow-[0_0_0_1px_rgb(26_29_35/0.08)]"
            }`}
          >
            {n}
          </button>
        ))}
        <button
          onClick={() => onChange(page + 1)}
          disabled={page === pages}
          aria-label="Sledeća stranica"
          className={`${btn} text-muted hover:bg-white hover:text-ink`}
        >
          <ChevronRight size={17} />
        </button>
      </div>
    </nav>
  );
}
