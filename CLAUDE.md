# CLAUDE.md

@AGENTS.md

## Stack

Next.js 16 (App Router, Turbopack, **Cache Components on**) · React 19 · TypeScript · Tailwind CSS v4 · Better Auth (Google only) · Drizzle ORM · Neon Postgres · `@anthropic-ai/sdk` · `@vis.gl/react-google-maps`. A personal AI travel planner; see README.md for setup.

Next.js 16 differs from older versions. Per AGENTS.md, check `node_modules/next/dist/docs/` before using a Next API you're unsure of.

## Commands

`npm run dev | build | lint | typecheck` (typecheck runs `next typegen` first). DB: `db:generate`, `db:migrate`, `db:push` (prototyping only), `db:studio`. `auth:generate` regenerates `src/db/schema/auth.ts`. No test runner yet.

## Environment

Everything lives in `.env.local`. `neon link` / `neon env pull` write `DATABASE_URL` (pooled; the app uses it), `DATABASE_URL_UNPOOLED` (drizzle-kit migrations) and `NEON_BRANCH` there. `drizzle.config.ts` loads `.env.local` via dotenv; `auth:generate` runs with `node --env-file-if-exists=.env.local`. The project is linked in `.neon` (gitignored). All vars are listed in `.env.example`. `src/db/index.ts` throws at import if `DATABASE_URL` is unset. The `(app)` layout imports auth, so every signed-in page, every API route and `next build` need it; the landing and sign-in pages don't.

## Architecture

- **Cache Components:** any component that reads the session, `params` or the DB must sit inside `<Suspense>`. Pages render a static shell plus an async inner component (see `src/app/(app)/trips/[id]/page.tsx`). Don't read the session in the root layout or `MarketingHeader`.
- **Auth:** `src/lib/auth/index.ts` (no `server-only`: the Better Auth CLI loads it). `src/lib/auth/session.ts` is the gate: `requireUser(returnTo)` for pages and actions, and `getUserId()` for route handlers (return 401). Call it in **every** protected page, action and route; `src/proxy.ts` only checks that a cookie exists. `ALLOWED_EMAILS` is enforced in a `databaseHooks.user.create.before` hook. `nextCookies()` stays last.
- **Data access:** `src/lib/trips/queries.ts` (server-only). Every read takes `userId` and checks ownership. `src/lib/trips/types.ts` is client-safe shared types.
- **Itinerary model:** `ItinerarySnapshot` (days → activities) is the unit of editing. `persist.ts#saveSnapshot` replaces a trip's `trip_days`/`activities` rows in one `db.batch` (Neon HTTP: no interactive transactions) and **keeps activity ids**. `apply-ops.ts` is pure (no I/O): it turns Claude output into snapshots and applies edit operations.
- **Claude:** `src/lib/ai/structured.ts#streamStructured` is the one call path: beta `messages.stream`, `betaZodOutputFormat`, `fallbacks: "default"` (server-side refusal fallback), an `effort` per call (`medium` for planning and edits, `low` for intake and clothing advice), top-level `cache_control`, usage logging, and stop-reason checks. Schemas live in `ai/schemas.ts` (no min/max constraints; optional text = empty string or null). System prompts in `ai/prompts.ts` must stay byte-stable for caching. Put variable content in messages.
- **New trips (intake):** `/trips/new` is a single chat-style prompt (`components/trip/trip-composer.tsx`), not a form. Each send calls the `planFromPrompt` server action with the whole conversation (up to 16 turns). It runs `ai/intake.ts#readTripRequest` (`TripRequestOutput`, `INTAKE_SYSTEM`), which either asks one follow-up with `quick_replies` (shown as chips) or returns a complete request. The action then checks the dates (future, at most 21 days), inserts a `draft` trip and redirects to it, and `GeneratePanel` starts planning on mount. The traveler's own words are kept in `trips.brief.notes`.
- **Weather (typical temperatures + what to wear):** averages, never forecasts. `WeatherCard` (top of the itinerary column) calls the `loadTripWeather` server action the first time a `ready` trip is opened; the result is saved in `trips.weather` (`TripWeather`) and reused. `toTripMeta` hides it if the trip's dates no longer match, so it is recomputed. `lib/weather/open-meteo.ts` averages daily highs and lows from Open-Meteo's historical API (free for non-commercial use, no key, CC BY 4.0, so the card credits Open-Meteo) over the trip dates widened to at least 7 days, for the last 10 years already in the archive: one request per year, 6 s timeout, one retry. The location is `mainArea()`, the stop with the most other stops within 3 km, not the map center (Madeira's center is on a 1,575 m peak). Then `ai/clothing.ts` asks Claude for `ClothingOutput` (summary, wear list, plan-specific tips, including stops with a different climate such as summits).
- **Places:** `src/lib/places/google.ts` (Text Search (New), `pageSize: 1`, field-masked; photo URLs via `/api/places/photo` so the server key stays private). `enrich.ts` resolves `placeQuery` → `placeId` for activities that don't have one yet. Changing an activity's `place_query` clears its `placeId`.
- **Streaming to the UI:** route handlers return NDJSON via `src/lib/ndjson.ts#ndjsonResponse`. The work continues if the client disconnects. The client reads it with `readNdjson`.
- **Generation claim:** the generate route moves `draft|failed` (or stale `generating`) → `generating` atomically, so double requests get 409.
- **Styling (design system):** a soft, rounded look: lavender accent, plum ink, pill controls. `src/app/globals.css` only imports `src/styles/{tokens,base,components}.css`.
  - `tokens.css`: semantic OKLCH colours as CSS variables, with light values in `:root` and dark values in a `prefers-color-scheme` block, exposed through `@theme inline`. Use `canvas`, `surface`, `surface-muted`, `border`, `border-strong`, `fg` (plum ink), `fg-muted`, `fg-subtle`, `accent` (lavender fill; put `text-accent-fg` on it), `accent-strong` (link text), `accent-soft`, `success`, `warning`, `danger` (each with `-soft`), and `cat-<category>` (each with `-soft`). `--hero-from`/`--hero-to` feed `hero-surface`. Tailwind's default palette is reset, so never use `bg-blue-500`-style classes and never add `dark:` classes. Also here: the type scale (`text-xs` 12, `sm` 13, `base` 15 for UI body, `md` 16, then `lg` 18 … `5xl` 58), radius (`md` 12 inputs, `lg` 16 inner panels, `xl` 20 cards, `2xl` 28 composer and hero), shadows, and layout vars (`--sidebar-w`, `--topbar-h`, `--content-max`, `--content-narrow`, `--page-gutter`).
  - `components.css`: `@utility` primitives:
    - layout: `container-page`, `container-narrow`, `page-header`, `page-title`, `page-subtitle`, `section-title`, `grid-cards`, `split-view`, `hero-surface` (lavender gradient panel)
    - surfaces: `card` (with `card-header`, `card-body`, `card-footer`), `panel-muted`, `divider`, `stat-label`, `stat-value`
    - buttons (all pills): `btn` plus `btn-primary` (lavender), `btn-dark` (ink), `btn-secondary` (outlined), `btn-soft` (tinted), `btn-ghost`, `btn-danger`, `btn-sm`, `btn-lg`, `btn-icon`
    - forms and links: `input`, `label`, `hint`, `composer` (the large rounded AI prompt box; wrap a `composer-input` textarea, which auto-grows with `field-sizing: content`), `link`, `link-muted`
    - badges: `badge` plus `badge-accent`, `badge-success`, `badge-warning`, `badge-danger`
    - controls: `chip` (`aria-pressed`), `segmented` with `segmented-item` (`aria-selected`, or a checked radio inside), `nav-item` (`aria-current`), `skeleton`. Selected chips, tabs and nav items become dark ink pills.
  - Active states come from ARIA attributes. Single-property Tailwind classes such as `text-lg` override the primitives.
  - Font: Figtree (`--font-figtree` from `next/font/google`), headings at weight 700. Use `tabular-nums` for times and numbers; there is no mono font.
  - Branding: our own compass `LogoMark` (also the assistant avatar) and our own copy. The look is inspired by soft AI-chat travel apps; don't copy any reference site's text, assets or logos.
- **App shell:** signed-in pages live in the `src/app/(app)/` route group. Its layout renders `AppSidebar` (desktop; the user block sits behind Suspense) and `MobileTopbar` (below `lg`). Public pages use `MarketingHeader`. `SidebarNav` reads `usePathname()` inside `<Suspense>`, which Cache Components requires on dynamic routes.
