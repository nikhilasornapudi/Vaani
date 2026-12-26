// Trains away from the page, so the camera keeps running.

import { evaluate, toJSON, train, usable } from "./classifier.js";

onmessage = ({ data }) => {
  try {
    const { kept, skipped } = usable(data);
    postMessage({ model: toJSON(train(kept)) });
    postMessage({ report: { ...evaluate(kept), skipped } });
  } catch (error) {
    postMessage({ error: error.message });
  }
};
