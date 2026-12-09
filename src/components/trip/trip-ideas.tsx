"use client";

import {
  ArrowRight,
  Building2,
  Coffee,
  Landmark,
  type LucideIcon,
  Mountain,
  Snowflake,
  Sparkles,
  Sun,
  TrainFront,
  TreePalm,
  UtensilsCrossed,
  Waves,
  Wine,
} from "lucide-react";
import Image from "next/image";
import { useState } from "react";

import { IDEA_EVENT, IDEA_LENGTHS, type IdeaIcon, type IdeaLength, ideaPhoto, type TripIdea } from "@/lib/trips/ideas";

const ICONS: Record<IdeaIcon, LucideIcon> = {
  landmark: Landmark,
  mountain: Mountain,
  waves: Waves,
  food: UtensilsCrossed,
  coffee: Coffee,
  wine: Wine,
  train: TrainFront,
  city: Building2,
  palm: TreePalm,
  snow: Snowflake,
  sun: Sun,
};

const TONES: Record<TripIdea["tone"], string> = {
  cool: "grad-cool",
  warm: "grad-warm",
  fresh: "grad-fresh",
};

const SHOWN = 8;

const ASK_FOR_IDEAS = "Somewhere warm in March, under €1,500 for two. Suggest three places first.";

const pickIdea = (prompt: string) => window.dispatchEvent(new CustomEvent(IDEA_EVENT, { detail: prompt }));

/** Idea cards under the prompt. Picking one puts its prompt in the box to edit; nothing is sent. */
export function TripIdeas({ ideas, reason }: { ideas: TripIdea[]; reason: string }) {
  const [length, setLength] = useState<IdeaLength | null>(null);
  const shown = ideas.filter((idea) => !length || idea.length === length).slice(0, SHOWN);

  return (
    <section aria-labelledby="ideas-title" className="space-y-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 id="ideas-title" className="section-title">
          Ideas for you
        </h2>
        <p className="text-sm text-fg-subtle">{reason}</p>
        <div role="radiogroup" aria-label="Trip length" className="segmented ml-auto">
          {[{ value: null, label: "Any length" }, ...IDEA_LENGTHS].map(({ value, label }) => (
            <button
              key={label}
              type="button"
              role="radio"
              aria-checked={length === value}
              onClick={() => setLength(value)}
              className="segmented-item rounded-full px-3 py-1.5 text-sm"
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {shown.map((idea) => {
          const Icon = ICONS[idea.icon];
          return (
            <li key={idea.id} className="flex">
              <button
                type="button"
                onClick={() => pickIdea(idea.prompt)}
                className="group card flex w-full flex-col overflow-hidden text-left transition duration-200 ease-out hover:-translate-y-1 hover:shadow-lg focus-visible:-translate-y-1 focus-visible:shadow-lg active:translate-y-0 active:scale-[0.98] active:shadow-sm"
              >
                <span className="relative block h-28 w-full overflow-hidden">
                  {/* The photo zooms a little on hover, inside its frame; the gradient shows while it loads. */}
                  <span
                    className={`${TONES[idea.tone]} absolute inset-0 transition-transform duration-500 ease-out group-hover:scale-110 group-focus-visible:scale-110`}
                    aria-hidden
                  >
                    <Image
                      src={ideaPhoto(idea)}
                      alt=""
                      fill
                      sizes="(min-width: 1024px) 14rem, 50vw"
                      className="object-cover"
                    />
                  </span>
                  {/* Darkens the bottom so the place name reads on any photo. */}
                  <span
                    className="absolute inset-0 bg-linear-to-t from-black/65 via-black/10 to-black/20"
                    aria-hidden
                  />
                  <span className="relative flex h-full flex-col justify-between p-3 text-white">
                    <span className="flex items-start justify-between">
                      <Icon className="size-5 drop-shadow" aria-hidden />
                      <span className="inline-flex translate-y-1 items-center gap-1 rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-(--on-grad) opacity-0 transition duration-200 group-hover:translate-y-0 group-hover:opacity-100 group-focus-visible:translate-y-0 group-focus-visible:opacity-100">
                        Use idea
                        <ArrowRight className="size-3.5" aria-hidden />
                      </span>
                    </span>
                    <span className="text-lg leading-tight font-bold drop-shadow">{idea.place}</span>
                  </span>
                </span>
                <span className="flex flex-1 flex-col gap-0.5 p-3.5">
                  <span className="text-xs text-fg-subtle">{idea.country}</span>
                  <span className="font-semibold">{idea.title}</span>
                  <span className="text-sm text-fg-muted">{idea.line}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>

      <div className="panel-muted flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg px-4 py-3">
        <p className="flex min-w-0 flex-1 items-start gap-2 text-sm text-fg-muted">
          <Sparkles className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            Don&apos;t know where yet? Describe what you want, like “somewhere warm in March”, and I&apos;ll suggest
            three places to pick from.
          </span>
        </p>
        {/* Puts the example in the box to send as it is or change. */}
        <button type="button" className="btn btn-secondary btn-sm shrink-0" onClick={() => pickIdea(ASK_FOR_IDEAS)}>
          Ask for suggestions
          <ArrowRight className="size-3.5" aria-hidden />
        </button>
      </div>
    </section>
  );
}

export function TripIdeasSkeleton() {
  return (
    <div className="space-y-4" aria-hidden>
      <div className="skeleton h-7 w-48 rounded-md" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="skeleton h-48 rounded-xl" />
        ))}
      </div>
    </div>
  );
}
