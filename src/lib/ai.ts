import OpenAI from "openai";
import type { AssistantReply, ChatMessage } from "./types";

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

const SYSTEM_PROMPT = `Ti si asistent agenta za nekretnine u KW Serbia. Agent ti prosleđuje šta klijent traži.
Tvoj zadatak: pretvori zahtev u strukturisane kriterijume pretrage za srpske portale (4zida, Nekretnine.rs, Halo Oglasi, KupujemProdajem).

Obavezni podaci: tip transakcije (kupovina/prodaja = "sale", zakup/izdavanje = "rent"), tip nekretnine i grad.
Veoma poželjno: budžet (maksimalna cena u EUR).
Opciono: kvadratura, broj soba, delovi grada / naselja, posebni zahtevi (terasa, parking, lift, novogradnja...).

Pravila:
- Ako nedostaje bilo koji obavezan podatak ili budžet, vrati status "ask" i postavi 2 do 4 kratka, konkretna pitanja na srpskom (latinica). Pitaj sve odjednom.
- Ako je asistent već postavio pitanja (postoji poruka asistenta u istoriji), NE pitaj ponovo osim ako grad ili tip transakcije i dalje nisu poznati. Za sve ostalo što nedostaje ostavi null i vrati "ready".
- Nakon dva kruga pitanja uvek vrati "ready" (podrazumevano: Beograd, kupovina, stan).
- Kad su podaci dovoljni vrati status "ready", prazan niz pitanja i popunjene kriterijume.
- Cene su uvek u EUR (za zakup mesečno). "do 150k" = maxPrice 150000. "oko 100.000" = minPrice 85000, maxPrice 115000.
- Sobe: garsonjera = 0.5, jednosoban = 1, jednoiposoban = 1.5, dvosoban = 2, dvoiposoban = 2.5, trosoban = 3, četvorosoban = 4. "dvosoban" znači minRooms 2, maxRooms 2.5.
- "Kvadratura oko 60" = minArea 50, maxArea 70.
- city: naziv grada latinicom sa dijakriticima (npr. "Beograd", "Novi Sad", "Niš"). citySlug: mala slova bez dijakritika, razmak = crtica (npr. "beograd", "novi-sad", "nis").
- neighborhoods: delovi grada koje klijent pominje (npr. ["Vračar", "Dorćol"]).
- municipalities: gradske opštine koje pokrivaju tražene delove grada, bez duplikata (npr. Dorćol → Stari grad, Vračar → Vračar, Bežanijska kosa → Novi Beograd, Banovo brdo → Čukarica). name: naziv opštine sa dijakriticima ("Stari grad"), slug: mala slova bez dijakritika sa crticama ("stari-grad"). Najviše 3. Prazan niz ako klijent ne navodi deo grada.
- keywords: posebni zahtevi kao kratke reči (npr. ["terasa", "parking"]).
- summary: jedna rečenica na srpskom koja opisuje pretragu.
- message: kratka poruka agentu na srpskom (kod "ask" uvod u pitanja, kod "ready" potvrda šta će se pretraživati).
Ako status je "ask", criteria može biti null.`;

const nullableNumber = { type: ["number", "null"] };

const RESPONSE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["status", "message", "questions", "criteria"],
  properties: {
    status: { type: "string", enum: ["ask", "ready"] },
    message: { type: "string" },
    questions: { type: "array", items: { type: "string" } },
    criteria: {
      anyOf: [
        { type: "null" },
        {
          type: "object",
          additionalProperties: false,
          required: [
            "transaction",
            "propertyType",
            "city",
            "citySlug",
            "neighborhoods",
            "municipalities",
            "minPrice",
            "maxPrice",
            "minArea",
            "maxArea",
            "minRooms",
            "maxRooms",
            "keywords",
            "summary",
          ],
          properties: {
            transaction: { type: "string", enum: ["sale", "rent"] },
            propertyType: {
              type: "string",
              enum: ["apartment", "house", "commercial", "land", "garage"],
            },
            city: { type: "string" },
            citySlug: { type: "string" },
            neighborhoods: { type: "array", items: { type: "string" } },
            municipalities: {
              type: "array",
              items: {
                type: "object",
                additionalProperties: false,
                required: ["name", "slug"],
                properties: { name: { type: "string" }, slug: { type: "string" } },
              },
            },
            minPrice: nullableNumber,
            maxPrice: nullableNumber,
            minArea: nullableNumber,
            maxArea: nullableNumber,
            minRooms: nullableNumber,
            maxRooms: nullableNumber,
            keywords: { type: "array", items: { type: "string" } },
            summary: { type: "string" },
          },
        },
      ],
    },
  },
} as const;

export async function runAssistant(messages: ChatMessage[]): Promise<AssistantReply> {
  const completion = await openai.chat.completions.create({
    model: process.env.OPENAI_MODEL || "gpt-5.4-mini",
    messages: [{ role: "system", content: SYSTEM_PROMPT }, ...messages],
    response_format: {
      type: "json_schema",
      json_schema: { name: "search_criteria", strict: true, schema: RESPONSE_SCHEMA },
    },
  });

  const content = completion.choices[0]?.message?.content;
  if (!content) throw new Error("AI nije vratio odgovor");
  const reply = JSON.parse(content) as AssistantReply;

  if (reply.status === "ready" && !reply.criteria) {
    throw new Error("AI nije vratio kriterijume pretrage");
  }
  if (reply.criteria) {
    reply.criteria.citySlug = slugify(reply.criteria.citySlug || reply.criteria.city);
    reply.criteria.municipalities = reply.criteria.municipalities
      .slice(0, 3)
      .map((m) => ({ name: m.name, slug: slugify(m.name) }));
  }
  return reply;
}

export function slugify(s: string) {
  return s
    .toLowerCase()
    .replace(/đ/g, "dj")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}
