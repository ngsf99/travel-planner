"use client";

import { AlertTriangle, CircleCheck, X } from "lucide-react";
import { useEffect, useState } from "react";

import { useT } from "@/i18n/client";
import { Link } from "@/i18n/link";
import { TOAST_EVENT, type ToastDetail } from "@/lib/notify";

/** How long a toast stays before it goes on its own. */
const TOAST_MS = 10_000;
/** Most toasts shown at once; older ones give way. */
const MAX_TOASTS = 3;

type Item = ToastDetail & { id: number };

/** Shows the app's toasts (sent with toast() from lib/notify). Mounted once in the app layout. */
export function Toaster() {
  const { t } = useT();
  const [items, setItems] = useState<Item[]>([]);

  useEffect(() => {
    let next = 0;
    function onToast(event: Event) {
      const item = { ...(event as CustomEvent<ToastDetail>).detail, id: next++ };
      setItems((current) => [...current, item].slice(-MAX_TOASTS));
      window.setTimeout(() => setItems((current) => current.filter((i) => i.id !== item.id)), TOAST_MS);
    }
    window.addEventListener(TOAST_EVENT, onToast);
    return () => window.removeEventListener(TOAST_EVENT, onToast);
  }, []);

  const dismiss = (id: number) => setItems((current) => current.filter((i) => i.id !== id));

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-4 top-[calc(var(--topbar-h)+0.5rem)] z-50 flex flex-col items-center gap-2 lg:top-auto lg:right-6 lg:bottom-6 lg:left-auto lg:items-end print:hidden"
    >
      {items.map((item) => (
        <div
          key={item.id}
          role="status"
          className="card pointer-events-auto flex w-full max-w-sm items-start gap-3 p-3 pl-4 shadow-lg motion-safe:animate-[toast-in_180ms_ease-out]"
        >
          {item.tone === "success" ? (
            <CircleCheck className="mt-0.5 size-5 shrink-0 text-success" aria-hidden />
          ) : (
            <AlertTriangle className="mt-0.5 size-5 shrink-0 text-danger" aria-hidden />
          )}
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold">{item.title}</p>
            {item.body && <p className="mt-0.5 text-sm text-fg-muted">{item.body}</p>}
            {item.href && item.action && (
              <Link href={item.href} onClick={() => dismiss(item.id)} className="btn btn-secondary btn-sm mt-2">
                {item.action}
              </Link>
            )}
          </div>
          <button
            type="button"
            onClick={() => dismiss(item.id)}
            className="btn btn-ghost btn-icon btn-sm -mt-1 -mr-1"
            title={t.notify.dismiss}
          >
            <X className="size-4" aria-hidden />
            <span className="sr-only">{t.notify.dismiss}</span>
          </button>
        </div>
      ))}
    </div>
  );
}
