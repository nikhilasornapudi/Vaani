// Reads ISL words with the model from the Ishara project (vendor/ishara, MIT
// license). The rules for when an answer counts are theirs too: someone must be
// signing, the model must be 60% sure, and it must agree with itself three
// times in a row over the last three seconds.

import { framesToInput, nothingToRead } from "./vendor/ishara/isl.js";

const WINDOW_MS = 3000;
const EVERY_MS = 200;
const THRESHOLD = 0.6;
const HOLD = 3;
const REST = "still"; // the model's word for someone who is not signing

export async function loadWords() {
  const [ort, meta] = await Promise.all([
    import("./vendor/ort/ort.wasm.min.mjs"),
    fetch("/classifier/vendor/ishara/isl_meta.json").then((r) => r.json()),
  ]);
  ort.env.wasm.wasmPaths = new URL("./vendor/ort/", import.meta.url).href;
  ort.env.wasm.numThreads = 1;
  const session = await ort.InferenceSession.create("/classifier/vendor/ishara/isl_transformer.onnx");
  return async (frames, aspect) => {
    const input = new ort.Tensor("float32", framesToInput(frames, aspect), meta.input.map((n) => (n === "batch" ? 1 : n)));
    const { data } = (await session.run({ features: input })).probs;
    const best = data.indexOf(Math.max(...data));
    return { word: meta.classes[best], score: data[best] };
  };
}

export class WordReader {
  constructor(ask) {
    this.ask = ask;
    this.reset();
  }

  reset() {
    this.frames = [];
    this.asked = 0;
    this.last = null; // the word added last, so a held sign is not added twice
    this.word = null;
    this.streak = 0;
    this.turn = (this.turn || 0) + 1;
  }

  // Remember a frame without reading it, so nothing is missed while Vaani speaks.
  keep(t, { frame }) {
    this.frames.push({ t, frame });
    while (t - this.frames[0].t > WINDOW_MS) this.frames.shift();
  }

  // Take one frame. Returns {word, score} when a word counts, otherwise null.
  async push(t, { frame, aspect }) {
    this.keep(t, { frame });
    if (this.busy || t - this.asked < EVERY_MS || t - this.frames[0].t < WINDOW_MS * 0.9) return null;
    this.asked = t;
    const frames = this.frames.map((f) => f.frame);
    let answer = null;
    if (nothingToRead(frames, aspect)) {
      this.last = null; // after a rest, the same sign may be signed again
    } else {
      const { turn } = this;
      this.busy = true;
      try {
        answer = await this.ask(frames, aspect);
      } finally {
        this.busy = false;
      }
      if (turn !== this.turn) return null; // reset while the model was thinking
    }
    if (!answer || answer.word === REST || answer.score < THRESHOLD) {
      this.word = null;
      this.streak = 0;
      return null;
    }
    this.streak = answer.word === this.word ? this.streak + 1 : 1;
    this.word = answer.word;
    if (this.streak !== HOLD || answer.word === this.last) return null;
    this.last = answer.word;
    return answer;
  }
}
