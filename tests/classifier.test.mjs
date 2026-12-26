import assert from "node:assert/strict";
import { test } from "node:test";
import { SIZE, arrange, features } from "../capture/features.js";
import { OTHER, evaluate, predict, toJSON, train, usable } from "../classifier/classifier.js";
import { fakeSamples, fakeSign } from "./fake.mjs";

const read = (frames) => features(arrange(frames));

test("features ignore where the person sits and how far away", () => {
  const frames = fakeSign(1);
  const move = (p) => [p[0] * 0.6 + 0.2, p[1] * 0.6 + 0.1, p[2] * 0.6];
  const moved = frames.map((f) => ({ t: f.t, hands: f.hands.map((h) => h.map(move)), pose: f.pose.map(move) }));
  const [a, b] = [read(frames), read(moved)];
  assert.equal(a.length, SIZE);
  a.forEach((v, i) => assert.ok(Math.abs(v - b[i]) < 1e-4));
});

test("a sign without shoulders is refused", () => {
  const frames = fakeSign(1).map((f) => ({ ...f, pose: null }));
  assert.throws(() => read(frames), /shoulders/);
});

test("trains, survives saving, and reads new signs", () => {
  const samples = fakeSamples(["help", "water", OTHER], 6);
  const model = JSON.parse(JSON.stringify(toJSON(train(samples))));
  const water = predict(model, fakeSign(2, 99));
  assert.ok(water.accepted);
  assert.equal(water.top[0].id, "water");
  assert.equal(predict(model, fakeSign(3, 99)).accepted, false);
});

test("a mirrored signer is still understood", () => {
  const model = train(fakeSamples(["help", "water"], 6));
  const flip = (p) => [1.33 - p[0], p[1], p[2]];
  const mirrored = fakeSign(2, 50).map((f) => ({
    t: f.t,
    hands: f.hands.map((h) => h.map(flip)),
    pose: [0, 2, 1, 4, 3, 6, 5, 8, 7].map((i) => flip(f.pose[i])),
  }));
  assert.equal(predict(model, mirrored).best, "water");
});

test("scores held-out signers", () => {
  const report = evaluate(fakeSamples(["help", "water"], 6));
  assert.equal(report.signers, 2);
  assert.equal(report.samples, 12);
});

test("needs enough samples", () => {
  assert.throws(() => usable(fakeSamples(["help", "water"], 2)), /at least 5/);
});
