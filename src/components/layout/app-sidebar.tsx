/* eslint-disable @next/next/no-img-element -- Google avatar URLs vary; no need for the image optimizer here */

import { LogOut } from "lucide-react";
import { Suspense } from "react";

import { signOut } from "@/lib/auth/actions";
import { getSession } from "@/lib/auth/session";
import { listTripLinks } from "@/lib/trips/queries";

import { Logo } from "./logo";
import { SidebarNav } from "./sidebar-nav";
import { ThemeToggle } from "./theme-toggle";

/**
 * Desktop side rail: a slightly deeper tone than the page, no dividing line. Static shell;
 * the trip list and the user block read the session, so each sits inside Suspense.
 */
export function AppSidebar() {
  return (
    <aside className="sticky top-0 hidden h-dvh flex-col bg-rail lg:flex print:hidden">
      <div className="flex h-(--topbar-h) shrink-0 items-center px-4">
        <Logo href="/trips" />
      </div>
      <div className="flex-1 overflow-y-auto px-2 pt-1 pb-3">
        <RailNav />
      </div>
      <div className="flex flex-col gap-2 p-2">
        <ThemeToggle variant="row" />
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

async function NavWithTrips() {
  // Pages do the real gate (requireUser); signed out, the rail simply has no trips.
  const session = await getSession();
  const trips = session ? await listTripLinks(session.user.id) : [];
  return <SidebarNav trips={trips} />;
}

async function SidebarUser() {
  const session = await getSession();
  const user = session?.user;
  const initials = (user?.name ?? "?")
    .split(/\s+/)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <div className="flex items-center gap-2 rounded-md bg-surface p-1.5 pl-2 shadow-xs">
      {user?.image ? (
        <img src={user.image} alt="" referrerPolicy="no-referrer" className="size-7 rounded-full bg-surface-muted" />
      ) : (
        <span className="flex size-7 items-center justify-center rounded-full bg-accent-soft text-xs font-semibold text-accent-soft-fg">
          {initials}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm leading-4 font-semibold">{user?.name ?? "Signed out"}</p>
        <p className="truncate text-xs text-fg-subtle">{user?.email}</p>
      </div>
      <form action={signOut}>
        <button type="submit" className="btn btn-ghost btn-icon btn-sm" title="Sign out">
          <LogOut className="size-4" aria-hidden />
          <span className="sr-only">Sign out</span>
        </button>
      </form>
    </div>
  );
}
