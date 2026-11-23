import type { Criteria, Portal, PropertyRow } from "./types";
import { PORTALS } from "./types";

const API = "https://api.apify.com/v2";
const token = () => process.env.APIFY_TOKEN!;
export const MAX_PER_PORTAL = Number(process.env.MAX_PER_PORTAL || 30);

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

/** Builds the actor input(s) for a portal from the shared criteria. */
export async function buildInputs(portal: Portal, c: Criteria): Promise<Json[]> {
  const city = c.citySlug || "beograd";
  const areas = c.municipalities ?? [];
  switch (portal) {
    case "4zida": {
      // 4zida can't filter by area or rooms, so fetch extra and filter afterwards.
      const needsPostFilter = c.minRooms != null || c.maxRooms != null || c.minArea != null || c.maxArea != null;
      const keep = keepPerRun(areas.length);
      const base = {
        transaction: c.transaction,
        propertyType: c.propertyType,
        minPrice: c.minPrice ?? undefined,
        maxPrice: c.maxPrice ?? undefined,
        fetchDetails: false,
        maxItems: needsPostFilter ? keep * 3 : keep,
      };
      const locations = (
        await Promise.all(areas.map((a) => resolve4zidaLocation(a.slug, city, c.transaction)))
      ).filter((l): l is string => Boolean(l));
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
      // The keyword filter matches the listing's area name (e.g. "Vračar").
      return areas.length ? areas.map((a) => ({ ...base, keywords: [a.name] })) : [base];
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
          roomsMin: c.minRooms ?? 0,
          roomsMax: c.maxRooms ?? 0,
          sort: "latest",
          maxListings: MAX_PER_PORTAL,
          maxPagesPerTask: 2,
          timeBudgetSecs: 300,
        },
      ];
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
  return apify<Json[]>(`/datasets/${datasetId}/items?clean=1&limit=${MAX_PER_PORTAL * 3}`);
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
  }
}

/** Drops listings whose known values clearly fall outside the criteria. */
export function matchesCriteria(p: NewProperty, c: Criteria) {
  const out = (v: number | null, min: number | null, max: number | null) =>
    v != null && ((min != null && v < min) || (max != null && v > max));
  if (out(p.price, c.minPrice, c.maxPrice)) return false;
  // Drop listings from another city (a portal may ignore an unknown location).
  if (c.city && p.location && !fold(p.location).includes(fold(c.city))) return false;
  // Nekretnine.rs has no property-type filter, so drop houses from apartment searches.
  if (c.propertyType === "apartment" && /\bkuc/.test(fold(p.title ?? ""))) return false;
  // Sale prices this low are almost always a per-m² price entered by mistake.
  if (c.transaction === "sale" && p.price != null && p.price < 10000) return false;
  if (out(p.area_m2, c.minArea, c.maxArea)) return false;
  if (out(p.rooms, c.minRooms, c.maxRooms)) return false;
  return true;
}
