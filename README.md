# Travel Planner

A personal AI travel planner. Describe a trip and Claude drafts a day-by-day itinerary at real venues. Each stop is resolved to a Google place and pinned on a map, and you refine the plan in chat. Every chat change can be undone.

Next.js 16 (App Router, Cache Components) · React 19 · TypeScript · Tailwind CSS v4 · Neon Postgres + Drizzle · Better Auth (Google sign-in) · Anthropic SDK (`claude-haiku-5-5`, planning only) · Google Gen AI SDK (Gemini free tier, everything else) · Google Maps Platform.

## First-time setup

1. **Create the accounts and keys** listed in `.env.example`:
   - **Anthropic:** an API key from console.anthropic.com, used only to plan new trips. Buy a small prepaid credit and turn off auto-reload; when it runs out, planning uses Gemini.
   - **Gemini:** a free API key from aistudio.google.com/api-keys, used for everything else. On the free tier Google may use requests to improve its products.
   - **Neon:** a new project. Copy the **pooled** connection string.
   - **Google Cloud:** one project with:
     - an OAuth consent screen (External, with your Gmail as a test user)
     - an OAuth client (Web) with redirect URI `http://localhost:3000/api/auth/callback/google`
     - billing turned on, with a budget alert
     - **Places API (New)**, **Routes API** and **Maps JavaScript API** enabled
     - two API keys: a server key restricted to Places API (New) and Routes API, and a browser key restricted to Maps JavaScript API and your referrers
     - a Map ID
2. **Configure:**
   ```bash
   cp .env.example .env.local   # fill in everything except DATABASE_URL
   neon auth                    # once, if the Neon CLI isn't signed in
   neon link --org-id <org> --project-id <project> --branch production --no-config
   ```
   `neon link` adds `DATABASE_URL` (pooled, used by the app) and `DATABASE_URL_UNPOOLED` (used for migrations) to `.env.local`. Next.js, drizzle-kit and `auth:generate` all read that one file.
   Put your own Google address in `ALLOWED_EMAILS`. Production blocks every sign-up while it's empty.
3. **Create the tables.** The first migration is already in `drizzle/0000_init.sql`:
   ```bash
   npm run db:migrate
   ```
   After later schema changes, run `npm run db:generate` first.
4. **Run it:** `npm run dev`, open http://localhost:3000, and sign in with Google. Then fill in **Profile** first: it shapes every plan.

## Commands

```bash
npm run dev            # dev server on :3000
npm run build
npm run lint
npm run typecheck      # next typegen && tsc --noEmit
npm run db:generate    # SQL migration from schema changes -> ./drizzle
npm run db:migrate     # apply migrations to Neon
npm run db:studio      # browse the database
npm run auth:generate  # regenerate Better Auth tables after changing auth config
```

## How it works

- **Generate** (`POST /api/trips/[id]/generate`): a streamed structured-output call returns typed JSON (days → activities, each with a Google Maps search query). Then `src/lib/places/enrich.ts` resolves each query with Places Text Search, and the result is saved. Progress streams to the browser as NDJSON.
- **Chat edits** (`POST /api/trips/[id]/chat`): Claude sees the itinerary with short refs (`a1`, `a2`, …) and returns a reply plus **edit operations** (add, update, move, remove, update day, swap days). `src/lib/trips/apply-ops.ts` applies them without side effects. The pre-edit snapshot is saved to `trip_versions`, so **Undo** restores it.
- **Costs:** each Claude call logs a `[claude] … in=… out=…` line in the server console. Expect a few cents to roughly $0.25 per generation or edit.

## Planned next

Google Calendar sync (activities already have a `calendar_event_id` column), booking import from PDFs and screenshots, budget with currency conversion, per-day weather, packing lists, and offline/PWA support.

> **Calendar gotcha:** while the OAuth app is in *Testing*, Google refresh tokens expire after 7 days. Switch it to *In production* when adding Calendar. For personal use it can stay unverified.
