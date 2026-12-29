// The hand finder sometimes sees a hand in a face, a cat or a pattern. A real hand
// is at the end of an arm, so it is kept only if a wrist of the body is there too.
//
// Measured on signers, 98 in 100 hands were within 0.35 shoulder widths of a wrist
// that the body model was at least 0.67 sure of, and none was larger than 0.35.

const NEAR = 0.6;
const SEEN = 0.5;
const LARGEST = 0.7;
const WRISTS = [15, 16];

export function realHands(hands, sides, body, aspect) {
  if (!body) return { hands: [], sides: [] };
  const apart = (a, b) => Math.hypot((a.x - b.x) * aspect, a.y - b.y);
  const width = apart(body[11], body[12]) || 1e-6;
  const real = hands.map((hand) => apart(hand[0], hand[9]) < LARGEST * width && WRISTS.some((i) => (
    (body[i].visibility ?? 0) > SEEN && apart(hand[0], body[i]) < NEAR * width)));
  return { hands: hands.filter((_, n) => real[n]), sides: sides.filter((_, n) => real[n]) };
}
