import type { Metadata } from "next";
import { Suspense } from "react";

import { LogoMark } from "@/components/layout/logo";
import { MarketingHeader } from "@/components/layout/marketing-header";
import { getT } from "@/i18n/server";

import { GoogleSignIn } from "./google-sign-in";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t.signIn.title };
}

export default async function SignInPage() {
  const { t } = await getT();
  return (
    <>
      <MarketingHeader />
      <main className="container-page flex min-h-[calc(100dvh-var(--topbar-h))] items-center justify-center py-12">
        <div className="card w-full max-w-sm">
          <div className="card-body">
            <LogoMark className="size-11 rounded-2xl" />
            <h1 className="mt-5 text-xl">{t.signIn.heading}</h1>
            <p className="mt-1.5 text-fg-muted">{t.signIn.lead}</p>
            <div className="mt-6">
              <Suspense fallback={<div className="skeleton h-11" />}>
                <GoogleSignIn />
              </Suspense>
            </div>
          </div>
        </div>
      </main>
    </>
  );
}
