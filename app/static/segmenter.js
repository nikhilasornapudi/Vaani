// Decides where a sign starts and ends: from hands going up to hands coming down.
// Recording and live use share this, so the classifier sees the same kind of clip.

const START_FRAMES = 3;
const END_MS = 450;
const MAX_MS = 4000;
const MIN_MS = 300;

export function handsRaised(frame) {
  if (!frame.pose || !frame.hands.length) return false;
  const [left, right] = [frame.pose[3], frame.pose[4]];
  const shoulderY = (left[1] + right[1]) / 2;
  const width = Math.hypot(left[0] - right[0], left[1] - right[1]);
  return frame.hands.some((hand) => hand[0][1] < shoulderY + 1.5 * width);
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
