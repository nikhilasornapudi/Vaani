// The ISL word model, in its own worker.

import * as ort from "./vendor/ort/ort.wasm.min.mjs";
import { framesToInput } from "./vendor/ishara/isl.js";

const session = (async () => {
  ort.env.wasm.wasmPaths = new URL("./vendor/ort/", import.meta.url).href;
  ort.env.wasm.numThreads = 1;
  const { classes } = await (await fetch(new URL("./vendor/ishara/isl_meta.json", import.meta.url))).json();
  const model = await ort.InferenceSession.create(new URL("./vendor/ishara/isl_transformer.onnx", import.meta.url).href);
  const read = async ({ frames, aspect }) => {
    const input = new ort.Tensor("float32", framesToInput(frames, aspect), [1, 64, 478]);
    const { data } = (await model.run({ features: input })).probs;
    const top = [...data].map((score, i) => ({ word: classes[i], score })).sort((a, b) => b.score - a.score).slice(0, 6);
    return { ...top[0], top };
  };
  // The first run is slow, so do it before anyone signs.
  const empty = { pose: new Float32Array(132), left: new Float32Array(63), right: new Float32Array(63), mask: new Float32Array(2) };
  await read({ frames: [empty, empty], aspect: 1 });
  return read;
})();

let queue = session.then(() => postMessage({ ready: true }), (error) => postMessage({ error: error.message }));
onmessage = ({ data }) => {
  queue = queue.then(async () => {
    try {
      postMessage(await (await session)(data));
    } catch (error) {
      postMessage({ error: error.message });
    }
  });
};
