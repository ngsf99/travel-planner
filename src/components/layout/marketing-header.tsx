import Link from "next/link";

import { LanguageSwitcher } from "./language-switcher";
import { Logo } from "./logo";
import { ThemeToggle } from "./theme-toggle";

/** Header for public pages (landing, sign-in). Static: no session read. */
export function MarketingHeader() {
  return (
    <header className="sticky top-0 z-30 bg-canvas/85 backdrop-blur">
      <div className="container-page flex h-(--topbar-h) items-center justify-between">
        <Logo />
        <div className="flex items-center gap-2">
          <LanguageSwitcher />
          <ThemeToggle />
          <Link href="/trips" className="btn btn-secondary btn-sm">
            Open app
          </Link>
        </div>
      </div>
    </header>
  );
}
