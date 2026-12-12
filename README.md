# Travel Planner

A personal AI travel planner. Describe a trip and Claude drafts a day-by-day itinerary at real venues. Each stop is resolved to a Google place and pinned on a map, and you refine the plan in chat. Every chat change can be undone. The app is in English and Japanese.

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
     - **Places API (New)**, **Routes API**, **Maps JavaScript API** and **Google Calendar API** enabled
     - on the consent screen's Data Access page, the scope `.../auth/calendar.app.created` (for "Add to Google Calendar")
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
   After later schema changes, run `npm run db:generate` first. After pulling new commits, run `npm run db:migrate` again to apply any new migrations.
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
- **Share and calendar (no AI):** **Share** in the trip header makes a read-only link (`/share/<token>`, no sign-in) for the people you travel with, and downloads the trip as an `.ics` file: every stop at its local time, plus the book-ahead deadlines ("Book 麺処京都五行 by 12 Mar") as reminders. The shared page has its own calendar link, which companions can download or subscribe to. **Add to Google Calendar** puts the trip straight into your Google Calendar as its own calendar (the first time, Google asks for permission to manage calendars the app creates, nothing else); press it again after changing the plan to update it.
- **Languages:** English (no URL prefix, `/trips`) and Japanese (`/ja/trips`). The language picker in the sidebar, the phone header and the profile page remembers your choice in a cookie; otherwise the browser's language decides. Each trip keeps the language it was planned in, and the AI writes that trip's plan, tips, cost notes, clothing advice and booking advice in it. Japan transit estimates carry Japanese line and station names. Google's own place names and addresses stay as Google returns them.
- **Costs:** each Claude call logs a `[claude] … in=… out=…` line in the server console. Expect a few cents to roughly $0.25 per generation or edit.

## Adding a language

1. Add its code to `LOCALES`, `LOCALE_NAMES` and `INTL_LOCALE` in `src/i18n/config.ts`, then run `npm run typecheck`: it lists every table that needs an entry (dictionaries, money and prompt tables).
2. Copy `src/i18n/dictionaries/en*.ts` to `<code>*.ts`, translate them and add the language to `index.ts`.
3. Add `src/lib/trips/ideas-<code>.ts` for the trip ideas (without it they stay English), and the language's writing rules to `WRITING` in `src/lib/ai/prompts.ts`.
4. Check the date formats in `src/lib/dates.ts`, and add a font and `:lang()` rules in `src/styles/base.css` if the script needs them.

No migration is needed: `trips.language` is a text column.

## Planned next

booking import from PDFs and screenshots, budget with currency conversion, per-day weather, packing lists, and offline/PWA support.

> **Calendar gotcha:** while the OAuth app is in *Testing*, Google refresh tokens expire after 7 days, so "Add to Google Calendar" asks you to connect again after a week. Switch the app to *In production* to stop that. For personal use it can stay unverified.
