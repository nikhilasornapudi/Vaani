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

// signing(t) says whether the person signs at that moment; answer(t) is what the model says.
async function run(answer, { signing = (t) => t > 500 && t < 3500, up = signing } = {}) {
  const heard = [];
  let now;
  const reader = new WordReader(async (frames) => answer(now, frames), {
    onWord: (word, replaces) => heard.push((replaces ? "=" : "") + word),
    onMiss: () => heard.push("missed"),
  });
  for (now = 1; now < 9000; now += 50) await reader.push(now, input(now, signing(now)), up(now));
  return heard;
}
const says = (word, score = 0.9) => () => ({ word, score });

test("a steady answer counts once", async () => {
  assert.deepEqual(await run(says("hello")), ["hello"]);
});
test("unsure answers and rest do not count", async () => {
  assert.deepEqual(await run(says("hello", 0.3)), ["missed"]);
  assert.deepEqual(await run(says("still")), []);
  assert.deepEqual(await run(says("hello"), { signing: () => false, up: () => true }), []);
});
test("an unclear sign passes on what it looked like, without rest", async () => {
  const top = [{ word: "still", score: 0.4 }, { word: "tea", score: 0.3 }, { word: "deer", score: 0.2 }];
  let seen;
  const reader = new WordReader(async () => ({ ...top[0], top }), { onWord: assert.fail, onMiss: (list) => { seen = list; } });
  for (let t = 1; t < 5000; t += 50) await reader.push(t, input(t, t > 500 && t < 3500), t > 500 && t < 3500);
  assert.deepEqual(seen.map((w) => w.word), ["tea", "deer"]);
});
test("a low score is enough only when no other word comes close", async () => {
  const top = (next) => () => ({ word: "tea", score: 0.3, top: [{ word: "tea", score: 0.3 }, { word: "deer", score: next }] });
  assert.deepEqual(await run(top(0.05)), ["tea"]);
  assert.deepEqual(await run(top(0.2)), ["missed"]);
  const fidget = { signing: (t) => t > 500 && t < 1200 };
  assert.deepEqual(await run(top(0.05), fidget), []);
});
test("a new sign never sees the one before it", async () => {
  const signing = (t) => (t > 500 && t < 2500) || (t > 3500 && t < 5500);
  let longest = 0;
  const words = await run((t, frames) => {
    longest = Math.max(longest, frames.length);
    return { word: t < 3000 ? "tea" : "water", score: 0.9 };
  }, { signing });
  assert.deepEqual(words, ["tea", "water"]);
  assert.ok(longest * 50 < 2900, `read ${longest * 50} ms at once`);
});
test("the whole sign can correct an early answer", async () => {
  assert.deepEqual(await run((t) => (t < 2500 ? { word: "cook", score: 0.85 } : { word: "thank_you", score: 0.5 + (t > 3600) * 0.45 })), ["cook", "=thank_you"]);
});
test("a held sign counts once, and again after the hands were down", async () => {
  const signing = (t) => (t > 500 && t < 2500) || (t > 4500 && t < 6500);
  assert.deepEqual(await run(says("tea"), { signing, up: () => true }), ["tea"]);
  assert.deepEqual(await run(says("tea"), { signing }), ["tea", "tea"]);
});
test("lowering the hands after a held sign does not repeat it", async () => {
  // Sign, hold still, then lower the hands: they count as down before the movement ends.
  const signing = (t) => (t > 500 && t < 2500) || (t > 4000 && t < 5500);
  assert.deepEqual(await run(says("tea"), { signing, up: (t) => t > 500 && t < 4600 }), ["tea"]);
});
test("every word and phrase can be spoken", () => {
  const words = read("../data/words.json");
  for (const id of read("../classifier/vendor/ishara/isl_meta.json").classes) if (id !== "still") assert.ok(words[id], id);
  for (const { id } of read("../data/phrases.json").phrases) assert.ok(words[id], id);
});
