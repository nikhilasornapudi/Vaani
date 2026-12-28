// Downloads the sign models with a progress report, and returns them by file name,
// so the workers that use them need not download anything again.

export const MODELS = [ // path, size in bytes
  ["/classifier/vendor/ort/ort-wasm-simd-threaded.wasm", 14848852],
  ["/classifier/vendor/ishara/isl_transformer.onnx", 6159206],
  ["/capture/vendor/wasm/vision_wasm_internal.wasm", 13793926],
  ["/capture/vendor/hand_landmarker.task", 7819105],
  ["/capture/vendor/pose_landmarker_lite.task", 5777746],
];
const TOTAL = MODELS.reduce((sum, [, size]) => sum + size, 0);

export async function download(onProgress) {
  const models = {};
  let got = 0;
  await Promise.all(MODELS.map(async ([path, size]) => {
    let here = 0;
    try {
      const response = await fetch(path);
      if (!response.ok) throw new Error(response.status);
      const parts = [];
      const reader = response.body.getReader();
      for (let part = await reader.read(); !part.done; part = await reader.read()) {
        parts.push(part.value);
        here += part.value.length;
        got += part.value.length;
        onProgress(Math.min(1, got / TOTAL));
      }
      models[path.split("/").pop()] = new Blob(parts, { type: response.headers.get("Content-Type") });
    } catch {
      // The worker that needs this file asks for it again, and reports the problem.
    }
    got += size - here;
    onProgress(Math.min(1, got / TOTAL));
  }));
  return models;
}
