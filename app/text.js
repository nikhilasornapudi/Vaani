// The page's own words, in the language the signer reads.

import { need } from "./api.js";

const [all, config, fixed] = await Promise.all([
  need("/data/ui.json"), need("/data/phrases.json"), need("/data/fixed.json"),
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
// Signed words in a language, for when the server can't be reached. They are not
// joined into a sentence, but the other person can still read them.
export async function wordsIn(ids, vocabulary, code) {
  const voices = code === "en-IN" ? {} : await need("/data/word_voices.json").catch(() => ({}));
  const lines = ids.map((id) => {
    const word = vocabulary[id];
    const line = word[0].toUpperCase() + word.slice(1) + (/[?.]$/.test(word) ? "" : ".");
    return fixed[line]?.[code] ?? voices[id]?.[code] ?? line;
  });
  return lines.length === 1 ? lines[0] : lines.map((line) => line.replace(/[.\u0964]$/, "")).join(" · ");
}

export const phraseInEnglish = (id) => english[id];
