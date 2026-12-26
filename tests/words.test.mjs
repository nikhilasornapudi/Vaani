import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { WordReader } from "../classifier/words.js";

const read = (path) => JSON.parse(fs.readFileSync(new URL(path, import.meta.url)));

// A body whose right wrist swings, or stays put.
function input(t, moving) {
  const frame = { pose: new Float32Array(132), left: new Float32Array(63), right: new Float32Array(63), mask: new Float32Array([0, 1]) };
  frame.pose.set([0.6, 0.5, 0, 1], 11 * 4);
  frame.pose.set([0.4, 0.5, 0, 1], 12 * 4);
  frame.pose.set([0.4 + (moving ? 0.15 * Math.sin(t / 150) : 0), 0.6, 0, 1], 16 * 4);
  return { frame, aspect: 1.33 };
}

async function run(answer, moving = true) {
  const reader = new WordReader(async () => answer);
  const words = [];
  for (let t = 1; t < 6000; t += 50) {
    const found = await reader.push(t, input(t, moving));
    if (found) words.push(found.word);
  }
  return words;
}

test("a steady answer counts once", async () => {
  assert.deepEqual(await run({ word: "hello", score: 0.9 }), ["hello"]);
});
test("unsure answers, rest and no movement do not count", async () => {
  assert.deepEqual(await run({ word: "hello", score: 0.4 }), []);
  assert.deepEqual(await run({ word: "still", score: 0.9 }), []);
  assert.deepEqual(await run({ word: "hello", score: 0.9 }, false), []);
});
test("the same sign counts again after a rest", async () => {
  const reader = new WordReader(async () => ({ word: "hello", score: 0.9 }));
  const words = [];
  for (let t = 1; t < 14000; t += 50) {
    const found = await reader.push(t, input(t, t < 5000 || t > 9000));
    if (found) words.push(found.word);
  }
  assert.deepEqual(words, ["hello", "hello"]);
});
test("every word and phrase can be spoken", () => {
  const words = read("../data/words.json");
  for (const id of read("../classifier/vendor/ishara/isl_meta.json").classes) if (id !== "still") assert.ok(words[id], id);
  for (const { id } of read("../data/phrases.json").phrases) assert.ok(words[id], id);
});
