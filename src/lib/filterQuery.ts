import type { Portal, PropertyRow } from "./types";

/** Filters understood from the agent's free text on the results page. */
export interface ResultFilter {
  minPrice: number | null;
  maxPrice: number | null;
  minArea: number | null;
  maxArea: number | null;
  minRooms: number | null;
  maxRooms: number | null;
  portals: Portal[];
  /** Remaining words; each must appear in the title, location or description. */
  words: string[];
}

export const EMPTY_FILTER: ResultFilter = {
  minPrice: null,
  maxPrice: null,
  minArea: null,
  maxArea: null,
  minRooms: null,
  maxRooms: null,
  portals: [],
  words: [],
};

export const fold = (s: string) =>
  s.toLowerCase().replace(/đ/g, "dj").normalize("NFD").replace(/[̀-ͯ]/g, "");

const ROOM_WORDS: [RegExp, number, number][] = [
  [/\bgarsonjer\w*/, 0.5, 0.5],
  [/\bjednoiposob\w*/, 1.5, 1.5],
  [/\bjednosob\w*/, 1, 1.5],
  [/\bdvoiposob\w*/, 2.5, 2.5],
  [/\bdvosob\w*/, 2, 2.5],
  [/\btroiposob\w*/, 3.5, 3.5],
  [/\btrosob\w*/, 3, 3.5],
  [/\bcetvoroiposob\w*/, 4.5, 4.5],
  [/\bcetvorosob\w*/, 4, 4.5],
];

const PORTAL_WORDS: [RegExp, Portal][] = [
  [/\b4\s?zida\w*/, "4zida"],
  [/\bnekretnine(\.rs)?\b/, "nekretnine"],
  [/\bhalo\s?oglas\w*|\bhalo\b/, "halooglasi"],
  [/\bkupujem\s?prodajem\w*|\bkp\b/, "kupujemprodajem"],
];

const STOP = new Set(
  "sa i u na za ili do od sto koji koja koje bez ima nema samo oko max min preko ispod iznad vise manje eur evra evro e € m2 kvadrata kvadrat kv sobe soba sobni stan stana stanovi nekretnina nekretnine cena cene".split(
    " ",
  ),
);

/** "150k" → 150000, "1,2m" → 1200000, "150.000" → 150000 */
function amount(raw: string, unit?: string) {
  const n = parseFloat(raw.replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", "."));
  if (!Number.isFinite(n)) return null;
  if (unit && /^k/.test(unit)) return n * 1000;
  if (unit && /^(m|mil)/.test(unit)) return n * 1_000_000;
  return n;
}

/** Parses e.g. "dvosoban do 150k, 60-80 m2, terasa, halo oglasi". */
export function parseFilter(text: string): ResultFilter {
  let t = ` ${fold(text)} `;
  const f: ResultFilter = { ...EMPTY_FILTER, portals: [], words: [] };
  const take = (re: RegExp, fn: (m: RegExpMatchArray) => void) => {
    t = t.replace(re, (...args) => {
      fn(args as unknown as RegExpMatchArray);
      return " ";
    });
  };

  // Portals
  for (const [re, portal] of PORTAL_WORDS)
    take(new RegExp(re.source, "g"), () => f.portals.includes(portal) || f.portals.push(portal));

  // Rooms: words, "2 sobe", "3+ sobe"
  for (const [re, min, max] of ROOM_WORDS)
    take(new RegExp(re.source, "g"), () => {
      f.minRooms = Math.min(f.minRooms ?? min, min);
      f.maxRooms = Math.max(f.maxRooms ?? max, max);
    });
  take(/(\d(?:[.,]5)?)\s*(\+)?\s*(sob\w*)/g, (m) => {
    const n = parseFloat(m[1].replace(",", "."));
    f.minRooms = n;
    f.maxRooms = m[2] ? null : n + 0.5;
  });

  // Area: "60-80 m2", "od 60 m2", "do 80m2", "preko 70 kvadrata", "70 m2"
  const AREA = "(?:m2|m²|kvadrat\\w*|kv\\b)";
  take(new RegExp(`(\\d+)\\s*[-–]\\s*(\\d+)\\s*${AREA}`, "g"), (m) => {
    f.minArea = +m[1];
    f.maxArea = +m[2];
  });
  take(new RegExp(`(do|ispod|max|manje od)\\s*(\\d+)\\s*${AREA}`, "g"), (m) => (f.maxArea = +m[2]));
  take(new RegExp(`(od|preko|iznad|min|vise od)\\s*(\\d+)\\s*${AREA}`, "g"), (m) => (f.minArea = +m[2]));
  take(new RegExp(`(\\d+)\\s*${AREA}`, "g"), (m) => {
    f.minArea = Math.round(+m[1] * 0.9);
    f.maxArea = Math.round(+m[1] * 1.1);
  });

  // Price: "100-150k", "do 150k", "od 100.000 €", "oko 120k", "150k"
  const NUM = "(\\d[\\d.,]*)\\s*(k|hilj\\w*|m\\b|mil\\w*)?\\s*(?:€|eur\\w*|e\\b)?";
  take(new RegExp(`${NUM}\\s*[-–]\\s*${NUM}`, "g"), (m) => {
    f.minPrice = amount(m[1], m[2] ?? m[4]);
    f.maxPrice = amount(m[3], m[4]);
  });
  take(new RegExp(`(do|ispod|max|manje od|najvise)\\s*${NUM}`, "g"), (m) => (f.maxPrice = amount(m[2], m[3])));
  take(new RegExp(`(od|preko|iznad|min|vise od|najmanje)\\s*${NUM}`, "g"), (m) => (f.minPrice = amount(m[2], m[3])));
  take(new RegExp(`oko\\s*${NUM}`, "g"), (m) => {
    const v = amount(m[1], m[2]);
    if (v != null) {
      f.minPrice = Math.round(v * 0.9);
      f.maxPrice = Math.round(v * 1.1);
    }
  });
  // A bare amount with k/€ is a budget ceiling.
  take(/(\d[\d.,]*)\s*(k|€|eur\w*)/g, (m) => (f.maxPrice = amount(m[1], m[2])));

  f.words = t
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !STOP.has(w) && !/^\d+$/.test(w));
  return f;
}

export const isEmptyFilter = (f: ResultFilter) =>
  JSON.stringify({ ...f, portals: [], words: [] }) === JSON.stringify(EMPTY_FILTER) &&
  f.portals.length === 0 &&
  f.words.length === 0;

/** Listings with an unknown value (e.g. no size given) are kept, not hidden. */
export function applyFilter(rows: PropertyRow[], f: ResultFilter) {
  const out = (v: number | null, min: number | null, max: number | null) =>
    v != null && ((min != null && v < min) || (max != null && v > max));
  return rows.filter((p) => {
    if (f.portals.length && !f.portals.includes(p.portal)) return false;
    if (out(p.price, f.minPrice, f.maxPrice)) return false;
    if (out(p.area_m2, f.minArea, f.maxArea)) return false;
    if (out(p.rooms, f.minRooms, f.maxRooms)) return false;
    if (f.words.length) {
      const hay = fold(`${p.title ?? ""} ${p.location ?? ""} ${p.description ?? ""}`);
      // Match word stems so "terase" finds "terasa" and "parkingom" finds "parking".
      if (!f.words.every((w) => hay.includes(w.length > 5 ? w.slice(0, -2) : w))) return false;
    }
    return true;
  });
}
