/* eslint-disable @next/next/no-img-element -- Google avatar URLs vary; no need for the image optimizer here */

import { LogOut } from "lucide-react";
import { Suspense } from "react";

import { getT } from "@/i18n/server";
import { signOut } from "@/lib/auth/actions";
import { getSession } from "@/lib/auth/session";
import { listTripLinks } from "@/lib/trips/queries";

import { LanguageSwitcher } from "./language-switcher";
import { Logo } from "./logo";
import { QuickSwitch } from "./quick-switch";
import { RailToggle } from "./rail-toggle";
import { SidebarNav } from "./sidebar-nav";
import { ThemeToggle } from "./theme-toggle";
import { TripWatcher } from "./trip-watcher";
import { UsageRailCard } from "./usage-meter";

/**
 * Desktop side rail: a slightly deeper tone than the page, no dividing line. Static shell;
 * the trip list and the user block read the session, so each sits inside Suspense.
 */
export function AppSidebar() {
  return (
    <aside id="app-rail" className="app-rail sticky top-0 hidden h-dvh flex-col bg-rail lg:flex print:hidden">
      <div className="flex h-(--topbar-h) shrink-0 items-center justify-between gap-2 pr-2 pl-4 rail-mini:justify-center rail-mini:px-0">
        <div className="min-w-0 rail-mini:hidden">
          <Logo href="/trips" />
        </div>
        <RailToggle />
      </div>
      <div className="flex-1 overflow-x-hidden overflow-y-auto px-2 pt-1 pb-3">
        <RailNav />
      </div>
      <div className="flex flex-col gap-2 p-2">
        <UsageRailCard />
        <div className="flex flex-col gap-1">
          <LanguageSwitcher variant="row" />
          <ThemeToggle variant="row" />
        </div>
        <Suspense fallback={<div className="skeleton h-12" />}>
          <SidebarUser />
        </Suspense>
      </div>
    </aside>
  );
}

/** The navigation with the traveler's trips in it. Shared by the rail and the phone menu. */
export function RailNav() {
  return (
    <Suspense fallback={<SidebarNav trips={[]} />}>
      <NavWithTrips />
    </Suspense>
  );
}

/** Jump to a trip by name (⌘K). Mounted once in the app layout; the rail's search row opens it. */
export function QuickSwitcher() {
  return (
    <Suspense fallback={null}>
      <SwitcherWithTrips />
    </Suspense>
  );
}

/** Says when a trip finishes planning, on any signed-in page. Mounted once in the app layout. */
export function TripWatching() {
  return (
    <Suspense fallback={null}>
      <WatcherWithTrips />
    </Suspense>
  );
}

async function WatcherWithTrips() {
  const session = await getSession();
  if (!session) return null;
  return <TripWatcher trips={await listTripLinks(session.user.id)} />;
}

async function SwitcherWithTrips() {
  const session = await getSession();
  if (!session) return null;
  return <QuickSwitch trips={await listTripLinks(session.user.id)} />;
}

async function NavWithTrips() {
  // Pages do the real gate (requireUser); signed out, the rail simply has no trips.
  const session = await getSession();
  const trips = session ? await listTripLinks(session.user.id) : [];
  return <SidebarNav trips={trips} />;
}

async function SidebarUser() {
  const [session, { t }] = await Promise.all([getSession(), getT()]);
  const user = session?.user;
  const initials = (user?.name ?? "?")
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div
      title={user?.name ?? undefined}
      className="flex items-center gap-2 rounded-md bg-surface p-1.5 pl-2 shadow-xs rail-mini:justify-center rail-mini:bg-transparent rail-mini:p-1 rail-mini:shadow-none"
    >
      {user?.image ? (
        <img src={user.image} alt="" referrerPolicy="no-referrer" className="size-7 rounded-full bg-surface-muted" />
      ) : (
        <span className="flex size-7 items-center justify-center rounded-full bg-accent-soft text-xs font-semibold text-accent-soft-fg">
          {initials}
        </span>
      )}
      <div className="min-w-0 flex-1 rail-mini:hidden">
        <p className="truncate text-sm leading-4 font-semibold">{user?.name ?? t.shell.signedOut}</p>
        <p className="truncate text-xs text-fg-subtle">{user?.email}</p>
      </div>
      <form action={signOut} className="rail-mini:hidden">
        <button type="submit" className="btn btn-ghost btn-icon btn-sm" title={t.common.signOut}>
          <LogOut className="size-4" aria-hidden />
          <span className="sr-only">{t.common.signOut}</span>
        </button>
      </form>
    </div>
  );
}
