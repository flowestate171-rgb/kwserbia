export function Logo({ light = false }: { light?: boolean }) {
  return (
    <div className="flex items-center gap-2 select-none">
      <span className="rounded-[3px] bg-brand px-1.5 py-0.5 text-lg font-black leading-none tracking-tight text-white">
        kw
      </span>
      <span className={`text-sm font-bold tracking-[0.25em] ${light ? "text-white" : "text-ink"}`}>
        SERBIA
      </span>
    </div>
  );
}
