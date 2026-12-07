// How the trips page lays its trips out: cards (the default) or a list. Like the theme, the
// choice lives in localStorage and on <html data-trips-view>, so the page stays static: both
// layouts are rendered and CSS (the `trips-list:` variant) shows one.

export const TRIPS_VIEW_KEY = "trips-view";

/** Runs inline in <head> before first paint. Keep it self-contained. */
export const TRIPS_VIEW_SCRIPT = `(function(){try{if(localStorage.getItem("${TRIPS_VIEW_KEY}")==="list")document.documentElement.setAttribute("data-trips-view","list")}catch(e){}})()`;
