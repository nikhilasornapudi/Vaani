// The opening animation: a hand turns into sound, and the sound into a greeting,
// each time in another language. That is what Vaani does.

const GREETINGS = ["नमस्ते", "నమస్తే", "வணக்கம்", "ನಮಸ್ತೆ", "নমস্কার", "നമസ്കാരം", "નમસ્તે", "Hello"];
const FONT = '700 100px "Anek Devanagari","Anek Telugu","Anek Tamil","Anek Kannada","Anek Bangla","Anek Malayalam","Anek Gujarati","Anek Latin",sans-serif';
const HOLD = { hand: 2600, wave: 1700, word: 2400 };
const NEXT = { hand: "wave", wave: "word", word: "hand" };
const SIDE = 300; // shapes are drawn this big, then turned into points

function pointsFrom(paint, count) {
  const canvas = new OffscreenCanvas(SIDE, SIDE);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  context.lineCap = context.lineJoin = "round";
  paint(context);
  const { data } = context.getImageData(0, 0, SIDE, SIDE);
  const inside = [];
  for (let i = 3, n = 0; i < data.length; i += 4, n++) if (data[i] > 128) inside.push(n);
  return Array.from({ length: count }, () => {
    const n = inside[Math.floor(Math.random() * inside.length)];
    return [(n % SIDE + Math.random()) / SIDE - 0.5, (Math.floor(n / SIDE) + Math.random()) / SIDE - 0.5];
  });
}

function hand(c) {
  const line = (width, ...points) => {
    c.lineWidth = width;
    c.beginPath();
    points.forEach(([x, y], i) => c[i ? "lineTo" : "moveTo"](x, y));
    c.stroke();
  };
  line(27, [112, 160], [98, 62]);
  line(28, [142, 150], [140, 36]);
  line(27, [172, 155], [181, 54]);
  line(23, [198, 172], [220, 92]);
  line(30, [118, 226], [84, 190], [52, 148]);
  c.beginPath();
  c.roundRect(98, 140, 115, 128, 44);
  c.fill();
}

function word(text) {
  return (c) => {
    c.font = FONT;
    c.font = FONT.replace("100px", `${Math.min(150, (100 * (SIDE - 12)) / c.measureText(text).width)}px`);
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(text, SIDE / 2, SIDE / 2);
  };
}

export function openingAnimation(canvas) {
  const context = canvas.getContext("2d");
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const count = innerWidth > 900 ? 3600 : 1800;
  const dots = Array.from({ length: count }, (_, i) => ({
    x: Math.random() * innerWidth, y: Math.random() * innerHeight, vx: 0, vy: 0, seed: Math.random(), wave: i / count - 0.5,
  }));
  const handPoints = pointsFrom(hand, count);
  let goals = handPoints;
  let stage = "hand";
  let since = null;
  let greeting = 0;
  let tint = 0; // 0 is the signer's colour, 1 the speaker's
  let last = 0;
  let running = true;
  const pointer = { x: -1e4, y: -1e4 };
  canvas.parentElement.addEventListener("pointermove", (event) => {
    const box = canvas.getBoundingClientRect();
    Object.assign(pointer, { x: event.clientX - box.left, y: event.clientY - box.top });
  });

  const frame = (now) => {
    if (!running) return;
    since ??= now;
    if (!still && now - since > HOLD[stage]) {
      stage = NEXT[stage];
      since = now;
      if (stage === "hand") goals = handPoints;
      if (stage === "word") goals = pointsFrom(word(GREETINGS[greeting++ % GREETINGS.length]), count);
    }
    const step = Math.min((now - last) / 16.7, 3);
    last = now;
    const ratio = Math.min(devicePixelRatio, 2);
    const [w, h] = [canvas.clientWidth, canvas.clientHeight];
    if (canvas.width !== Math.round(w * ratio)) canvas.width = Math.round(w * ratio);
    if (canvas.height !== Math.round(h * ratio)) canvas.height = Math.round(h * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, w, h);
    const wide = w > 700; // on a phone the shapes sit above the words, not beside them
    const size = wide ? Math.min(w * 0.44, h * 0.68) : Math.min(w * 0.62, h * 0.26);
    const [cx, cy] = wide ? [w * 0.75, h * 0.47] : [w / 2, h * 0.19];
    tint += ((stage === "hand" ? 0 : stage === "wave" ? 0.5 : 1) - tint) * 0.05 * step;
    const sway = Math.sin(now / 900) * 0.09;
    const color = `${255 - 139 * tint},${178 + 52 * tint},${26 + 183 * tint}`;
    dots.forEach((dot, i) => {
      let [gx, gy] = goals[i];
      if (stage === "wave") {
        const bend = Math.cos(dot.wave * Math.PI);
        gx = dot.wave * 1.12;
        gy = Math.sin(dot.wave * 26 + now / 130) * 0.23 * bend * Math.sin(dot.wave * 9 + now / 420) + (dot.seed - 0.5) * 0.05;
      } else if (stage === "hand") {
        const reach = 0.4 - gy; // the fingers sway more than the wrist
        gx = (gx + sway * reach) * 1.25;
        gy *= 1.25;
      }
      const pull = 0.014 + dot.seed * 0.022;
      dot.vx += (cx + gx * size - dot.x) * pull * step;
      dot.vy += (cy + gy * size - dot.y) * pull * step;
      const [ax, ay] = [dot.x - pointer.x, dot.y - pointer.y];
      const near = ax * ax + ay * ay;
      if (near < 4900) {
        dot.vx += (ax / (near + 80)) * 26 * step;
        dot.vy += (ay / (near + 80)) * 26 * step;
      }
      const drag = 0.8 ** step;
      dot.vx *= drag;
      dot.vy *= drag;
      dot.x += dot.vx * step;
      dot.y += dot.vy * step;
      const shine = 0.5 + 0.5 * Math.abs(Math.sin(now / 700 + dot.seed * 20));
      context.fillStyle = dot.seed > 0.93 ? `rgba(255,255,255,${shine})` : `rgba(${color},${shine})`;
      const dotSize = 1.3 + dot.seed * (wide ? 2.2 : 1.2);
      context.fillRect(dot.x, dot.y, dotSize, dotSize);
    });
    requestAnimationFrame(frame);
  };
  document.fonts.load(FONT, GREETINGS.join("")).catch(() => {});
  requestAnimationFrame(frame);
  return () => { running = false; };
}
