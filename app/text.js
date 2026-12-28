// The page's own words, in the language the signer reads.

import { api } from "./api.js";

const [all, config, fixed] = await Promise.all([
  api("/data/ui.json"), api("/data/phrases.json"), api("/data/fixed.json"),
]);
const english = Object.fromEntries(
  [...config.phrases, ...config.answers, ...config.emergency].map(({ id, text }) => [id, text]),
);

export { config };
export let t = all["en-IN"];

export function useLanguage(code) {
  t = all[code] || all["en-IN"];
  document.documentElement.lang = code;
  for (const item of document.querySelectorAll("[data-t]")) item.textContent = t[item.dataset.t];
  for (const item of document.querySelectorAll("[data-t-hint]")) {
    item.placeholder = t[item.dataset.tHint];
    item.setAttribute("aria-label", t[item.dataset.tHint]);
  }
}

// A ready phrase in a language. It needs no internet.
export const phraseIn = (id, code) => fixed[english[id]]?.[code] ?? english[id];
export const phraseInEnglish = (id) => english[id];
