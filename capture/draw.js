// Draws glowing hands over the camera picture. It runs at the screen's own speed
// and glides between tracked positions, so it stays smooth on slow computers.

const BONES = [
  [0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [5, 9, 10, 11, 12], [9, 13, 14, 15, 16], [13, 17, 18, 19, 20], [0, 17],
];
const TIPS = { 4: "255,122,69", 8: "255,178,26", 12: "255,217,122", 16: "255,150,90", 20: "255,110,130" };
const GLIDE_MS = 38;
const TRAIL_MS = 480;
const LOST_MS = 220;

export class HandPainter {
  constructor(canvas) {
    this.canvas = canvas;
    this.context = canvas.getContext("2d");
    this.hands = {}; // by side: {at, goal, seen, trails}
    this.sparks = [];
    this.glow = this.shown = 1; // set glow to 0 to hide the hands
  }

  start(width, height) {
    Object.assign(this.canvas, { width, height });
    if (this.last) return; // already drawing, and only the size changed
    this.last = performance.now();
    const frame = (now) => {
      if (this.stopped) return;
      this.draw(now, Math.min(now - this.last, 60));
      this.last = now;
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  stop() {
    this.stopped = true;
  }

  set(hands, sides) {
    const { width, height } = this.canvas;
    const now = performance.now();
    hands.forEach((hand, n) => {
      const goal = hand.map((p) => [p.x * width, p.y * height]);
      const known = this.hands[sides[n]];
      if (known && known.seen !== now) Object.assign(known, { goal, seen: now });
      else if (!known) this.hands[sides[n]] = { goal, at: goal.map((p) => [...p]), seen: now, trails: [] };
    });
  }

  // Sparks fly from the hands to where the word appears.
  burst() {
    const { width, height } = this.canvas;
    for (const { at } of Object.values(this.hands)) {
      for (let i = 0; i < 70; i++) {
        const [x, y] = at[i % 21];
        const angle = Math.random() * 7;
        const speed = (0.1 + Math.random() * 0.35) * width / 1000;
        this.sparks.push({
          x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, age: 0, life: 500 + Math.random() * 450,
          tx: width * (0.72 + Math.random() * 0.2), ty: height * (0.8 + Math.random() * 0.08), color: Object.values(TIPS)[i % 5],
        });
      }
    }
  }

  draw(now, step) {
    const { context: c, canvas: { width, height } } = this;
    c.clearRect(0, 0, width, height);
    c.lineCap = c.lineJoin = "round";
    c.globalCompositeOperation = "lighter";
    const unit = width / 260;
    this.shown += (this.glow - this.shown) * (1 - Math.exp(-step / 120));
    for (const [side, hand] of Object.entries(this.hands)) {
      const lost = now - hand.seen;
      if (lost > LOST_MS + TRAIL_MS) {
        delete this.hands[side];
        continue;
      }
      const ease = 1 - Math.exp(-step / GLIDE_MS);
      hand.at.forEach((p, i) => {
        p[0] += (hand.goal[i][0] - p[0]) * ease;
        p[1] += (hand.goal[i][1] - p[1]) * ease;
      });
      if (lost < LOST_MS) hand.trails.push({ now, dots: Object.keys(TIPS).map((i) => [...hand.at[i]]) });
      while (hand.trails.length && now - hand.trails[0].now > TRAIL_MS) hand.trails.shift();
      this.ribbons(hand.trails, now, unit);
      c.globalAlpha = Math.max(0, 1 - lost / LOST_MS / 2) * this.shown;
      this.skeleton(hand.at, unit);
      c.globalAlpha = 1;
    }
    this.sparks = this.sparks.filter((s) => (s.age += step) < s.life);
    for (const s of this.sparks) {
      const pull = (s.age / s.life) ** 2 * 0.16;
      s.vx *= 0.96;
      s.vy *= 0.96;
      s.x += s.vx * step + (s.tx - s.x) * pull;
      s.y += s.vy * step + (s.ty - s.y) * pull;
      c.fillStyle = `rgba(${s.color},${1 - s.age / s.life})`;
      c.beginPath();
      c.arc(s.x, s.y, unit * 0.75, 0, 7);
      c.fill();
    }
    c.globalCompositeOperation = "source-over";
  }

  ribbons(trails, now, unit) {
    Object.values(TIPS).forEach((color, finger) => {
      for (let i = 1; i < trails.length; i++) {
        const life = 1 - (now - trails[i].now) / TRAIL_MS;
        this.context.strokeStyle = `rgba(${color},${life * 0.55 * this.shown})`;
        this.context.lineWidth = unit * 3.4 * life;
        this.context.beginPath();
        this.context.moveTo(...trails[i - 1].dots[finger]);
        this.context.lineTo(...trails[i].dots[finger]);
        this.context.stroke();
      }
    });
  }

  skeleton(points, unit) {
    const { context: c } = this;
    c.beginPath();
    for (const bone of BONES) bone.forEach((i, n) => c[n ? "lineTo" : "moveTo"](...points[i]));
    for (const [style, size] of [["rgba(255,178,26,.12)", 6], ["rgba(255,178,26,.25)", 2.6], ["rgba(255,223,154,.95)", 0.9]]) {
      c.strokeStyle = style;
      c.lineWidth = unit * size;
      c.stroke();
    }
    for (const [tip, color] of Object.entries(TIPS)) {
      c.fillStyle = `rgba(${color},.35)`;
      c.beginPath();
      c.arc(...points[tip], unit * 3, 0, 7);
      c.fill();
      c.fillStyle = "#fff";
      c.beginPath();
      c.arc(...points[tip], unit * 1.1, 0, 7);
      c.fill();
    }
  }
}
