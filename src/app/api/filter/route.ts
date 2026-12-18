import { NextResponse } from "next/server";
import OpenAI from "openai";
import { getUserClient } from "@/lib/supabase/server";
import { EMPTY_FILTER, type ResultFilter } from "@/lib/filterQuery";

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

// Same text → same answer: don't pay twice. Lives as long as the server process.
const cache = new Map<string, ResultFilter>();

const nullable = { type: ["number", "null"] };
const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["minPrice", "maxPrice", "minArea", "maxArea", "minRooms", "maxRooms", "portals", "words"],
  properties: {
    minPrice: nullable,
    maxPrice: nullable,
    minArea: nullable,
    maxArea: nullable,
    minRooms: nullable,
    maxRooms: nullable,
    portals: {
      type: "array",
      items: { type: "string", enum: ["4zida", "nekretnine", "halooglasi", "kupujemprodajem"] },
    },
    words: { type: "array", items: { type: "string" } },
  },
} as const;

/**
 * Fallback for filter text the local parser could not understand. Short prompt,
 * small output, cached: costs a fraction of a cent and only runs when the agent asks.
 */
export async function POST(req: Request) {
  const auth = await getUserClient();
  if (!auth) return NextResponse.json({ error: "Niste prijavljeni" }, { status: 401 });

  const { text } = (await req.json()) as { text?: string };
  const q = text?.trim().slice(0, 300);
  if (!q) return NextResponse.json(EMPTY_FILTER);
  const key = q.toLowerCase();
  const hit = cache.get(key);
  if (hit) return NextResponse.json(hit);

  try {
    const completion = await openai.chat.completions.create({
      model: process.env.OPENAI_MODEL || "gpt-5.4-mini",
      max_completion_tokens: 300,
      messages: [
        {
          role: "system",
          content:
            "Pretvori tekst agenta u filter oglasa za nekretnine. Cene u EUR, površina u m², sobe kao broj (garsonjera 0.5, dvosoban 2). words: 1–3 kratke ključne reči (osnovni oblik, mala slova, bez dijakritika) koje treba da postoje u opisu oglasa, npr. terasa, parking, lift, metro. Ostalo null.",
        },
        { role: "user", content: q },
      ],
      response_format: {
        type: "json_schema",
        json_schema: { name: "result_filter", strict: true, schema: SCHEMA },
      },
    });
    const filter = JSON.parse(completion.choices[0]?.message?.content ?? "null") as ResultFilter;
    if (!filter) throw new Error("AI nije vratio filter");
    filter.words = filter.words.map((w) => w.toLowerCase()).slice(0, 3);
    if (cache.size > 500) cache.clear();
    cache.set(key, filter);
    return NextResponse.json(filter);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Greška" }, { status: 500 });
  }
}
