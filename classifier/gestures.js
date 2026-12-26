// Everyday hand gestures, held still for a moment. These are common gestures,
// not ISL signs; they fill in words that the ISL model does not have.

const HOLD_MS = 900;
const STILL = 0.12; // shoulder widths the wrist may drift

const apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function handShape(hand) {
  const size = apart(hand[0], hand[9]) || 1;
  const straight = [8, 12, 16, 20].map((tip) => apart(hand[tip], hand[0]) > apart(hand[tip - 2], hand[0]) * 1.15);
  const curled = [8, 12, 16, 20].every((tip) => apart(hand[tip], hand[0]) < apart(hand[tip - 2], hand[0]) * 1.05);
  const thumb = (hand[4][1] - hand[2][1]) / size; // up is negative
  const sideways = Math.abs(hand[4][0] - hand[2][0]) / size;
  if (curled && Math.abs(thumb) > 0.45 && sideways < Math.abs(thumb)) return thumb < 0 ? "yes" : "no";
  const upright = (hand[0][1] - hand[12][1]) / size > 1.4;
  if (straight.every(Boolean) && upright && apart(hand[4], hand[17]) / size > 0.9) return "stop";
  return null;
}

export class Gestures {
  // Returns "yes", "no" or "stop" once per held gesture.
  push(frame) {
    const shape = frame.hands.length === 1 && frame.pose ? handShape(frame.hands[0]) : null;
    if (!shape) {
      this.held = null;
      return null;
    }
    const wrist = frame.hands[0][0];
    const shoulders = apart(frame.pose[3], frame.pose[4]) || 1;
    if (this.held?.shape !== shape || apart(wrist, this.held.wrist) / shoulders > STILL) {
      this.held = { shape, wrist, since: frame.t };
    }
    if (this.held.done || frame.t - this.held.since < HOLD_MS) return null;
    this.held.done = true;
    return shape;
  }
}
