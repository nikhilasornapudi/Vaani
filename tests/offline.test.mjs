import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import test from "node:test";

const root = resolve(import.meta.dirname, "..");
const read = (path) => readFile(root + path, "utf8");

test("everything the page needs to open is saved for use without internet", async () => {
  const saved = await read("/app/sw.js");
  const todo = ["/app/main.js"];
  const seen = new Set();
  while (todo.length) {
    const file = todo.pop();
    if (seen.has(file)) continue;
    seen.add(file);
    assert.ok(saved.includes(`"${file}"`), `${file} is not in app/sw.js`);
    for (const [, path] of (await read(file)).matchAll(/^(?:import|export) .*?from "(\.[^"]+)"/gm)) {
      todo.push(resolve(dirname(file), path));
    }
  }
  assert.ok(seen.size > 10);
});

test("the page has every word in every language", async () => {
  const text = JSON.parse(await read("/data/ui.json"));
  const { languages } = JSON.parse(await read("/data/phrases.json"));
  const keys = Object.keys(text["en-IN"]).sort();
  assert.equal(Object.keys(text).length, 11);
  assert.deepEqual(Object.keys(text).sort(), Object.keys(languages).sort());
  for (const code of Object.keys(text)) assert.deepEqual(Object.keys(text[code]).sort(), keys, code);
  const used = [...(await read("/app/index.html")).matchAll(/data-t(?:-hint)?="(\w+)"/g), ...(await read("/app/main.js")).matchAll(/(?<![\w.])t\.(\w+)/g)];
  for (const [, key] of used) assert.ok(keys.includes(key), key);
});
