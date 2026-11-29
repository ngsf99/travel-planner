import { AppSidebar } from "@/components/layout/app-sidebar";
import { MobileTopbar } from "@/components/layout/mobile-topbar";

// Dashboard shell for signed-in pages: sidebar on desktop, top bar below lg.
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[var(--sidebar-w)_minmax(0,1fr)]">
      <AppSidebar />
      <div className="flex min-w-0 flex-col">
        <MobileTopbar />
        <main className="flex-1 py-6 lg:py-8">{children}</main>
      </div>
    </div>
  );
}
