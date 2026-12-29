// The opening, told by scrolling. "Hello" in every language scatters into rings of
// light, the headline is written across them, and the page grows into place: first the
// start box, then the conversation beside it. It is left out when the visitor prefers
// less motion, when Vaani was installed as an app, and without WebGL.

import { lights } from "./light.js";

const $ = (id) => document.getElementById(id);
const between = (p, from, to) => Math.min(1, Math.max(0, (p - from) / (to - from)));
const gently = (x) => x * x * (3 - 2 * x);
const beside = matchMedia("(min-width: 901px) and (min-height: 501px)"); // the two boxes share one screen

// Where the page is complete.
export function pageTop() {
  const room = $("room");
  return room.offsetTop + (beside.matches ? room.offsetHeight - innerHeight : 0);
}

// Plays the story. `onPage` is called once, when the page behind it is first needed.
// Returns a function that ends the story at once.
export function tellStory(onPage) {
  const [story, scene, title, stage] = ["story", "scene", "storyTitle", "stage"].map($);
  const chat = document.querySelector("#page .chat");
  let draw = null;
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches && !matchMedia("(display-mode: standalone)").matches) {
    story.hidden = false;
    try {
      draw = lights($("storyCanvas"), {
        count: innerWidth > 900 ? 12000 : 5200,
        greetings: true,
        around: innerWidth > 900 ? 6500 : 3000,
        place: (w, h) => ({ wide: Math.min(w * 0.86, h * 0.98, 1500), x: 0, y: h * 0.05 }),
      });
    } catch {
      // No story, then. The page works without it.
    }
  }
  let told = false; // the page has been reached
  const reach = () => {
    if (told) return;
    told = true;
    onPage();
  };
  let ended = false;
  const end = () => {
    if (ended) return;
    ended = true;
    story.hidden = true;
    document.body.classList.remove("telling", "past");
    for (const box of [stage, chat]) box.style.transform = "";
    scrollTo(0, 0);
    reach();
  };
  if (!draw) {
    end();
    return end;
  }

  const header = document.querySelector("#page header");
  const measure = () => document.body.style.setProperty("--top", `${header.offsetHeight}px`);
  measure();
  addEventListener("resize", measure);
  document.body.classList.add("telling");
  $("storyCanvas").addEventListener("webglcontextlost", end);
  let pointer = null;
  scene.addEventListener("pointermove", (event) => { pointer = { x: event.clientX, y: event.clientY }; });
  scene.addEventListener("pointerleave", () => { pointer = null; });
  // Someone using the keyboard must see what they have reached.
  chat.addEventListener("focusin", () => { if (!ended && scrollY < pageTop() && beside.matches) scrollTo(0, pageTop()); });

  // The boxes grow as they come up the screen.
  const grow = (box, amount) => {
    const x = gently(amount);
    box.style.transform = x < 1 ? `scale(${0.8 + 0.2 * x})` : "";
  };
  const room = $("room");
  let at = null; // where the page seems to be: it follows the scroll softly
  let last = 0;
  const frame = (now) => {
    if (ended) return;
    requestAnimationFrame(frame);
    at ??= scrollY;
    at += (scrollY - at) * (1 - Math.exp(-(now - last) / 85));
    if (Math.abs(scrollY - at) < 0.4) at = scrollY;
    last = now;
    const p = between(at, 0, story.offsetHeight - scene.offsetHeight);
    const covered = p < 0.995;
    document.body.classList.toggle("past", !covered);
    scene.style.visibility = covered ? "" : "hidden";
    if (p > 0.66) reach();

    if (beside.matches) {
      grow(stage, between(p, 0.74, 1));
      chat.style.transform = "";
      room.style.setProperty("--open", gently(between(at, room.offsetTop + innerHeight * 0.12, room.offsetTop + (room.offsetHeight - innerHeight) * 0.8)).toFixed(4));
    } else {
      for (const box of [stage, chat]) grow(box, between(innerHeight - box.getBoundingClientRect().top, 0, innerHeight * 0.6));
    }

    if (!covered) return;
    scene.style.opacity = 1 - between(p, 0.8, 0.98);
    scene.inert = p > 0.76;
    title.style.setProperty("--first", between(p, 0.34, 0.47).toFixed(3));
    title.style.setProperty("--second", between(p, 0.44, 0.58).toFixed(3));
    title.style.opacity = 1 - between(p, 0.72, 0.84);
    title.style.transform = `translateY(${(-26 * gently(between(p, 0.68, 0.9))).toFixed(2)}vh) scale(${(0.94 + between(p, 0.34, 0.84) * 0.1).toFixed(4)})`;
    $("cue").style.opacity = 1 - between(p, 0.14, 0.24);
    scene.style.setProperty("--warm", 1 - between(p, 0.3, 0.5));
    draw(now, p, pointer);
  };
  requestAnimationFrame(frame);
  return end;
}
