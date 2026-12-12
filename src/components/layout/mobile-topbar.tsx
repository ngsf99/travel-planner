"use client";

import { LogOut, Menu, Plus, X } from "lucide-react";
import { useState } from "react";

import { useT } from "@/i18n/client";
import { Link } from "@/i18n/link";
import { signOut } from "@/lib/auth/actions";

import { LanguageSwitcher } from "./language-switcher";
import { Logo } from "./logo";
import { ThemeToggle } from "./theme-toggle";
import { UsageRailCard } from "./usage-meter";

/**
 * Below lg: a sticky top bar with a menu that drops the rail's navigation down as a panel.
 * `nav` is rendered on the server (it lists the traveler's trips), so the panel closes
 * itself when a link inside it is followed.
 */
export function MobileTopbar({ nav }: { nav: React.ReactNode }) {
  const { t } = useT();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  return (
    <header className="sticky top-0 z-30 bg-canvas/85 backdrop-blur lg:hidden print:hidden">
      <div className="flex h-(--topbar-h) items-center justify-between gap-2 px-(--page-gutter)">
        <Logo href="/trips" />
        <div className="flex items-center gap-1">
          <LanguageSwitcher />
          <ThemeToggle />
          <Link href="/trips/new" className="btn btn-soft btn-icon" title={t.common.newTrip} onClick={close}>
            <Plus className="size-4" aria-hidden />
            <span className="sr-only">{t.common.newTrip}</span>
          </Link>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            aria-expanded={open}
            aria-controls="mobile-nav"
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X className="size-4" aria-hidden /> : <Menu className="size-4" aria-hidden />}
            <span className="sr-only">{open ? t.shell.closeMenu : t.shell.openMenu}</span>
          </button>
        </div>
      </div>

      {open && (
        <div
          id="mobile-nav"
          className="max-h-[calc(100dvh-var(--topbar-h))] overflow-y-auto rounded-b-2xl bg-rail px-(--page-gutter) pt-2 pb-4 shadow-lg"
          onClick={(event) => {
            if ((event.target as HTMLElement).closest("a, [data-closes-menu]")) close();
          }}
        >
          {nav}
          <div className="mt-4">
            <UsageRailCard />
          </div>
          <form action={signOut} className="mt-2">
            <button type="submit" className="nav-item w-full">
              <LogOut className="size-4" aria-hidden />
              {t.common.signOut}
            </button>
          </form>
        </div>
      )}
    </header>
  );
}
