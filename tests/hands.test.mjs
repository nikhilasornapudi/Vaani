import assert from "node:assert/strict";
import { test } from "node:test";
import { realHands } from "../capture/hands.js";

const at = (x, y, visibility = 1) => ({ x, y, visibility });
function body({ wrist = at(0.3, 0.9), sure = 0.95 } = {}) {
  const points = Array.from({ length: 33 }, () => at(0.5, 0.2));
  points[11] = at(0.65, 0.5);
  points[12] = at(0.35, 0.5);
  points[15] = at(0.7, 1.4, 0.05); // below the picture
  points[16] = { ...wrist, visibility: sure };
  return points;
}
const hand = (x, y, size = 0.08) => Array.from({ length: 21 }, (_, i) => at(x, y - (i === 9 ? size : 0)));
const kept = (h, b) => realHands([h], ["Left"], b, 1).hands.length;

test("a hand at the end of an arm is kept", () => {
  assert.equal(kept(hand(0.31, 0.88), body()), 1);
  assert.deepEqual(realHands([hand(0.5, 0.1), hand(0.3, 0.9)], ["Right", "Left"], body(), 1).sides, ["Left"]);
});
test("a hand seen in a face, a pattern or an empty room is dropped", () => {
  assert.equal(kept(hand(0.5, 0.2), body()), 0); // no wrist near it
  assert.equal(kept(hand(0.3, 0.9), null), 0); // nobody there
  assert.equal(kept(hand(0.3, 0.9), body({ sure: 0.2 })), 0); // the wrist is only a guess
  assert.equal(kept(hand(0.3, 0.9, 0.5), body()), 0); // far too large
});
