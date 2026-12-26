// A small phrase classifier (multinomial logistic regression) that trains and
// runs in the browser.
//
// A sample is {phrase, signer, frames}.

import { arrange, features } from "../capture/features.js";

export const OTHER = "_other"; // movement that is not one of the phrases
export const MIN_SAMPLES = 5;
export const THRESHOLD = 0.6; // below this, ask the person to sign again
const COPIES = 5;
const EPOCHS = 30;
const BATCH = 32;
const RATE = 0.003;
const L2 = 20;

function randomizer(seed) {
  let a = seed;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const normal = (sd) => sd * Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
  return { next, normal };
}

function shuffled(items, random) {
  const list = [...items];
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(random.next() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

// A slightly different copy: mirrored, tilted, or signed at another pace.
export function vary(frames, random) {
  const mirror = random.next() < 0.5; // so left- and right-handed signers both work
  const angle = random.normal(0.08);
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const pace = Math.exp(random.normal(0.15));
  const start = frames[0].t;
  const span = Math.max(frames.at(-1).t - start, 1);
  const move = (noise) => ([x, y, z]) => {
    const flipped = mirror ? -x : x;
    return [
      flipped * cos + y * sin + random.normal(noise),
      y * cos - flipped * sin + random.normal(noise),
      z + random.normal(noise),
    ];
  };
  return frames.map(({ t, hands, pose }) => {
    let newHands = hands.map((hand) => hand && hand.map(move(0.002)));
    let newPose = pose && pose.map(move(0));
    if (mirror) {
      newHands = newHands.reverse();
      newPose = newPose && [0, 2, 1, 4, 3, 6, 5, 8, 7].map((i) => newPose[i]);
    }
    return { t: ((t - start) / span) ** pace * span, hands: newHands, pose: newPose };
  });
}

function scores({ classes, weights, bias }, x) {
  const size = x.length;
  const raw = classes.map((_, c) => {
    let sum = bias[c];
    for (let j = 0, at = c * size; j < size; j++, at++) sum += weights[at] * x[j];
    return sum;
  });
  const top = Math.max(...raw);
  const powers = raw.map((v) => Math.exp(v - top));
  const total = powers.reduce((a, b) => a + b, 0);
  return powers.map((v) => v / total);
}

const standardize = ({ mean, scale }, x) =>
  x.map((v, j) => Math.max(-5, Math.min(5, (v - mean[j]) / scale[j])));

export function train(samples, seed = 1) {
  const random = randomizer(seed);
  const classes = [...new Set(samples.map((s) => s.phrase))].sort();
  const rows = [];
  for (const { phrase, frames } of samples) {
    const arranged = arrange(frames);
    const y = classes.indexOf(phrase);
    rows.push({ x: features(arranged), y });
    for (let i = 0; i < COPIES; i++) rows.push({ x: features(vary(arranged, random)), y });
  }

  const size = rows[0].x.length;
  const mean = new Float64Array(size);
  const scale = new Float64Array(size);
  for (const { x } of rows) for (let j = 0; j < size; j++) mean[j] += x[j] / rows.length;
  for (const { x } of rows) for (let j = 0; j < size; j++) scale[j] += (x[j] - mean[j]) ** 2 / rows.length;
  for (let j = 0; j < size; j++) scale[j] = Math.sqrt(scale[j]) || 1;
  const model = {
    classes, mean, scale,
    weights: new Float64Array(classes.length * size),
    bias: new Float64Array(classes.length),
  };
  for (const row of rows) row.x = standardize(model, row.x);

  // Adam
  const [m, v, gradient] = [0, 1, 2].map(() => new Float64Array(model.weights.length));
  let step = 0;
  for (let epoch = 0; epoch < EPOCHS; epoch++) {
    const order = shuffled(rows, random);
    for (let at = 0; at < order.length; at += BATCH) {
      const batch = order.slice(at, at + BATCH);
      gradient.fill(0);
      for (const { x, y } of batch) {
        const p = scores(model, x);
        for (let c = 0; c < classes.length; c++) {
          const error = (p[c] - (c === y ? 1 : 0)) / batch.length;
          model.bias[c] -= RATE * error;
          for (let j = 0, k = c * size; j < size; j++, k++) gradient[k] += error * x[j];
        }
      }
      step++;
      const fix1 = 1 - 0.9 ** step;
      const fix2 = 1 - 0.999 ** step;
      for (let k = 0; k < gradient.length; k++) {
        const g = gradient[k] + (L2 / rows.length) * model.weights[k];
        m[k] = 0.9 * m[k] + 0.1 * g;
        v[k] = 0.999 * v[k] + 0.001 * g * g;
        model.weights[k] -= (RATE * (m[k] / fix1)) / (Math.sqrt(v[k] / fix2) + 1e-8);
      }
    }
  }
  return model;
}

export function predict(model, frames) {
  const p = scores(model, standardize(model, features(arrange(frames))));
  const ranked = model.classes.map((id, c) => ({ id, score: p[c] })).sort((a, b) => b.score - a.score);
  return {
    best: ranked[0].id,
    accepted: ranked[0].id !== OTHER && ranked[0].score >= THRESHOLD,
    top: ranked.filter(({ id }) => id !== OTHER).slice(0, 3),
  };
}

// Phrases with too few samples are left out.
export function usable(samples) {
  const counts = {};
  for (const { phrase } of samples) counts[phrase] = (counts[phrase] || 0) + 1;
  const kept = samples.filter(({ phrase }) => counts[phrase] >= MIN_SAMPLES);
  if (new Set(kept.map((s) => s.phrase)).size < 2) {
    throw new Error(`Record at least ${MIN_SAMPLES} samples each of two phrases first.`);
  }
  return { kept, skipped: Object.keys(counts).filter((p) => counts[p] < MIN_SAMPLES) };
}

// Score on samples the model did not train on: a whole signer at a time when
// there are two or more signers, otherwise a fifth of the samples at a time.
export function evaluate(samples) {
  const signers = [...new Set(samples.map((s) => s.signer))];
  const seen = {};
  const folds = samples.map((s) => {
    if (signers.length > 1) return signers.indexOf(s.signer);
    seen[s.phrase] = (seen[s.phrase] || 0) + 1;
    return seen[s.phrase] % 5;
  });
  const mistakes = {};
  let right = 0;
  for (const fold of new Set(folds)) {
    const model = train(samples.filter((_, i) => folds[i] !== fold));
    samples.forEach((s, i) => {
      if (folds[i] !== fold) return;
      const { best } = predict(model, s.frames);
      if (best === s.phrase) right++;
      else mistakes[`${s.phrase}>${best}`] = (mistakes[`${s.phrase}>${best}`] || 0) + 1;
    });
  }
  return {
    accuracy: right / samples.length,
    samples: samples.length,
    signers: signers.length,
    mistakes: Object.entries(mistakes)
      .map(([pair, times]) => ({ sign: pair.split(">")[0], readAs: pair.split(">")[1], times }))
      .sort((a, b) => b.times - a.times),
  };
}

const short = (list) => Array.from(list, (n) => Number(n.toPrecision(5)));
export const toJSON = (model) => ({
  classes: model.classes, mean: short(model.mean), scale: short(model.scale),
  weights: short(model.weights), bias: short(model.bias),
});
