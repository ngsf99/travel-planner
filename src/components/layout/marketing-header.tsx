import Link from "next/link";

import { Logo } from "./logo";

/** Header for public pages (landing, sign-in). Static: no session read. */
export function MarketingHeader() {
  return (
    <header className="sticky top-0 z-30 border-b bg-canvas/80 backdrop-blur">
      <div className="container-page flex h-(--topbar-h) items-center justify-between">
        <Logo />
        <Link href="/trips" className="btn btn-secondary btn-sm">
          Open app
        </Link>
      </div>
    </header>
  );
}
