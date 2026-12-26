import assert from "node:assert/strict";
import { test } from "node:test";
import { Gestures, handShape } from "../classifier/gestures.js";

const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 0];
function hand({ thumb, curled }) {
  const wrist = [0.5, 0.8, 0];
  const points = [wrist, ...[0.3, 0.55, 0.8, 1].map((t) => mix(wrist, thumb, t))];
  points[2] = [0.44, 0.7, 0];
  for (const x of [0.45, 0.49, 0.53, 0.57]) {
    const base = [x, 0.65, 0];
    const tip = [x, 0.45, 0];
    points.push(base, mix(base, tip, 0.4), ...(curled ? [[x, 0.66, 0], [x, 0.7, 0]] : [mix(base, tip, 0.7), tip]));
  }
  return points;
}
const up = hand({ thumb: [0.44, 0.55, 0], curled: true });
const down = up.map(([x, y, z]) => [x, 1.4 - y, z]);
const palm = hand({ thumb: [0.36, 0.62, 0], curled: false });
const pose = Array(9).fill([0.5, 0.5, 0]).map((p, i) => (i === 3 ? [0.8, 0.5, 0] : p));

test("reads thumbs, but leaves an open palm to the ISL model", () => {
  assert.equal(handShape(up), "yes");
  assert.equal(handShape(down), "no");
  assert.equal(handShape(palm), null);
});

test("counts once, and only when held still", () => {
  const held = new Gestures();
  const answers = [];
  for (let t = 0; t < 2500; t += 50) answers.push(held.push({ t, hands: [up], pose }));
  assert.deepEqual(answers.filter(Boolean), ["yes"]);
  const moving = new Gestures();
  for (let t = 0; t < 2500; t += 50) {
    const shifted = up.map(([x, y, z]) => [x + 0.1 * Math.sin(t / 200), y, z]);
    assert.equal(moving.push({ t, hands: [shifted], pose }), null);
  }
});
