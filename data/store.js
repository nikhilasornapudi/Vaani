// Samples and the visitor's own model, kept in this browser only.

const open = new Promise((resolve, reject) => {
  const request = indexedDB.open("vaani", 1);
  request.onupgradeneeded = () => {
    request.result.createObjectStore("samples", { autoIncrement: true });
    request.result.createObjectStore("models");
  };
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});

async function run(name, mode, action) {
  const store = (await open).transaction(name, mode).objectStore(name);
  return new Promise((resolve, reject) => {
    const request = action(store);
    store.transaction.oncomplete = () => resolve(request.result);
    store.transaction.onerror = store.transaction.onabort = () => reject(store.transaction.error);
  });
}

export const allSamples = () => run("samples", "readonly", (s) => s.getAll());
export const addSample = (sample) => run("samples", "readwrite", (s) => s.add(sample));
export const removeSample = (key) => run("samples", "readwrite", (s) => s.delete(key));
export const ownModel = () => run("models", "readonly", (s) => s.get("own"));
export const saveModel = (model) => run("models", "readwrite", (s) => s.put(model, "own"));

export async function addSamples(samples) {
  return run("samples", "readwrite", (store) => {
    let last;
    for (const sample of samples) last = store.add(sample);
    return last;
  });
}

export async function clearAll() {
  await run("samples", "readwrite", (s) => s.clear());
  await run("models", "readwrite", (s) => s.clear());
}

// The visitor's own model wins over the one shipped with the site.
export async function currentModel() {
  const own = await ownModel();
  if (own) return own;
  const response = await fetch("/classifier/model.json");
  return response.ok ? response.json() : null;
}
