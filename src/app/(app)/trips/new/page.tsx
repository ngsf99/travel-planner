import type { Metadata } from "next";

import { TripComposer } from "@/components/trip/trip-composer";

export const metadata: Metadata = { title: "New trip" };

export default function NewTripPage() {
  return (
    <div className="container-page">
      <div className="hero-surface px-4 pt-10 pb-12 sm:px-8 sm:pt-14 sm:pb-16">
        <div className="mx-auto max-w-2xl">
          <h1 className="text-center text-3xl sm:text-4xl">Where to next?</h1>
          <p className="mx-auto mt-3 max-w-md text-center text-fg-muted">
            Describe the trip in your own words. I&apos;ll ask if anything important is missing, then plan it day by
            day.
          </p>
          <div className="mt-8">
            <TripComposer />
          </div>
        </div>
      </div>
    </div>
  );
}
