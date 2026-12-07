// Light/dark theme. The choice lives in localStorage and on <html data-theme>, never on the
// server: reading a cookie in the root layout would make every page dynamic.

export type Theme = "light" | "dark";

export const THEME_KEY = "theme";

/** Browser chrome colour per theme: the page ground (`--canvas` in tokens.css). */
export const THEME_COLOR: Record<Theme, string> = { light: "#f2f2f4", dark: "#1f1f1f" };

/**
 * Runs inline in <head>, before first paint: the saved theme, or the system setting until the
 * traveler picks one. Keep it self-contained (it is sent as a string).
 */
export const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem("${THEME_KEY}");if(t!=="light"&&t!=="dark")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";document.documentElement.setAttribute("data-theme",t)}catch(e){}})()`;
