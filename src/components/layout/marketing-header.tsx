import { getT } from "@/i18n/server";
import { Link } from "@/i18n/link";

import { LanguageSwitcher } from "./language-switcher";
import { Logo } from "./logo";
import { ThemeToggle } from "./theme-toggle";

/** Header for public pages (landing, sign-in). Static: no session read. */
export async function MarketingHeader() {
  const { t } = await getT();
  return (
    <header className="sticky top-0 z-30 bg-canvas/85 backdrop-blur">
      <div className="container-page flex h-(--topbar-h) items-center justify-between">
        <Logo />
        <div className="flex items-center gap-2">
          <LanguageSwitcher />
          <ThemeToggle />
          <Link href="/trips" className="btn btn-secondary btn-sm">
            {t.shell.openApp}
          </Link>
        </div>
      </div>
    </header>
  );
}
