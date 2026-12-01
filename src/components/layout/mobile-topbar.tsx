"use client";

import { LogOut, Menu, Plus, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { signOut } from "@/lib/auth/actions";

import { Logo } from "./logo";
import { SidebarNav } from "./sidebar-nav";

/** Below lg: a sticky top bar with a menu that drops the sidebar nav down as a panel. */
export function MobileTopbar() {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);

  return (
    <header className="sticky top-0 z-30 border-b bg-canvas/85 backdrop-blur lg:hidden print:hidden">
      <div className="flex h-(--topbar-h) items-center justify-between gap-2 px-(--page-gutter)">
        <Logo href="/trips" />
        <div className="flex items-center gap-1">
          <Link href="/trips/new" className="btn btn-ghost btn-icon" title="New trip" onClick={close}>
            <Plus className="size-4" aria-hidden />
            <span className="sr-only">New trip</span>
          </Link>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            aria-expanded={open}
            aria-controls="mobile-nav"
            onClick={() => setOpen((v) => !v)}
          >
            {open ? <X className="size-4" aria-hidden /> : <Menu className="size-4" aria-hidden />}
            <span className="sr-only">{open ? "Close menu" : "Open menu"}</span>
          </button>
        </div>
      </div>

      {open && (
        <div id="mobile-nav" className="border-t bg-canvas px-(--page-gutter) py-3 shadow-md">
          <SidebarNav onNavigate={close} />
          <div className="divider my-3" />
          <form action={signOut}>
            <button type="submit" className="nav-item w-full">
              <LogOut className="size-4" aria-hidden />
              Sign out
            </button>
          </form>
        </div>
      )}
    </header>
  );
}
