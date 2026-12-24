// Pages someone chose to keep on this phone, so they open without internet. public/sw.js shows them.
// They live only in this browser and go when the person removes them or signs out.

export const SAVED = "seen-saved-pages";

export const canSave = () => typeof window !== "undefined" && "caches" in window && "serviceWorker" in navigator;

export async function forgetSavedPages() {
  if (canSave()) await caches.delete(SAVED);
}

/** The page as it is on screen now, as one file with its own styles and no buttons or scripts. */
export function snapshot(title: string, savedOn: string) {
  const main = document.querySelector("main")!.cloneNode(true) as HTMLElement;
  main.querySelectorAll("script, details, .no-print").forEach((el) => el.remove());
  const note = Object.assign(document.createElement("p"), { className: "note", textContent: `Saved on this phone on ${savedOn}. Anything added since then is not here.` });
  main.append(note);
  const css = [...document.styleSheets].flatMap((s) => {
    try { return [...s.cssRules].filter((r) => !(r instanceof CSSFontFaceRule)).map((r) => r.cssText); } catch { return []; }
  }).join("\n").replace(/<\//g, "<\\/");
  const name = Object.assign(document.createElement("title"), { textContent: title });
  const { lang, dir } = document.documentElement;
  return `<!doctype html><html lang="${lang || "en"}"${dir ? ` dir="${dir}"` : ""}><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">${name.outerHTML}<style>${css}</style><body>${main.outerHTML}</body></html>`;
}
