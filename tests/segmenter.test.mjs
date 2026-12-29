// Run with: node --test tests/segmenter.test.mjs
import assert from "node:assert/strict";
import { test } from "node:test";
import { HandsUp, Segmenter } from "../capture/segmenter.js";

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
test("hands resting near the line never flicker between up and down", () => {
  // Measured from a person standing still: 1.45 to 1.53 shoulder widths below the shoulders.
  for (const rest of [1.18, 1.3, 1.45, 1.5]) {
    const hands = new HandsUp();
    let changes = 0;
    let last = false;
    for (let t = 0, i = 0; t < 10000; t += 33, i++) {
      const lost = i % 7 === 0;
      const up = hands.push(frame(t, lost ? null : 0.5 + 0.3 * (rest + (i % 2 ? 0.04 : -0.04))));
      if (up !== last) changes++;
      last = up;
    }
    assert.ok(changes <= 1, `${changes} changes at ${rest}`);
    if (rest > 1.35) assert.equal(last, false);
  }
});
test("raising and lowering the hands is noticed quickly", () => {
  const hands = new HandsUp();
  const changes = [];
  for (let t = 0; t < 4000; t += 33) if (hands.push(frame(t, t > 1000 && t < 2500 ? 0.4 : 0.98)) !== (changes.length % 2 === 1)) changes.push(t);
  assert.equal(changes.length, 2);
  assert.ok(changes[0] < 1200 && changes[1] < 2950);
});
test("a blurred hand counts as raised while the arm is seen", () => {
  const up = (sure, y) => {
    const hands = new HandsUp();
    for (let t = 0; t < 500; t += 33) hands.push({ ...frame(t, null), wrists: [{ y, sure }, { y: 1.3, sure: 0.9 }] });
    return hands.up;
  };
  assert.equal(up(0.95, 0.4), true);
  assert.equal(up(0.3, 0.4), false); // only a guess
  assert.equal(up(0.95, 0.98), false); // hanging down
});
