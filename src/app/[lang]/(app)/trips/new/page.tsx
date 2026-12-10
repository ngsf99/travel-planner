import { Sparkles } from "lucide-react";
import type { Metadata } from "next";
import { Link } from "@/i18n/link";
import { Suspense } from "react";

import { TripComposer } from "@/components/trip/trip-composer";
import { TripIdeas, TripIdeasSkeleton } from "@/components/trip/trip-ideas";
import { requireUser } from "@/lib/auth/session";
import { profileTags, rankIdeas, TAG_LABELS, TRIP_IDEAS } from "@/lib/trips/ideas";
import { getProfile, listTripLinks } from "@/lib/trips/queries";
import { PROFILE_FIELDS, profileFilled, type TravelerProfile } from "@/lib/trips/types";

export const metadata: Metadata = { title: "New trip" };

export default function NewTripPage() {
  return (
    // The ideas step aside once the conversation starts (the composer sets data-started).
    <div className="group/new container-page">
      <div className="mx-auto max-w-4xl space-y-8 sm:pt-4">
        <header>
          <h1 className="page-title">Where to next?</h1>
          <p className="page-subtitle">
            Describe it in your own words, or start from an idea and change anything. I&apos;ll ask if something
            important is missing, then plan it day by day.
          </p>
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
  const [profile, trips] = await Promise.all([getProfile(user.id), listTripLinks(user.id)]);
  const tags = profileTags(`${profile.interests} ${profile.food}`);
  const ideas = rankIdeas(TRIP_IDEAS, {
    tags,
    destinations: trips.map((t) => t.destination),
    month: new Date().getUTCMonth() + 1,
  });
  const reason = tags.length
    ? `From your profile: ${tags
        .slice(0, 3)
        .map((t) => TAG_LABELS[t])
        .join(", ")}`
    : "Good in the coming months";
  return <TripIdeas ideas={ideas} reason={reason} />;
}

/** Fewer filled fields than this and the note asks for more instead of listing what's used. */
const FEW_FILLED = 7;

/** Beside the send button: what the planner takes from the profile, or a nudge to fill it in. */
async function ProfileNote() {
  const user = await requireUser("/trips/new");
  const profile = await getProfile(user.id);
  const filled = profileFilled(profile);
  const icon = <Sparkles className="size-3.5 shrink-0" aria-hidden />;
  if (filled < FEW_FILLED) {
    return (
      <p className="flex items-start gap-1.5 text-xs text-fg-muted">
        <Sparkles className="mt-0.5 size-3.5 shrink-0" aria-hidden />
        <span className="line-clamp-2">
          Your profile is {filled} of {PROFILE_FIELDS.length} filled. The more you fill in, the better your plans fit
          you.{" "}
          <Link href="/profile" className="link font-semibold whitespace-nowrap">
            Fill it in
          </Link>
        </span>
      </p>
    );
  }
  return (
    <p className="flex items-center gap-1.5 text-xs text-fg-muted">
      {icon}
      <span className="truncate">
        Planned around your profile: {usedFromProfile(profile)} ·{" "}
        <Link href="/profile" className="link font-semibold">
          Edit
        </Link>
      </span>
    </p>
  );
}

function usedFromProfile(profile: TravelerProfile): string {
  const parts = [`${profile.pace} pace`, `${profile.dayStart}–${profile.dayEnd}`];
  if (profile.interests.trim()) parts.push("your interests");
  else if (profile.food.trim()) parts.push("your food");
  return parts.join(", ");
}
