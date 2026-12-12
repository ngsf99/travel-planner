import { AppSidebar, QuickSwitcher, RailNav, TripWatching } from "@/components/layout/app-sidebar";
import { MobileTopbar } from "@/components/layout/mobile-topbar";
import { Toaster } from "@/components/layout/toaster";

// Console-style shell for signed-in pages: a side rail on desktop, a top bar below lg.
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[var(--sidebar-w)_minmax(0,1fr)] motion-safe:lg:transition-[grid-template-columns] motion-safe:lg:duration-200">
      <AppSidebar />
      <div className="flex min-w-0 flex-col">
        <MobileTopbar nav={<RailNav />} />
        <main className="flex-1 py-6 lg:py-8">{children}</main>
      </div>
      <QuickSwitcher />
      <TripWatching />
      <Toaster />
    </div>
  );
}
