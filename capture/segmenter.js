// Decides where a sign starts and ends: from hands going up to hands coming down.
// Recording and live use share this, so the classifier sees the same kind of clip.

const START_FRAMES = 3;
const END_MS = 450;
const MAX_MS = 4000;
const MIN_MS = 300;

// How far below the shoulders a hand counts as raised, in shoulder widths. Hands
// at rest hang at about 1.4 to 1.6.
const RAISED = 1.28;
const LOWERED = 1.35;
const RAISE_MS = 100;
const LOWER_MS = 350;

export function handsRaised(frame, level = RAISED) {
  if (!frame.pose || !frame.hands.length) return false;
  const [left, right] = [frame.pose[3], frame.pose[4]];
  const shoulderY = (left[1] + right[1]) / 2;
  const width = Math.hypot(left[0] - right[0], left[1] - right[1]);
  return frame.hands.some((hand) => hand[0][1] < shoulderY + level * width);
}

// A hand that moves fast is a blur, and the hand finder loses it for much of a sign.
// The body's wrists are still seen then, so they count as well.
const SURE_OF_WRIST = 0.65;
function armsRaised(frame, level) {
  const [left, right] = frame.pose?.slice(3, 5) ?? [];
  if (!left || !frame.wrists) return false;
  const line = (left[1] + right[1]) / 2 + level * Math.hypot(left[0] - right[0], left[1] - right[1]);
  return frame.wrists.some(({ y, sure }) => sure > SURE_OF_WRIST && y < Math.min(1, line));
}

// The same, but steady: it changes only when the hands have clearly moved up or
// down for a moment, so a hand near the line or lost for a frame changes nothing.
export class HandsUp {
  up = false;

  push(frame) {
    const level = this.up ? LOWERED : RAISED;
    if ((handsRaised(frame, level) || armsRaised(frame, level)) === this.up) this.since = null;
    else if (frame.t - (this.since ??= frame.t) >= (this.up ? LOWER_MS : RAISE_MS)) {
      this.up = !this.up;
      this.since = null;
    }
    return this.up;
  }
}

export class Segmenter {
  constructor(onSign) {
    this.onSign = onSign;
    this.reset();
  }

  reset() {
    this.frames = [];
    this.lastRaised = 0;
    this.waitForDrop = false;
  }

  get active() {
    return this.frames.length >= START_FRAMES;
  }

  push(frame) {
    const raised = handsRaised(frame);
    if (this.waitForDrop) {
      if (raised) this.lastRaised = frame.t;
      else if (frame.t - this.lastRaised > END_MS) this.reset();
      return;
    }
    if (raised) {
      this.frames.push(frame);
      this.lastRaised = frame.t;
    } else if (this.active) {
      this.frames.push(frame);
    } else {
      this.frames = [];
    }
    if (!this.active) return;
    const tooLong = frame.t - this.frames[0].t > MAX_MS;
    if (tooLong || frame.t - this.lastRaised > END_MS) this.finish(tooLong);
  }

  finish(stillRaised) {
    const frames = this.frames.filter((f) => f.t <= this.lastRaised);
    const last = this.lastRaised;
    this.reset();
    this.waitForDrop = stillRaised;
    this.lastRaised = last;
    if (last - frames[0].t >= MIN_MS) this.onSign(frames);
  }
}
