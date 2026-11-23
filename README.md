# KW Serbia · Property Finder (demo)

The agent describes what a client wants. The AI turns that into structured criteria, asking follow-up questions if something is missing. The app then scrapes **4zida.rs**, **Nekretnine.rs** and **Halo Oglasi** through Apify (max 30 per portal) and shows the results in a table. The agent picks the best ones and downloads a branded PDF offer.

## Run

```bash
npm install
npm run dev        # http://localhost:3000
```

Agents log in with accounts created in Supabase → Authentication → Users.

## Setup
- `.env.local` holds the keys (see `.env.example`).
- `supabase/schema.sql` holds the database schema with row-level security (each agent sees only their own searches). It is already applied. Re-running it is safe.

## How it works
| Step | Where |
|---|---|
| Client request → JSON criteria (OpenAI, structured output) | `src/lib/ai.ts`, `POST /api/assistant` |
| JSON criteria → Apify input per portal, start runs | `src/lib/apify.ts`, `POST /api/searches` |
| Poll runs, normalize + filter results, save to Supabase | `GET /api/searches/[id]` |
| Selected properties → PDF offer | `src/lib/pdf/OfferDocument.tsx`, `POST /api/searches/[id]/pdf` |

The results page polls every 5 s while scrapers run (usually 1–3 min), so it needs no webhooks and works on localhost or Vercel.

Each portal has its own way to filter by area, so per-area searches work differently:
- **Halo Oglasi:** slugs such as `beograd-vracar`.
- **4zida:** slugs, probed at search time because the format varies (`vracar-beograd` vs `stari-grad-opstina-beograd`).
- **Nekretnine.rs:** the keyword filter.
