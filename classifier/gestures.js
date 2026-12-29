// Thumbs up for yes and thumbs down for no, held for a moment. These are everyday
// gestures, not ISL signs. An open palm is left out on purpose: many ISL signs
// use one, such as "thank you" and "hello".

const HOLD_MS = 900; // many signs show a thumb for a shorter time
const GAP_MS = 200; // tracking may lose the hand this long
const DRIFT = 0.25; // shoulder widths the wrist may move

const apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function handShape(hand) {
  const size = apart(hand[0], hand[9]) || 1;
  const curled = [8, 12, 16, 20].filter((tip) => apart(hand[tip], hand[0]) < apart(hand[tip - 2], hand[0]) * 1.08);
  if (curled.length < 3) return null;
  const thumb = (hand[4][1] - hand[2][1]) / size; // up is negative
  const sideways = Math.abs(hand[4][0] - hand[2][0]) / size;
  if (Math.abs(thumb) < 0.4 || sideways > Math.abs(thumb) * 1.2) return null;
  // The thumb must stick out past every other point.
  const others = hand.filter((_, i) => i !== 4 && i !== 3).map((p) => p[1]);
  if (thumb < 0) return hand[4][1] < Math.min(...others) - 0.05 * size ? "yes" : null;
  return hand[4][1] > Math.max(...others) + 0.05 * size ? "no" : null;
}

export class Gestures {
  // Returns "yes" or "no" once per held gesture.
  push(frame) {
    const hand = frame.pose && frame.hands.find(handShape);
    if (!hand) {
      if (this.held && frame.t - this.held.seen > GAP_MS) this.held = null;
      return null;
    }
    const shape = handShape(hand);
    const shoulders = apart(frame.pose[3], frame.pose[4]) || 1;
    if (this.held?.shape !== shape || apart(hand[0], this.held.wrist) / shoulders > DRIFT) {
      this.held = { shape, wrist: hand[0], since: frame.t };
    }
    this.held.seen = frame.t;
    if (this.held.done || frame.t - this.held.since < HOLD_MS) return null;
    this.held.done = true;
    return shape;
  }
}
