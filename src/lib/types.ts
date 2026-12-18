export type Transaction = "sale" | "rent";
export type PropertyType = "apartment" | "house" | "commercial" | "land" | "garage";
export type Portal = "4zida" | "nekretnine" | "halooglasi" | "kupujemprodajem";
export type RunStatus = "running" | "done" | "failed";

/** Structured search criteria extracted from the client's request. */
export interface Criteria {
  transaction: Transaction;
  propertyType: PropertyType;
  /** City name in Serbian latin, e.g. "Beograd", "Novi Sad" */
  city: string;
  /** URL slug without diacritics, e.g. "beograd", "novi-sad" */
  citySlug: string;
  neighborhoods: string[];
  /** City municipalities covering the requested neighborhoods, used for portal location filters */
  municipalities: { name: string; slug: string }[];
  minPrice: number | null;
  maxPrice: number | null;
  minArea: number | null;
  maxArea: number | null;
  minRooms: number | null;
  maxRooms: number | null;
  keywords: string[];
  /** One-sentence human summary in Serbian */
  summary: string;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface AssistantReply {
  status: "ask" | "ready";
  message: string;
  questions: string[];
  criteria: Criteria | null;
}

export interface SearchRow {
  id: string;
  client_name: string;
  prompt: string;
  conversation: ChatMessage[];
  criteria: Criteria;
  status: RunStatus;
  created_at: string;
}

export interface ScrapeRunRow {
  id: string;
  search_id: string;
  portal: Portal;
  apify_run_id: string | null;
  dataset_id: string | null;
  status: RunStatus;
  error: string | null;
  item_count: number;
  created_at: string;
  finished_at: string | null;
}

export interface PropertyRow {
  id: string;
  search_id: string;
  portal: Portal;
  url: string | null;
  title: string | null;
  price: number | null;
  currency: string | null;
  area_m2: number | null;
  rooms: number | null;
  location: string | null;
  image_url: string | null;
  images: string[];
  description: string | null;
}

export const PORTALS: Record<Portal, { label: string; actor: string; color: string }> = {
  "4zida": { label: "4zida.rs", actor: "unfenced-group~4zida-scraper", color: "#0ea5e9" },
  nekretnine: {
    label: "Nekretnine.rs",
    actor: "true.false.maybe~nekretnine-rs-scraper",
    color: "#16a34a",
  },
  halooglasi: {
    label: "Halo Oglasi",
    actor: "logiover~halooglasi-property-scraper-serbia-real-estate",
    color: "#f59e0b",
  },
  kupujemprodajem: {
    label: "KupujemProdajem",
    actor: "stealth_mode~kupujemprodajem-product-search-scraper",
    color: "#7c3aed",
  },
};

export const PROPERTY_TYPE_LABEL: Record<PropertyType, string> = {
  apartment: "Stan",
  house: "Kuća",
  commercial: "Poslovni prostor",
  land: "Plac",
  garage: "Garaža",
};

export const TRANSACTION_LABEL: Record<Transaction, string> = {
  sale: "Prodaja",
  rent: "Izdavanje",
};

/** Label and color for a portal name from the database, including portals no longer scraped. */
export function portalInfo(portal: string) {
  return (PORTALS as Record<string, { label: string; color: string } | undefined>)[portal] ?? {
    label: portal === "nadjidom" ? "Nađi Dom" : portal,
    color: "#9aa0aa",
  };
}
