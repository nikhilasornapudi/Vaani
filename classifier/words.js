// Reads ISL words with the model from the Ishara project (vendor/ishara, MIT license).
//
// Each sign is read by itself, from the hands starting to move until they rest,
// so the sign before it cannot leak in. The model is asked while the sign is
// still going on, and once more when it ends.

import { nothingToRead } from "./vendor/ishara/isl.js";

const KEEP_MS = 9000;
const WINDOW_MS = 3000; // the longest stretch read at once while signing
const FIRST_MS = 700; // the shortest sign worth reading
const EVERY_MS = 120;
// These were measured on 240 INCLUDE clips that the model was not trained on.
const SURE = 0.8; // needed twice in a row while signing
const SURE_AT_END = 0.4; // enough for the whole sign
const LIKELY_AT_END = 0.2; // also enough, if it is this many times likelier than any other word:
const AHEAD = 3;
const LEAD_MS = 500; // how much from before the hands were up belongs to the sign
const REAL_TRY_MS = 1300; // anything shorter may be a fidget
const SURE_TO_CHANGE = 0.85; // the whole sign may correct an earlier answer
const STILL_MS = 800;
const STILL = 0.12; // shoulder widths the wrists may drift while resting
const REST_MS = 250;
const REST = "still"; // the model's word for someone who is not signing
const SURE_OF_REST = 0.5;

// Runs the model in a worker, so reading never holds up the picture.
export function loadWords(models) {
  const worker = new Worker(new URL("./reader.js", import.meta.url), { type: "module" });
  const waiting = [];
  const giveUp = (message) => { while (waiting.length) waiting.shift().reject(new Error(message)); };
  worker.postMessage({ models });
  return new Promise((ready, failed) => {
    worker.onerror = () => {
      failed(new Error("The sign model did not load."));
      giveUp("the sign model stopped.");
    };
    worker.onmessage = ({ data }) => {
      if (data.ready) {
        ready((frames, aspect) => new Promise((resolve, reject) => {
          waiting.push({ resolve, reject });
          worker.postMessage({ frames, aspect });
        }));
      } else if (!waiting.length) {
        failed(new Error(data.error));
      } else {
        const { resolve, reject } = waiting.shift();
        if (data.error) reject(new Error(data.error));
        else resolve(data);
      }
    };
  });
}

// How far the wrists moved, in shoulder widths.
function travel(frames, aspect) {
  const { pose } = frames.at(-1).frame;
  const width = Math.hypot((pose[44] - pose[48]) * aspect, pose[45] - pose[49]) || 1;
  return Math.max(...[60, 64].map((i) => {
    const xs = frames.map((f) => f.frame.pose[i] * aspect);
    const ys = frames.map((f) => f.frame.pose[i + 1]);
    return Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) / width;
  }));
}

export class WordReader {
  // onWord(word, replaces): a word was read. `replaces` means it corrects the last one.
  // onMiss(top): a sign ended and was unclear. `top` is what it looked like most.
  constructor(ask, { onWord, onMiss = () => {} }) {
    Object.assign(this, { ask, onWord, onMiss });
    this.frames = [];
    this.reset();
  }

  get resting() {
    return this.start === null && !this.skipping;
  }

  // Forget the sign in progress.
  reset() {
    this.start = null;
    this.turn = (this.turn || 0) + 1;
  }

  // Ignore everything until the hands rest, because the sign was understood another way.
  skip() {
    this.reset();
    this.skipping = true;
  }

  async read(from, to, aspect, rest = false) {
    const frames = this.frames.filter((f) => f.t >= from && f.t <= to).map((f) => f.frame);
    if (frames.length < 6 || nothingToRead(frames, aspect)) return null;
    const answer = await this.ask(frames, aspect);
    return answer.word === REST && !rest ? null : answer;
  }

  // Take one frame. `up` says whether the hands are raised.
  async push(t, { frame, aspect }, up) {
    this.frames.push({ t, frame });
    while (t - this.frames[0].t > KEEP_MS) this.frames.shift();
    if (up) this.raised = t;
    else if (t - this.raised > REST_MS) this.held = null;
    const moving = travel(this.frames.filter((f) => t - f.t <= STILL_MS), aspect) > STILL;
    if (up && moving) {
      this.active = t;
      if (this.skipping) return;
      if (this.start === null) Object.assign(this, { start: t - LEAD_MS, from: t - LEAD_MS, asked: 0, guess: null, said: [], before: this.held });
    } else if (t - this.active > REST_MS) {
      this.skipping = false;
      if (this.start !== null) await this.finish(t, aspect);
      return;
    }
    if (this.start === null || this.busy || t - this.asked < EVERY_MS || t - this.from < FIRST_MS + LEAD_MS) return;

    this.asked = t;
    this.busy = true;
    const { turn } = this;
    let answer;
    try {
      answer = await this.read(Math.max(this.from, t - WINDOW_MS), t, aspect);
    } finally {
      this.busy = false;
    }
    if (turn !== this.turn) return;
    const word = answer?.score >= SURE ? answer.word : null;
    if (word && word === this.guess && word !== (this.said.at(-1) ?? this.before)) {
      this.said.push(word);
      this.held = word; // the same sign counts again only once the hands were down
      this.from = t; // the next sign may follow without the hands resting
      this.onWord(word, false);
    }
    this.guess = word;
  }

  async finish(t, aspect) {
    // `before` was still held up when this movement began, so seeing it again only
    // means that the hands came down.
    const { start, said, active, before } = this;
    this.reset();
    const { turn } = this;
    const whole = said.length > 1 ? null : await this.read(start, t, aspect, true);
    const answer = whole?.word === REST ? null : whole;
    if (turn !== this.turn && this.start === null) return;
    const tried = active - start > REAL_TRY_MS;
    const ahead = tried && answer?.top && answer.score >= AHEAD * (answer.top[1]?.score ?? 0);
    const needed = said.length ? SURE_TO_CHANGE : ahead ? LIKELY_AT_END : SURE_AT_END;
    if (answer?.score >= needed && answer.word !== (said[0] ?? before)) {
      this.onWord(answer.word, said.length > 0);
    } else if (whole && !(whole.word === REST && whole.score >= SURE_OF_REST) && !said.length && !before && tried) {
      // Only for a real try: a fidget is not a sign that was missed.
      this.onMiss((whole.top ?? []).filter((w) => w.word !== REST));
    }
  }
}
