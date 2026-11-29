import { Compass } from "lucide-react";
import Link from "next/link";

/** The app's mark: a compass in a lavender tile. Also used as the assistant's avatar. */
export function LogoMark({ className = "size-8" }: { className?: string }) {
  return (
    <span className={`flex shrink-0 items-center justify-center rounded-xl bg-accent text-accent-fg ${className}`}>
      <Compass className="size-[55%]" strokeWidth={2.25} aria-hidden />
    </span>
  );
}

export function Logo({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="flex items-center gap-2.5 rounded-xl text-fg">
      <LogoMark />
      <span className="text-md font-bold tracking-tight">Travel Planner</span>
    </Link>
  );
}
