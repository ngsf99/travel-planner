"use client";

import { LoaderCircle } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useState } from "react";

import { useLocalePath, useT } from "@/i18n/client";
import { authClient } from "@/lib/auth/client";
import { safeNext } from "@/lib/safe-next";

export function GoogleSignIn() {
  const { t } = useT();
  const href = useLocalePath();
  const searchParams = useSearchParams();
  const next = safeNext(searchParams.get("next"));
  const failed = searchParams.has("error");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function signIn() {
    setPending(true);
    setError(null);
    const { error } = await authClient.signIn.social({
      provider: "google",
      callbackURL: next,
      errorCallbackURL: href(`/sign-in?error=1&next=${encodeURIComponent(next)}`),
    });
    // On success the browser is already navigating to Google.
    if (error) {
      setError(error.message ?? t.signIn.startFailed);
      setPending(false);
    }
  }

  return (
    <div className="space-y-3">
      <button type="button" onClick={signIn} disabled={pending} className="btn btn-secondary btn-lg w-full">
        {pending ? <LoaderCircle className="size-4 animate-spin" aria-hidden /> : <GoogleMark />}
        {t.signIn.google}
      </button>
      {(error || failed) && (
        <p role="alert" className="text-sm text-danger">
          {error ?? t.signIn.notCompleted}
        </p>
      )}
    </div>
  );
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="size-4" aria-hidden>
      <path fill="#4285F4" d="M22.6 12.2c0-.8-.1-1.5-.2-2.2H12v4.2h5.9a5 5 0 0 1-2.2 3.3v2.7h3.6c2.1-1.9 3.3-4.8 3.3-8z" />
      <path fill="#34A853" d="M12 23c3 0 5.5-1 7.3-2.7l-3.6-2.8c-1 .7-2.2 1.1-3.7 1.1-2.9 0-5.3-1.9-6.2-4.5H2.1v2.8A11 11 0 0 0 12 23z" />
      <path fill="#FBBC05" d="M5.8 14.1a6.6 6.6 0 0 1 0-4.2V7.1H2.1a11 11 0 0 0 0 9.8l3.7-2.8z" />
      <path fill="#EA4335" d="M12 5.4c1.6 0 3.1.6 4.2 1.6l3.2-3.2A11 11 0 0 0 2.1 7.1l3.7 2.8C6.7 7.3 9.1 5.4 12 5.4z" />
    </svg>
  );
}
