import type { Metadata } from "next";
import { Suspense } from "react";

import { UsageCard } from "@/components/layout/usage-meter";
import { getT } from "@/i18n/server";
import { requireUser } from "@/lib/auth/session";
import { getProfile } from "@/lib/trips/queries";

import { ProfileForm } from "./profile-form";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t.profile.title };
}

export default function ProfilePage() {
  return (
    <div className="container-page">
      <Suspense fallback={<ProfileSkeleton />}>
        <LoadedProfileForm />
      </Suspense>
      <div className="lg:ml-[calc(18rem+1rem)]">
        <UsageCard />
      </div>
    </div>
  );
}

async function LoadedProfileForm() {
  const user = await requireUser("/profile");
  const profile = await getProfile(user.id);
  return <ProfileForm profile={profile} user={{ name: user.name, email: user.email, image: user.image }} />;
}

function ProfileSkeleton() {
  return (
    <div aria-hidden>
      <div className="skeleton h-8 w-56" />
      <div className="skeleton mt-2 mb-6 h-4 w-96 max-w-full" />
      <div className="grid gap-4 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <div className="skeleton h-64 rounded-xl" />
        <div className="skeleton h-[32rem] rounded-xl" />
      </div>
    </div>
  );
}
