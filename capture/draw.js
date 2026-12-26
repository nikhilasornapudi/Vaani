// Draws glowing hands: the tracked ones, and the one on the opening screen.

const BONES = [
  [0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [5, 9, 10, 11, 12], [9, 13, 14, 15, 16], [13, 17, 18, 19, 20], [0, 17],
];
const TIPS = [4, 8, 12, 16, 20];
const GLOW = "255, 178, 26";
const TRAIL_MS = 420;
let trail = [];

function skeleton(context, points, width) {
  context.lineCap = context.lineJoin = "round";
  const line = (style, size) => {
    context.strokeStyle = style;
    context.lineWidth = size;
    context.beginPath();
    for (const bone of BONES) {
      bone.forEach((i, n) => context[n ? "lineTo" : "moveTo"](...points[i]));
    }
    context.stroke();
  };
  line(`rgba(${GLOW}, .16)`, width * 5);
  line(`rgba(${GLOW}, .3)`, width * 2.4);
  line("#ffdf9a", width);
  context.fillStyle = "#fff";
  for (const i of TIPS) {
    context.beginPath();
    context.arc(...points[i], width * 1.3, 0, 7);
    context.fill();
  }
}

export function drawHands(canvas, hands, now) {
  const context = canvas.getContext("2d");
  const { width, height } = canvas;
  const placed = hands.map((hand) => hand.map((p) => [p.x * width, p.y * height]));
  trail.push({ now, dots: placed.flatMap((hand) => TIPS.map((i) => hand[i])) });
  trail = trail.filter((t) => now - t.now < TRAIL_MS);
  for (const { now: then, dots } of trail) {
    const life = 1 - (now - then) / TRAIL_MS;
    context.fillStyle = `rgba(${GLOW}, ${life * 0.45})`;
    for (const dot of dots) {
      context.beginPath();
      context.arc(...dot, (life * width) / 130, 0, 7);
      context.fill();
    }
  }
  for (const hand of placed) skeleton(context, hand, width / 260);
}

// How far each finger is curled, thumb first: 0 is straight, 1 is closed.
// An open hand rippling its fingers, so it does not look like a sign to copy.
const SHAPES = [
  [0.5, 0, 0, 0, 0], [0.5, 0, 0, 0.08, 0.2], [0.55, 0.04, 0.05, 0.12, 0.1], [0.7, 0.16, 0.06, 0, 0],
];
const FINGERS = [ // base x, base y, direction, bone lengths
  [-0.2, -0.12, -0.95, [0.2, 0.17, 0.14]], [-0.17, -0.5, -0.16, [0.25, 0.16, 0.13]],
  [-0.01, -0.54, -0.02, [0.28, 0.18, 0.14]], [0.14, -0.5, 0.12, [0.25, 0.17, 0.13]],
  [0.27, -0.42, 0.28, [0.19, 0.12, 0.11]],
];

function shapeAt(seconds) {
  const step = seconds / 0.9;
  const at = Math.floor(step);
  const mix = Math.min(1, step - at);
  const ease = mix * mix * (3 - 2 * mix);
  const [from, to] = [SHAPES[at % SHAPES.length], SHAPES[(at + 1) % SHAPES.length]];
  return from.map((v, i) => v + (to[i] - v) * ease);
}

// A hand that moves by itself. Decoration only.
export function animateHand(canvas) {
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let running = true;
  const frame = (ms) => {
    if (!running) return;
    const ratio = Math.min(devicePixelRatio, 2);
    const { clientWidth: w, clientHeight: h } = canvas;
    canvas.width = w * ratio;
    canvas.height = h * ratio;
    const seconds = still ? 0 : ms / 1000;
    const curls = shapeAt(seconds);
    const wide = w > 700; // on a phone the hand sits above the words, not beside them
    const size = Math.min(w * (wide ? 0.5 : 0.75), h * (wide ? 0.62 : 0.2)) * ratio;
    const sway = Math.sin(seconds * 0.8) * 0.12;
    const place = ([x, y]) => [
      canvas.width * (wide ? 0.74 : 0.5) + (x * Math.cos(sway) - y * Math.sin(sway)) * size,
      canvas.height * (wide ? 0.82 : 0.27) + (x * Math.sin(sway) + y * Math.cos(sway)) * size,
    ];
    const points = [[0.03, 0]];
    FINGERS.forEach(([x, y, direction, bones], finger) => {
      let [px, py, angle] = [x, y, direction];
      points.push([px, py]);
      for (const bone of bones) {
        angle += curls[finger] * (finger ? 1.15 : 0.75) * (finger ? (finger < 3 ? 1 : -1) : 1);
        const seen = bone * (1 - curls[finger] * 0.35); // a curled finger points at the viewer
        px += Math.sin(angle) * seen;
        py -= Math.cos(angle) * seen;
        points.push([px, py]);
      }
    });
    skeleton(canvas.getContext("2d"), points.map(place), size / 70);
    if (!still) requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  return () => { running = false; };
}
