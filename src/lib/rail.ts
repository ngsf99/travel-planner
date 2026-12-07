// The desktop side rail can shrink to icons. Like the theme, the choice lives in localStorage
// and on <html data-rail>, never on the server, so pages stay static.

export const RAIL_KEY = "rail";

/** Runs inline in <head> before first paint, next to the theme script. Keep it self-contained. */
export const RAIL_SCRIPT = `(function(){try{if(localStorage.getItem("${RAIL_KEY}")==="collapsed")document.documentElement.setAttribute("data-rail","collapsed")}catch(e){}})()`;

/** Asks the quick switcher (mounted once in the app layout) to open. */
export const QUICK_SWITCH_EVENT = "quick-switch:open";
