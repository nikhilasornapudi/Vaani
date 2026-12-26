// Run with: node --test tests/segmenter.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { Segmenter } from "../app/static/segmenter.js";

const pose = Array.from({ length: 9 }, () => [0.5, 0.5, 0]);
pose[3] = [0.7, 0.5, 0];
pose[4] = [0.4, 0.5, 0];
const frame = (t, y) => ({ t, pose, hands: y === null ? [] : [[[0.5, y, 0]]] });

function run(heightAt, end) {
  const signs = [];
  const segmenter = new Segmenter((frames) => signs.push(frames));
  for (let t = 0; t <= end; t += 33) segmenter.push(frame(t, heightAt(t)));
  return signs;
}

test("one sign from hands up to hands down", () => {
  const signs = run((t) => (t > 300 && t < 1500 ? 0.4 : null), 3000);
  assert.equal(signs.length, 1);
  assert.ok(signs[0].at(-1).t < 1500);
});
test("a short tracking gap does not split a sign", () => {
  assert.equal(run((t) => (t < 1500 && !(t > 600 && t < 900) ? 0.4 : null), 3000).length, 1);
});
test("hands resting low are ignored", () => {
  assert.equal(run(() => 0.99, 3000).length, 0);
});
test("hands held up give one sign until lowered", () => {
  assert.equal(run((t) => (t < 9000 ? 0.4 : null), 10000).length, 1);
});
