/** KupujemProdajem category / group IDs for real estate (Nekretnine). */
const CATEGORY = { sale: 2821, rent: 2850 } as const;
const GROUP: Record<"sale" | "rent", Partial<Record<string, number>>> = {
  sale: { apartment: 2822, house: 2823, commercial: 2826, land: 2828, garage: 2996 },
  rent: { apartment: 2851, house: 2853, commercial: 2854 },
};

/** Search-results URL that the KP scraper reads. Area names go in as keywords. */
export function kupujemprodajemUrl(opts: {
  transaction: "sale" | "rent";
  propertyType: string;
  keywords: string;
  minPrice: number | null;
  maxPrice: number | null;
}) {
  const q = new URLSearchParams({ categoryId: String(CATEGORY[opts.transaction]) });
  const group = GROUP[opts.transaction][opts.propertyType];
  if (group) q.set("groupId", String(group));
  if (opts.keywords) q.set("keywords", opts.keywords);
  if (opts.minPrice != null) q.set("priceFrom", String(Math.round(opts.minPrice)));
  if (opts.maxPrice != null) q.set("priceTo", String(Math.round(opts.maxPrice)));
  q.set("currency", "eur");
  return `https://www.kupujemprodajem.com/pretraga?${q}`;
}
