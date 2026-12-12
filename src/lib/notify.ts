// Client-side notices: in-app toasts (through a window event, shown by <Toaster />), system
// notifications while the tab is in the background, and a ✓ in the tab title. Client-safe.

export type ToastTone = "success" | "danger";

export type ToastDetail = {
  title: string;
  body?: string;
  tone: ToastTone;
  /** An app path ("/trips/…") for the toast's action link. */
  href?: string;
  action?: string;
};

export const TOAST_EVENT = "app:toast";

/** Sent by the generate panel when planning starts, so the app can say when it finishes. */
export const WATCH_TRIP_EVENT = "app:watch-trip";
export type WatchTripDetail = { id: string; name: string };

export function toast(detail: ToastDetail) {
  window.dispatchEvent(new CustomEvent<ToastDetail>(TOAST_EVENT, { detail }));
}

export function watchTrip(detail: WatchTripDetail) {
  window.dispatchEvent(new CustomEvent<WatchTripDetail>(WATCH_TRIP_EVENT, { detail }));
}

function canNotify(): boolean {
  return typeof window !== "undefined" && "Notification" in window;
}

/** Asks once for permission to show system notifications. Call it from a click or a send. */
export function askToNotify() {
  if (canNotify() && Notification.permission === "default") void Notification.requestPermission().catch(() => {});
}

/**
 * A system notification, only while this tab is in the background (on the page, the toast or
 * the checklist says it). Clicking it brings the tab forward and opens `url`.
 */
export function systemNotify(title: string, body: string, url: string, tag: string) {
  if (document.visibilityState !== "hidden") return;
  markTitle();
  if (!canNotify() || Notification.permission !== "granted") return;
  try {
    const notice = new Notification(title, { body, tag, icon: "/favicon.ico" });
    notice.onclick = () => {
      window.focus();
      if (window.location.pathname !== url) window.location.assign(url);
      notice.close();
    };
  } catch {
    // Some mobile browsers only allow notifications from a service worker; the toast still shows.
  }
}

const MARK = "✓ ";

/** Puts a ✓ before the tab title until the tab is looked at again. */
function markTitle() {
  if (document.title.startsWith(MARK)) return;
  document.title = MARK + document.title;
  const clear = () => {
    if (document.visibilityState !== "visible") return;
    if (document.title.startsWith(MARK)) document.title = document.title.slice(MARK.length);
    document.removeEventListener("visibilitychange", clear);
  };
  document.addEventListener("visibilitychange", clear);
}

const finishingKey = (tripId: string) => `finishing:${tripId}`;

/** Marks a trip whose plan just finished, so its page shows the finishing checklist. */
export function markFinishing(tripId: string) {
  try {
    sessionStorage.setItem(finishingKey(tripId), "1");
  } catch {
    // Private mode without storage: no checklist, nothing else changes.
  }
}

export function isFinishing(tripId: string): boolean {
  try {
    return sessionStorage.getItem(finishingKey(tripId)) === "1";
  } catch {
    return false;
  }
}

export function clearFinishing(tripId: string) {
  try {
    sessionStorage.removeItem(finishingKey(tripId));
  } catch {
    // Nothing to clear.
  }
}
