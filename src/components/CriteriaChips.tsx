import type { Criteria } from "@/lib/types";
import { PROPERTY_TYPE_LABEL, TRANSACTION_LABEL } from "@/lib/types";

const eur = (n: number) => new Intl.NumberFormat("sr-Latn-RS").format(n) + " €";
const range = (min: number | null, max: number | null, fmt: (n: number) => string) =>
  min != null && max != null
    ? min === max
      ? fmt(min)
      : `${fmt(min)} – ${fmt(max)}`
    : min != null
      ? `od ${fmt(min)}`
      : max != null
        ? `do ${fmt(max)}`
        : null;

export function CriteriaChips({ criteria: c }: { criteria: Criteria }) {
  const chips: { label: string; strong?: boolean }[] = [
    { label: TRANSACTION_LABEL[c.transaction], strong: true },
    { label: PROPERTY_TYPE_LABEL[c.propertyType], strong: true },
    { label: c.city, strong: true },
    ...c.neighborhoods.map((n) => ({ label: n })),
    ...[
      range(c.minPrice, c.maxPrice, eur),
      range(c.minArea, c.maxArea, (n) => `${n} m²`),
      range(c.minRooms, c.maxRooms, (n) => `${n}`)?.concat(" sobe"),
    ]
      .filter((x): x is string => Boolean(x))
      .map((label) => ({ label })),
    ...c.keywords.map((k) => ({ label: k })),
  ];
  return (
    <div className="flex flex-wrap gap-1.5">
      {chips.map((ch, i) => (
        <span
          key={i}
          className={`rounded-full px-3 py-1.5 text-[13px] font-semibold ${
            ch.strong ? "bg-ink text-white" : "bg-white text-ink shadow-[0_0_0_1px_rgb(26_29_35/0.08)]"
          }`}
        >
          {ch.label}
        </span>
      ))}
    </div>
  );
}
