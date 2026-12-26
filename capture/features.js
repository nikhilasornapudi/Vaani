// Turns a sign into a fixed-length list of numbers.
//
// A frame is {t: ms, hands: [21 points, ...], pose: 9 points or null}. Points
// are [x, y, z], with x already multiplied by the video's aspect ratio. Pose
// order: nose, mouth L, mouth R, shoulder L, R, elbow L, R, wrist L, R.

export const STEPS = 12;
export const FRAME_SIZE = 2 * (1 + 2 + 63) + 4; // two hands (seen, position, shape), two elbows
export const SIZE = STEPS * FRAME_SIZE;

const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const half = sorted.length >> 1;
  return sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2;
}

function middlePose(frames) {
  const poses = frames.filter((f) => f.pose).map((f) => f.pose);
  if (!poses.length) throw new Error("Your shoulders need to be in view.");
  return poses[0].map((point, i) => point.map((_, axis) => median(poses.map((p) => p[i][axis]))));
}

// Give each frame hands: [left or null, right or null].
export function arrange(frames) {
  if (frames.length < 2 || frames.length > 600) throw new Error("The sign was too short or too long.");
  const middle = middlePose(frames);
  return frames.map(({ t, hands, pose }) => {
    // Match hands to arms by position: left/right labels flicker.
    const [left, right] = (pose || middle).slice(7, 9);
    const [a, b] = hands;
    let sides = [null, null];
    if (a && b) {
      const straight = distance(a[0], left) + distance(b[0], right);
      const crossed = distance(a[0], right) + distance(b[0], left);
      sides = straight <= crossed ? [a, b] : [b, a];
    } else if (a) {
      sides = distance(a[0], left) <= distance(a[0], right) ? [a, null] : [null, a];
    }
    return { t, hands: sides, pose };
  });
}

// Value at time t, interpolating over frames where it is missing.
function sample(track, t) {
  if (t <= track[0].t) return track[0].v;
  for (let i = 1; i < track.length; i++) {
    const [a, b] = [track[i - 1], track[i]];
    if (t <= b.t) {
      const mix = b.t === a.t ? 1 : (t - a.t) / (b.t - a.t);
      return a.v.map((v, j) => v + (b.v[j] - v) * mix);
    }
  }
  return track.at(-1).v;
}

export function features(arranged) {
  const middle = middlePose(arranged);
  const [left, right] = [middle[3], middle[4]];
  const origin = [(left[0] + right[0]) / 2, (left[1] + right[1]) / 2];
  const scale = distance(left, right);
  if (scale < 1e-3) throw new Error("Face the camera so both shoulders are in view.");
  const place = (p) => [(p[0] - origin[0]) / scale, (p[1] - origin[1]) / scale];

  const tracks = [];
  for (const side of [0, 1]) {
    const seen = arranged.filter((f) => f.hands[side]);
    tracks.push({ size: 1, track: arranged.map((f) => ({ t: f.t, v: [f.hands[side] ? 1 : 0] })) });
    tracks.push({ size: 2, track: seen.map((f) => ({ t: f.t, v: place(f.hands[side][0]) })) });
    tracks.push({ size: 63, track: seen.map((f) => {
      const [wrist, knuckle] = [f.hands[side][0], f.hands[side][9]];
      const size = Math.hypot(...knuckle.map((v, i) => v - wrist[i])) || 1;
      return { t: f.t, v: f.hands[side].flatMap((p) => p.map((v, i) => (v - wrist[i]) / size)) };
    }) });
  }
  tracks.push({ size: 4, track: arranged.filter((f) => f.pose).map((f) => (
    { t: f.t, v: [...place(f.pose[5]), ...place(f.pose[6])] })) });

  const [start, end] = [arranged[0].t, arranged.at(-1).t];
  const out = [];
  for (let step = 0; step < STEPS; step++) {
    const t = start + ((end - start) * step) / (STEPS - 1);
    for (const { size, track } of tracks) {
      out.push(...(track.length ? sample(track, t) : Array(size).fill(0)));
    }
  }
  return Float32Array.from(out);
}
