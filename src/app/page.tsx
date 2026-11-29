import { ArrowRight, Map, MessageSquareText, Sparkles, Undo2 } from "lucide-react";
import Link from "next/link";

import { LogoMark } from "@/components/layout/logo";
import { MarketingHeader } from "@/components/layout/marketing-header";

const features = [
  {
    icon: Sparkles,
    title: "Just describe it",
    body: "Say it like you'd tell a friend. If something important is missing, you get one quick question.",
  },
  {
    icon: Map,
    title: "Real places, on a map",
    body: "Every stop is matched to a real venue with hours and ratings, grouped by neighborhood.",
  },
  {
    icon: MessageSquareText,
    title: "Refine by chatting",
    body: "Ask for a slower morning or a better dinner. Changes land in the plan, not in a wall of text.",
  },
  {
    icon: Undo2,
    title: "Undo anything",
    body: "Every change is versioned, so trying an idea never costs you the plan you liked.",
  },
];

export default function Home() {
  return (
    <>
      <MarketingHeader />
      <main className="pb-20">
        <section className="container-page pt-4">
          <div className="hero-surface px-5 pt-16 pb-16 text-center sm:px-10 sm:pt-24 sm:pb-20">
            <span className="badge badge-accent">
              <Sparkles className="size-3.5" aria-hidden /> AI travel planner
            </span>
            <h1 className="mx-auto mt-6 max-w-3xl text-4xl sm:text-5xl">
              Tell it about your trip.{" "}
              <span className="bg-[linear-gradient(transparent_60%,var(--accent)_60%)] box-decoration-clone px-1">
                Get a real plan.
              </span>
            </h1>
            <p className="mx-auto mt-5 max-w-xl text-md text-fg-muted">
              A day-by-day itinerary with real places on a map, shaped around how you like to travel. Then refine it
              in chat.
            </p>

            <Link
              href="/trips/new"
              className="composer group mx-auto mt-10 flex max-w-2xl flex-col gap-3 p-3 text-left sm:flex-row sm:items-end"
            >
              <span className="flex flex-1 items-start gap-3 px-1 py-1">
                <LogoMark className="size-8 rounded-full" />
                <span className="pt-1 text-md text-fg-subtle">
                  A slow week in Kyoto in April. We love temples, tea and tiny restaurants…
                </span>
              </span>
              <span className="btn btn-primary self-end group-hover:bg-accent-hover">
                Start planning <ArrowRight className="size-4" aria-hidden />
              </span>
            </Link>
          </div>
        </section>

        <section className="container-page mt-20">
          <h2 className="text-center text-2xl sm:text-3xl">Planning that keeps up with you</h2>
          <ul className="grid-cards mt-10">
            {features.map(({ icon: Icon, title, body }) => (
              <li key={title} className="card card-body">
                <span className="flex size-10 items-center justify-center rounded-xl bg-accent-soft text-accent-soft-fg">
                  <Icon className="size-5" aria-hidden />
                </span>
                <h3 className="mt-4 text-md">{title}</h3>
                <p className="mt-1.5 text-fg-muted">{body}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="container-page mt-20">
          <div className="mx-auto max-w-4xl">
            <h2 className="text-center text-2xl sm:text-3xl">Your itinerary and map, side by side</h2>
            <div className="mt-10">
              <ProductPreview />
            </div>
          </div>
        </section>
      </main>
    </>
  );
}

/** Decorative product mock built from the same primitives the app uses. */
function ProductPreview() {
  const rows = [
    { time: "07:00", title: "Shrine walk at sunrise", cat: "Sight", tone: "bg-cat-sight-soft text-cat-sight", n: 1 },
    { time: "09:00", title: "Espresso and pastries", cat: "Food", tone: "bg-cat-food-soft text-cat-food", n: 2 },
    { time: "12:00", title: "Market lunch crawl", cat: "Food", tone: "bg-cat-food-soft text-cat-food", n: 3 },
    { time: "15:00", title: "Zen garden, quiet hour", cat: "Sight", tone: "bg-cat-sight-soft text-cat-sight", n: 4 },
  ];
  return (
    <div aria-hidden className="card grid overflow-hidden rounded-2xl shadow-lg sm:grid-cols-[1.1fr_1fr]">
      <div className="border-b sm:border-r sm:border-b-0">
        <div className="card-header">
          <div>
            <p className="text-xs text-fg-subtle">Day 1 · Fri</p>
            <p className="font-bold">Gates and gardens</p>
          </div>
          <span className="badge">4 stops</span>
        </div>
        <ul className="divide-y">
          {rows.map((row) => (
            <li key={row.n} className="flex items-center gap-3 px-5 py-3.5">
              <span className="w-10 text-xs font-semibold text-fg-subtle tabular-nums">{row.time}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{row.title}</p>
                <span className={`badge mt-1 h-5 ${row.tone}`}>{row.cat}</span>
              </div>
              <span className="flex size-6 items-center justify-center rounded-full bg-fg text-xs font-bold text-surface">
                {row.n}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <div className="relative min-h-64 bg-surface-muted">
        <svg viewBox="0 0 200 200" className="absolute inset-0 size-full text-border-strong" preserveAspectRatio="none">
          <path d="M0 140 C 50 120, 80 160, 200 110" fill="none" stroke="currentColor" strokeWidth="6" />
          <path d="M60 0 C 70 60, 40 120, 90 200" fill="none" stroke="currentColor" strokeWidth="3" />
          <path d="M0 60 L 200 80" fill="none" stroke="currentColor" strokeWidth="2" />
          <path d="M150 0 L 130 200" fill="none" stroke="currentColor" strokeWidth="2" />
        </svg>
        {[
          ["58%", "70%"],
          ["48%", "58%"],
          ["34%", "36%"],
          ["70%", "28%"],
        ].map(([left, top], i) => (
          <span
            key={i}
            style={{ left, top }}
            className={`absolute flex size-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-surface text-xs font-bold shadow-md ${
              i === 0 ? "bg-accent text-accent-fg" : "bg-fg text-surface"
            }`}
          >
            {i + 1}
          </span>
        ))}
      </div>
    </div>
  );
}
