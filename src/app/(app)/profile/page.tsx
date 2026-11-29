import type { Metadata } from "next";
import { Suspense } from "react";

import { requireUser } from "@/lib/auth/session";
import { getProfile } from "@/lib/trips/queries";

import { ProfileForm } from "./profile-form";

export const metadata: Metadata = { title: "Traveler profile" };

export default function ProfilePage() {
  return (
    <div className="container-narrow">
      <header className="page-header">
        <div>
          <h1 className="page-title">Traveler profile</h1>
          <p className="page-subtitle">
            Claude reads this before planning or changing any trip. Anything a specific trip says overrides it.
          </p>
        </div>
      </header>
      <Suspense fallback={<div className="skeleton h-96 rounded-lg" />}>
        <LoadedProfileForm />
      </Suspense>
    </div>
  );
}

async function LoadedProfileForm() {
  const user = await requireUser("/profile");
  const profile = await getProfile(user.id);
  return <ProfileForm profile={profile} />;
}
