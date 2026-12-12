import { Sparkles } from "lucide-react";
import type { Metadata } from "next";
import { Suspense } from "react";

import { TripComposer } from "@/components/trip/trip-composer";
import { TripIdeas, TripIdeasSkeleton } from "@/components/trip/trip-ideas";
import type { Dictionary } from "@/i18n/dictionaries";
import { fmt } from "@/i18n/format";
import { Link } from "@/i18n/link";
import { getT } from "@/i18n/server";
import { requireUser } from "@/lib/auth/session";
import { localizeIdea, profileTags, rankIdeas, TRIP_IDEAS } from "@/lib/trips/ideas";
import { getProfile, listTripLinks } from "@/lib/trips/queries";
import { PROFILE_FIELDS, profileFilled, type TravelerProfile } from "@/lib/trips/types";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t.common.newTrip };
}

export default async function NewTripPage() {
  const { t } = await getT();
  return (
    // The ideas step aside once the conversation starts (the composer sets data-started).
    <div className="group/new container-page">
      <div className="mx-auto max-w-4xl space-y-8 sm:pt-4">
        <header>
          <h1 className="page-title">{t.newTrip.heading}</h1>
          <p className="page-subtitle">{t.newTrip.lead}</p>
        </header>
        <TripComposer
          profileNote={
            <Suspense fallback={<span className="skeleton block h-4 w-48 rounded-sm" />}>
              <ProfileNote />
            </Suspense>
          }
        />
        <div className="group-has-[[data-started]]/new:hidden">
          <Suspense fallback={<TripIdeasSkeleton />}>
            <Ideas />
          </Suspense>
        </div>
      </div>
    </div>
  );
}

async function Ideas() {
  const user = await requireUser("/trips/new");
  const [profile, trips, { t, locale }] = await Promise.all([getProfile(user.id), listTripLinks(user.id), getT()]);
  const tags = profileTags(`${profile.interests} ${profile.food}`);
  const ideas = rankIdeas(TRIP_IDEAS, {
    tags,
    destinations: trips.map((trip) => trip.destination),
    month: new Date().getUTCMonth() + 1,
  });
  const words = t.newTrip.ideas;
  const reason = tags.length
    ? fmt(words.fromProfile, {
        tags: tags
          .slice(0, 3)
          .map((tag) => words.tags[tag])
          .join(t.common.listSep),
      })
    : words.inSeason;
  // Only the page's language goes to the browser.
  return <TripIdeas ideas={ideas.map((idea) => localizeIdea(idea, locale))} reason={reason} />;
}

/** Fewer filled fields than this and the note asks for more instead of listing what's used. */
const FEW_FILLED = 7;

/** Beside the send button: what the planner takes from the profile, or a nudge to fill it in. */
async function ProfileNote() {
  const user = await requireUser("/trips/new");
  const [profile, { t }] = await Promise.all([getProfile(user.id), getT()]);
  const filled = profileFilled(profile);
  const icon = <Sparkles className="size-3.5 shrink-0" aria-hidden />;
  if (filled < FEW_FILLED) {
    return (
      <p className="flex items-start gap-1.5 text-xs text-fg-muted">
        <Sparkles className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        <span className="line-clamp-2">
          {fmt(t.newTrip.profileFew, { filled, total: PROFILE_FIELDS.length })}{" "}
          <Link href="/profile" className="link font-semibold whitespace-nowrap">
            {t.newTrip.fillIn}
          </Link>
        </span>
      </p>
    );
  }
  return (
    <p className="flex items-center gap-1.5 text-xs text-fg-muted">
      {icon}
      <span className="truncate">
        {fmt(t.newTrip.profileUsed, { used: usedFromProfile(profile, t) })} ·{" "}
        <Link href="/profile" className="link font-semibold">
          {t.newTrip.edit}
        </Link>
      </span>
    </p>
  );
}

function usedFromProfile(profile: TravelerProfile, t: Dictionary): string {
  const parts = [t.newTrip.paceUsed[profile.pace], `${profile.dayStart}–${profile.dayEnd}`];
  if (profile.interests.trim()) parts.push(t.newTrip.interestsUsed);
  else if (profile.food.trim()) parts.push(t.newTrip.foodUsed);
  return parts.join(t.common.listSep);
}
