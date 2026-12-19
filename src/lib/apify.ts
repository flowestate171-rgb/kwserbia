import type { Criteria, Portal, PropertyRow } from "./types";
import { PORTALS } from "./types";
import { kupujemprodajemUrl } from "./scrapers/kupujemprodajem";

const API = "https://api.apify.com/v2";
const token = () => process.env.APIFY_TOKEN!;
export const MAX_PER_PORTAL = Number(process.env.MAX_PER_PORTAL || 60);

type Json = Record<string, unknown>;

async function apify<T>(path: string, init?: RequestInit): Promise<T> {
  const sep = path.includes("?") ? "&" : "?";
  const res = await fetch(`${API}${path}${sep}token=${token()}`, {
    ...init,
    headers: { "Content-Type": "application/json", ...init?.headers },
    cache: "no-store",
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Apify ${res.status}: ${body.slice(0, 300)}`);
  }
  return res.json() as Promise<T>;
}

/**
 * Listings to keep from one run. When the client named several parts of the city,
 * a portal gets one run per area and the 30-per-portal budget is split between them.
 */
export function keepPerRun(runsForPortal: number) {
  return Math.ceil(MAX_PER_PORTAL / Math.max(1, runsForPortal));
}

/**
 * 4zida area slugs are inconsistent ("vracar-beograd" vs "stari-grad-opstina-beograd"),
 * and an unknown slug silently searches all of Serbia. Probe the site to find the valid one.
 */
async function resolve4zidaLocation(areaSlug: string, city: string, transaction: string) {
  const section = transaction === "rent" ? "izdavanje-stanova" : "prodaja-stanova";
  for (const candidate of [`${areaSlug}-${city}`, `${areaSlug}-opstina-${city}`]) {
    try {
      const res = await fetch(`https://www.4zida.rs/${section}/${candidate}`, {
        headers: { "User-Agent": "Mozilla/5.0" },
        signal: AbortSignal.timeout(6000),
      });
      const title = (await res.text()).match(/<title[^>]*>([^<]*)/)?.[1] ?? "";
      if (res.ok && !title.includes("| Srbija")) return candidate;
    } catch {
      // try next candidate
    }
  }
  return null;
}

/**
 * Room range actually searched. "Trosoban" (3–3) also takes 3.5-room flats,
 * since portals and agents rarely tell the two apart.
 */
export function roomRange(c: Criteria) {
  const max = c.maxRooms != null && Number.isInteger(c.maxRooms) ? c.maxRooms + 0.5 : c.maxRooms;
  return { min: c.minRooms, max };
}

/** 4zida "struktura" values; the site has no value above 4 rooms. */
const ZIDA_STRUCTURES: [number, string][] = [
  [0.5, "garsonjera"],
  [1, "jednosoban"],
  [1.5, "jednoiposoban"],
  [2, "dvosoban"],
  [2.5, "dvoiposoban"],
  [3, "trosoban"],
  [3.5, "troiposoban"],
  [4, "cetvorosoban"],
];

/**
 * 4zida search page with price and room filters, which the actor's own fields don't apply.
 * Area has no URL filter, so it's checked after fetching.
 */
function zidaUrl(location: string, c: Criteria) {
  const section = c.transaction === "rent" ? "izdavanje-stanova" : "prodaja-stanova";
  const q = new URLSearchParams();
  if (c.maxPrice != null) q.set("jeftinije_od", `${c.maxPrice}eur`);
  if (c.minPrice != null) q.set("skuplje_od", `${c.minPrice}eur`);
  const { min, max } = roomRange(c);
  // Only filter on the site when the whole range fits its values; otherwise filter afterwards.
  if ((min != null || max != null) && max != null && max <= 4.5) {
    for (const [rooms, slug] of ZIDA_STRUCTURES) {
      if (rooms >= (min ?? 0) && rooms <= max) q.append("struktura", slug);
    }
  }
  return `https://www.4zida.rs/${section}/${location}?${q}`;
}

/**
 * Nekretnine.rs search page for one part of the city. The actor's keyword field only matches
 * listing text, so listings that never write the area name (e.g. "Neimar") were missed.
 */
function nekretnineUrl(city: string, area: string, c: Criteria) {
  const section = c.transaction === "rent" ? "izdavanje-stanova" : "prodaja-stanova";
  const q = new URLSearchParams();
  if (c.minPrice != null) q.set("prezzoMinimo", String(c.minPrice));
  if (c.maxPrice != null) q.set("prezzoMassimo", String(c.maxPrice));
  if (c.minArea != null) q.set("superficieMinima", String(c.minArea));
  if (c.maxArea != null) q.set("superficieMassima", String(c.maxArea));
  if (c.minRooms != null) q.set("localiMinimo", String(Math.floor(c.minRooms)));
  if (c.maxRooms != null) q.set("localiMassimo", String(Math.ceil(c.maxRooms)));
  return `https://www.nekretnine.rs/${section}/${city}/${area}/?${q}`;
}

/** Builds the actor input(s) for a portal from the shared criteria. */
export async function buildInputs(portal: Portal, c: Criteria): Promise<Json[]> {
  const city = c.citySlug || "beograd";
  const areas = c.municipalities ?? [];
  switch (portal) {
    case "4zida": {
      const keep = keepPerRun(areas.length);
      const locations = (
        await Promise.all(areas.map((a) => resolve4zidaLocation(a.slug, city, c.transaction)))
      ).filter((l): l is string => Boolean(l));
      // Search pages only exist for apartments; other types use the actor's fields.
      if (c.propertyType === "apartment") {
        return (locations.length ? locations : [city]).map((location) => ({
          startUrls: [{ url: zidaUrl(location, c) }],
          fetchDetails: false,
          maxItems: c.minArea != null || c.maxArea != null ? keep * 2 : keep,
        }));
      }
      const base = {
        transaction: c.transaction,
        propertyType: c.propertyType,
        minPrice: c.minPrice ?? undefined,
        maxPrice: c.maxPrice ?? undefined,
        fetchDetails: false,
        maxItems: keep * 2,
      };
      return locations.length
        ? locations.map((location) => ({ ...base, location }))
        : [{ ...base, location: city }];
    }
    case "nekretnine": {
      const base = {
        city: c.city || "Beograd",
        typeOfListing: c.transaction,
        minPrice: c.minPrice ?? undefined,
        maxPrice: c.maxPrice ?? undefined,
        sqMeterMin: c.minArea ?? undefined,
        sqMeterMax: c.maxArea ?? undefined,
        noOfRoomsMin: c.minRooms != null ? Math.floor(c.minRooms) : undefined,
        noOfRoomsMax: c.maxRooms != null ? Math.ceil(c.maxRooms) : undefined,
        maxResults: keepPerRun(areas.length),
      };
      if (!areas.length) return [base];
      // Apartments: search the area's own page. Other types have no such page, so match the area name.
      return c.propertyType === "apartment"
        ? areas.map((a) => ({ startUrl: nekretnineUrl(city, a.slug, c), maxResults: base.maxResults }))
        : areas.map((a) => ({ ...base, keywords: [a.name] }));
    }
    case "halooglasi":
      return [
        {
          locationSlugs: areas.length ? areas.map((a) => `${city}-${a.slug}`) : [city],
          transaction: c.transaction,
          propertyType: c.propertyType,
          priceMin: c.minPrice ?? 0,
          priceMax: c.maxPrice ?? 0,
          areaMin: c.minArea ?? 0,
          areaMax: c.maxArea ?? 0,
          // The actor's room filter returns nothing, so rooms are filtered after fetching.
          roomsMin: 0,
          roomsMax: 0,
          sort: "latest",
          maxListings: c.minRooms != null || c.maxRooms != null ? MAX_PER_PORTAL * 3 : MAX_PER_PORTAL,
          maxPagesPerTask: c.minRooms != null || c.maxRooms != null ? 6 : 3,
          timeBudgetSecs: 300,
        },
      ];
    case "kupujemprodajem": {
      // One search URL per area (area name as keyword), or one for the whole city.
      const keywords = areas.length ? areas.map((a) => a.name) : [c.city || "Beograd"];
      return [
        {
          urls: keywords.map((k) =>
            kupujemprodajemUrl({
              transaction: c.transaction,
              propertyType: c.propertyType,
              keywords: k,
              minPrice: c.minPrice,
              maxPrice: c.maxPrice,
            }),
          ),
          ignore_url_failures: true,
          max_items_per_url: keepPerRun(keywords.length),
        },
      ];
    }
  }
}

export async function startRun(portal: Portal, input: Json) {
  const { data } = await apify<{ data: { id: string; defaultDatasetId: string } }>(
    `/acts/${PORTALS[portal].actor}/runs`,
    { method: "POST", body: JSON.stringify(input) },
  );
  return { runId: data.id, datasetId: data.defaultDatasetId };
}

export async function getRunStatus(runId: string) {
  const { data } = await apify<{ data: { status: string; statusMessage?: string } }>(
    `/actor-runs/${runId}`,
  );
  return data;
}

export async function getItems(datasetId: string): Promise<Json[]> {
  return apify<Json[]>(`/datasets/${datasetId}/items?clean=1&limit=${MAX_PER_PORTAL * 5}`);
}

const num = (v: unknown): number | null => {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : parseFloat(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : null;
};
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const strArr = (v: unknown): string[] =>
  Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
const join = (...parts: unknown[]) =>
  [...new Set(parts.map(str).filter(Boolean))].join(", ") || null;

const fold = (s: string) =>
  s.toLowerCase().replace(/đ/g, "dj").normalize("NFD").replace(/[\u0300-\u036f]/g, "");

type NewProperty = Omit<PropertyRow, "id" | "search_id"> & { raw: Json };

/** Maps each portal's own output format to one common property shape. */
/** "dvoiposoban" -> 2.5, "garsonjera" -> 0.5 … */
const ROOM_WORDS: [RegExp, number][] = [
  [/garsonjer/, 0.5],
  [/jednoiposob/, 1.5],
  [/jednosob/, 1],
  [/dvoiposob/, 2.5],
  [/dvosob/, 2],
  [/troiposob/, 3.5],
  [/trosob/, 3],
  [/cetvoroiposob/, 4.5],
  [/cetvorosob/, 4],
  [/petosob|visesob/, 5],
];
function roomsFromText(...texts: unknown[]): number | null {
  const t = fold(texts.map((x) => str(x) ?? "").join(" "));
  for (const [re, n] of ROOM_WORDS) if (re.test(t)) return n;
  return null;
}
/** "220.000 €" -> 220000, "68 m2" -> 68 */
const numFromText = (v: unknown): number | null => {
  const t = str(v);
  if (!t) return null;
  const m = t.replace(/\s/g, "").match(/\d[\d.,]*/);
  if (!m) return null;
  return num(m[0].replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", "."));
};

export function normalize(portal: Portal, it: Json): NewProperty {
  switch (portal) {
    case "4zida": {
      const images = strArr(it.images);
      const places = strArr(it.placeTitles);
      return {
        portal,
        url: str(it.url),
        title: join(it.structureLabel, places[0]) ?? "Nekretnina",
        price: num(it.price),
        currency: str(it.priceCurrency) ?? "EUR",
        area_m2: num(it.area),
        rooms: num(it.rooms),
        location: join(it.address, ...places),
        image_url: images[0] ?? null,
        images,
        description: str(it.description),
        raw: it,
      };
    }
    case "nekretnine": {
      const images = strArr(it.images);
      return {
        portal,
        url: str(it.listingUrl),
        title: str(it.title) ?? "Nekretnina",
        price: num(it.price),
        currency: "EUR",
        area_m2: num(it.size),
        rooms: num(it.numberOfRooms),
        location: join(it.address, it.neighborhood, it.municipality, it.city),
        image_url: str(it.image) ?? images[0] ?? null,
        images,
        description: str(it.description),
        raw: it,
      };
    }
    case "halooglasi": {
      const images = strArr(it.imageUrls);
      return {
        portal,
        url: str(it.detailUrl),
        title: str(it.title) ?? "Nekretnina",
        price: num(it.price),
        currency: str(it.priceCurrency) ?? "EUR",
        area_m2: num(it.areaSqm),
        rooms: num(it.rooms),
        location: join(it.street, it.microLocation, it.district, it.municipality, it.city),
        image_url: str(it.mainImageUrl) ?? images[0] ?? null,
        images,
        description: str(it.shortDescription),
        raw: it,
      };
    }
    case "kupujemprodajem": {
      const price = num(it.price_number);
      // KP gives no size field, only the price per m² ("6.667 €/m²").
      const ppm = numFromText(it.price_postfix);
      const adUrl = str(it.ad_url);
      return {
        portal,
        url: adUrl ? new URL(adUrl, "https://www.kupujemprodajem.com").toString() : null,
        title: str(it.name) ?? "Nekretnina",
        price,
        currency: (str(it.currency_acronym) ?? "eur").toUpperCase(),
        area_m2: price && ppm ? Math.round(price / ppm) : null,
        // KP agents usually open with the room count: "2.5, 64m2, …".
        rooms:
          num(str(it.description_snippet_decoded)?.match(/^\s*([0-5](?:[.,][05])?)\s*,/)?.[1]) ??
          roomsFromText(it.name, it.description_snippet_decoded),
        location: str(it.location)?.split("|").map((x) => x.replace("Opština", "").trim()).reverse().join(", ") ?? null,
        image_url: str(it.image) ?? str(it.small_image),
        images: [str(it.image)].filter((x): x is string => Boolean(x)),
        description: str(it.description_snippet_decoded) ?? str(it.description),
        raw: it,
      };
    }
  }
}

/** Drops listings whose known values clearly fall outside the criteria. */
export function matchesCriteria(p: NewProperty, c: Criteria) {
  const out = (v: number | null, min: number | null, max: number | null) =>
    v != null && ((min != null && v < min) || (max != null && v > max));
  // Prices in dinars can't be compared with a EUR budget.
  if (p.currency && /rsd|din/i.test(p.currency) && (c.minPrice != null || c.maxPrice != null)) return false;
  if (out(p.price, c.minPrice, c.maxPrice)) return false;
  // Drop listings from another city (a portal may ignore an unknown location).
  if (c.city && p.location && !fold(p.location).includes(fold(c.city))) return false;
  // Nekretnine.rs has no property-type filter, so drop houses from apartment searches.
  if (c.propertyType === "apartment" && /\bkuc/.test(fold(p.title ?? ""))) return false;
  // Sale prices this low are almost always a per-m² price entered by mistake.
  if (c.transaction === "sale" && p.price != null && p.price < 10000) return false;
  if (out(p.area_m2, c.minArea, c.maxArea)) return false;
  const rooms = roomRange(c);
  if (out(p.rooms, rooms.min, rooms.max)) return false;
  return true;
}
