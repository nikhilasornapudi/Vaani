// Made-up moving hands. For checking the code only, never for scores.
export function fakeSign(kind, seed = 0, frames = 30) {
  const wobble = (i) => 0.003 * Math.sin(seed * 12.9 + i * 78.2);
  const pose = [
    [0.67, 0.25, 0], [0.7, 0.3, 0], [0.64, 0.3, 0], [0.85, 0.5, 0], [0.49, 0.5, 0],
    [0.95, 0.75, 0], [0.39, 0.75, 0], [0.95, 0.95, 0], [0.45, 0.5, 0],
  ];
  return Array.from({ length: frames }, (_, i) => {
    const angle = (2 * Math.PI * i) / frames;
    const wrist = [0.45 + 0.1 * Math.cos(angle * kind), 0.5 + 0.1 * Math.sin(angle), 0];
    const hand = Array.from({ length: 21 }, (_, p) => wrist.map((v, axis) =>
      v + (p ? 0.05 * Math.sin(kind * 7 + p * 3 + axis * 5) + wobble(i + p + axis) : 0)));
    return { t: i * 33, hands: [hand], pose: pose.map((p, j) => (j === 8 ? wrist : p)) };
  });
}

export const fakeSamples = (phrases, times, signers = ["one", "two"]) =>
  phrases.flatMap((phrase, k) => Array.from({ length: times }, (_, i) => (
    { phrase, signer: signers[i % signers.length], frames: fakeSign(k + 1, i) })));
