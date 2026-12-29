const PATIENCE_MS = 30000; // nothing may keep the page waiting for ever

export async function api(path, { patience = PATIENCE_MS, ...options } = {}) {
  let response;
  let body;
  try {
    response = await fetch(path, { ...options, signal: AbortSignal.timeout(patience) });
    body = await response.json().catch((error) => {
      if (error.name === "TimeoutError") throw error;
      return {};
    });
  } catch (error) {
    if (error.name === "TimeoutError") throw Object.assign(new Error("That took too long. Please try again."), { slow: true });
    throw Object.assign(new Error("No internet. Check your connection and try again."), { offline: true });
  }
  if (!response.ok) throw new Error(body.error || "Something went wrong. Please try again.");
  return body;
}

// For what the page cannot open without: one dropped request must not leave it blank.
export async function need(path) {
  for (let tries = 1; ; tries += 1) {
    try {
      return await api(path, { patience: 10000 });
    } catch (error) {
      if (tries === 6) throw error;
      await new Promise((resolve) => { setTimeout(resolve, 400 * tries); });
    }
  }
}

export const post = (path, body, options) => api(path, {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), ...options,
});
