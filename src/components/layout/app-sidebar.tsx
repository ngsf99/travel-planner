/* eslint-disable @next/next/no-img-element -- Google avatar URLs vary; no need for the image optimizer here */

import { LogOut } from "lucide-react";
import { Suspense } from "react";

import { signOut } from "@/lib/auth/actions";
import { getSession } from "@/lib/auth/session";

import { Logo } from "./logo";
import { SidebarNav } from "./sidebar-nav";

/** Desktop sidebar. Static shell; only the user block reads the session (inside Suspense). */
export function AppSidebar() {
  return (
    <aside className="sticky top-0 hidden h-dvh flex-col border-r bg-canvas lg:flex print:hidden">
      <div className="flex h-(--topbar-h) items-center px-5">
        <Logo href="/trips" />
      </div>
      <div className="flex-1 overflow-y-auto px-3 py-3">
        <SidebarNav />
      </div>
      <div className="p-3">
        <Suspense fallback={<div className="skeleton h-14 rounded-2xl" />}>
          <SidebarUser />
        </Suspense>
      </div>
    </aside>
  );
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
    <div className="flex items-center gap-2.5 rounded-2xl border bg-surface p-2.5 shadow-xs">
      {user?.image ? (
        <img src={user.image} alt="" referrerPolicy="no-referrer" className="size-8 rounded-full bg-surface-muted" />
      ) : (
        <span className="flex size-8 items-center justify-center rounded-full bg-accent-soft text-xs font-semibold text-accent-soft-fg">
          {initials}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold">{user?.name ?? "Signed out"}</p>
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
