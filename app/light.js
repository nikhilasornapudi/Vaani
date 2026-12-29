// Points of light. In the opening they gather into "hello", in every language Vaani
// speaks. In the start box they flow as a wave of sound.

const GREETINGS = ["నమస్తే", "नमस्ते", "வணக்கம்", "নমস্কার", "ನಮಸ್ತೆ", "നമസ്കാരം",
  "Hello", "नमस्कार", "નમસ્તે", "ਸਤਿ ਸ੍ਰੀ ਅਕਾਲ", "ନମସ୍କାର"];
const FONT = (size) => `700 ${size}px "Anek Latin","Anek Devanagari","Anek Tamil","Anek Telugu","Anek Bangla","Anek Kannada","Anek Malayalam","Anek Gujarati","Anek Gurmukhi","Anek Odia",sans-serif`;
const [WIDE, HIGH] = [1200, 460]; // words are drawn this big, then turned into points
const WORD_MS = 3200;
const MOVE_MS = 1500;
const MOST_PIXELS = 9e6;

// Evenly spread points, so the letters have clean edges. In widths of the box, y up.
function wordPoints(text, count) {
  const canvas = Object.assign(document.createElement("canvas"), { width: WIDE, height: HIGH });
  const c = canvas.getContext("2d", { willReadFrequently: true });
  c.font = FONT(100);
  const { width, actualBoundingBoxAscent: up, actualBoundingBoxDescent: down } = c.measureText(text);
  const size = 100 * Math.min((WIDE - 30) / width, (HIGH - 30) / (up + down));
  c.font = FONT(size);
  c.textAlign = "center";
  c.fillText(text, WIDE / 2, HIGH / 2 + ((up - down) / 2) * (size / 100));
  const { data } = c.getImageData(0, 0, WIDE, HIGH);
  const inside = (x, y) => data[(Math.floor(y) * WIDE + Math.floor(x)) * 4 + 3] > 128;
  let ink = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] > 128) ink++;
  const step = Math.sqrt(ink / count) * 0.985;
  const points = [];
  for (let y = step / 2, row = 0; y < HIGH; y += step, row++) {
    for (let x = row % 2 ? step : step / 2; x < WIDE; x += step) {
      const [px, py] = [x + (Math.random() - 0.5) * step * 0.2, y + (Math.random() - 0.5) * step * 0.2];
      if (px < WIDE && py > 0 && py < HIGH && inside(px, py)) points.push([px, py]);
    }
  }
  if (!points.length) return null;
  for (let i = points.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [points[i], points[j]] = [points[j], points[i]];
  }
  while (points.length < count) points.push(points[Math.floor(Math.random() * points.length)]);
  points.length = count;
  // From left to right, like the wave, so every point has only a short way to go.
  points.sort((a, b) => a[0] - b[0]);
  return { step: step / WIDE, points: points.map(([x, y]) => [x / WIDE - 0.5, (HIGH / 2 - y) / WIDE, 0]) };
}

const LANES = 7;
const wavePoints = (count) => ({
  step: 0.0036,
  points: Array.from({ length: count }, (_, i) => [((i + Math.random()) / count - 0.5) * 1.16, i % LANES, 1]),
});

// Where the points wait before the first word.
const cloud = (count) => ({
  step: 0.0036,
  points: Array.from({ length: count }, (_, i) => [((i + Math.random()) / count - 0.5) * 1.1, (Math.random() - 0.5) * 0.5, 0]),
});

const VERTEX = `
precision highp float;
attribute vec3 from, to;
attribute vec4 seed;
attribute float kind; // 0 the wave and the words, 1 the rings, 2 dust
uniform float p, time, ratio, moved, wide;
uniform vec2 steps, size, centre, pointer;
varying vec4 color;
varying float edge;
const vec3 GOLD = vec3(1., .7, .1), MINT = vec3(.45, .9, .82), WHITE = vec3(1., .97, .9);
float part(float a, float b) { return smoothstep(a, b, p); }

vec2 place(vec3 v) {
  if (v.z < .5) return v.xy;
  float x = v.x, lane = v.y / ${(LANES - 1).toFixed(1)} - .5;
  float swell = pow(max(0., cos(x * 2.7)), 1.6);
  float y = sin(x * 15. - time * 2.1 + lane * 1.5) * .085 + sin(x * 29. - time * 3.1 + lane * 2.4) * .032;
  return vec2(x, (y * (1. + lane * .7) + lane * .035) * swell);
}

void main() {
  float unit = wide * .84;
  float angle = seed.x * 6.2832;
  vec2 spoke = vec2(cos(angle), sin(angle));
  float twinkle = .5 + .5 * sin(time * (.8 + seed.y * 1.8) + seed.z * 40.);
  float away = part(.36, .8);
  vec2 at;
  float tint, light, dot_, white = 0.;

  if (kind < .5) {
    // The points leave one after another, which looks like flowing.
    float m = smoothstep(0., 1., clamp(moved * 1.35 - seed.w * .35, 0., 1.));
    vec2 shape = mix(place(from), place(to), m);
    shape.y += sin(seed.x * 30. + time * 2.) * .03 * m * (1. - m) * 4.;
    float burst = smoothstep(0., 1., clamp((p - .08 - seed.w * .07) / .2, 0., 1.));
    float fly = burst * (1. - burst) * 4.;
    float reach = .46 + floor(seed.y * 3.) * .1 + (seed.z - .5) * .05;
    float turned = angle + time * (.05 - .02 * floor(seed.y * 3.));
    vec2 ring = vec2(cos(turned), sin(turned)) * reach * (1. + .012 * sin(angle * 3. + time * .9)) * unit;
    at = mix(shape * wide, ring, burst) + spoke.yx * vec2(1., -1.) * fly * unit * (.08 + seed.y * .3);
    at *= 1. + away * 2.4 * (.5 + seed.y);
    tint = mix(smoothstep(-.04, .04, shape.x), step(.5, seed.z), burst);
    // Gold and mint meet in white, so the colour stays clean in the middle.
    white = mix(1. - smoothstep(0., .3, abs(shape.x)), step(.9, seed.z) * .7, burst);
    light = mix(.9 + .1 * twinkle, .45 + .55 * twinkle, max(burst, .0)) * (1. - part(.68, .84));
    dot_ = mix(clamp(mix(steps.x, steps.y, m) * wide * .98, 1.15, 5.), 1.7 + seed.y * 2.1, burst);
  } else if (kind < 1.5) {
    float n = floor(seed.y * 5.);
    float wander = .03 * sin(angle * 4. + time * .35 + n) + .02 * sin(angle * 7. - time * .25 + n * 2.);
    float reach = .74 + n * .115 + wander + pow(seed.z, 5.) * .32;
    at = spoke * reach * unit * (1. + .1 * part(0., .4) + away * 1.5);
    tint = step(1.5, n);
    light = (.3 + .5 * twinkle) * (1. - n * .1) * (1. - part(.7, .86));
    dot_ = 1.2 + seed.w * 1.1 + away * 1.4;
  } else {
    at = (vec2(seed.x, seed.y) - .5) * size - centre;
    tint = step(.6, seed.z);
    light = .15 + twinkle * .45;
    dot_ = 1.1 + seed.z * 1.2;
  }
  vec2 off = at + centre - pointer;
  float near = length(off);
  if (kind < 1.5) at += off / max(near, 1.) * 22. * smoothstep(80., 0., near);
  color = vec4(mix(mix(GOLD, MINT, tint), WHITE, white), light);
  gl_Position = vec4((at + centre) / size * 2., 0., 1.);
  float pixels = dot_ * ratio + 1.;
  gl_PointSize = pixels;
  edge = 2. / pixels;
}`;

// A sharp round dot, with an edge one pixel soft whatever the zoom.
const FRAGMENT = `
precision mediump float;
varying vec4 color;
varying float edge;
void main() {
  float a = color.a * (1. - smoothstep(1. - edge, 1., length(gl_PointCoord - .5) * 2.));
  gl_FragColor = vec4(color.rgb * a, a);
}`;

function program(gl) {
  const made = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(made, shader);
  }
  gl.linkProgram(made);
  if (!gl.getProgramParameter(made, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(made));
  return made;
}

// Match the screen's real pixels, also when the page is zoomed in or pinched.
export function sharpen(canvas) {
  const [w, h] = [canvas.clientWidth, canvas.clientHeight];
  const wanted = devicePixelRatio * Math.min(visualViewport?.scale ?? 1, 3);
  const ratio = Math.max(1, Math.min(wanted, 4, Math.sqrt(MOST_PIXELS / Math.max(1, w * h))));
  const [width, height] = [Math.round(w * ratio), Math.round(h * ratio)];
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  return { w, h, ratio };
}

// `place(w, h)` gives the width of the words and their centre, from the middle of the canvas.
// With `greetings` they show the words, otherwise the wave.
// Returns draw(now, p, pointer), where p is how far the words have scattered; or null.
export function lights(canvas, { count, around = 0, greetings = false, place, still = false }) {
  const gl = canvas.getContext("webgl", { alpha: true, antialias: false, powerPreference: "low-power" });
  if (!gl) return null;
  const used = program(gl);
  gl.useProgram(used);
  const total = count + around;
  const attribute = (name, length, stride, offset) => {
    const at = gl.getAttribLocation(used, name);
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, length, gl.FLOAT, false, stride * 4, offset * 4);
  };
  const fixed = [];
  for (let i = 0; i < total; i++) {
    fixed.push(Math.random(), Math.random(), Math.random(), Math.random(), i < count ? 0 : i < count + around * 0.93 ? 1 : 2);
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(fixed), gl.STATIC_DRAW);
  attribute("seed", 4, 5, 0);
  attribute("kind", 1, 5, 4);
  const shapes = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, shapes);
  const both = new Float32Array(total * 6);
  let from = greetings ? cloud(count) : wavePoints(count);
  let to = from;
  const send = () => {
    for (let i = 0; i < count; i++) {
      both.set(from.points[i], i * 6);
      both.set(to.points[i], i * 6 + 3);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, shapes);
    gl.bufferData(gl.ARRAY_BUFFER, both, gl.DYNAMIC_DRAW);
  };
  send();
  attribute("from", 3, 6, 0);
  attribute("to", 3, 6, 3);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const at = Object.fromEntries(["p", "time", "ratio", "moved", "wide", "steps", "size", "centre", "pointer"].map((name) => [name, gl.getUniformLocation(used, name)]));

  // The next word is prepared early, after its letters have been downloaded.
  const words = new Map();
  let turn = 0;
  const prepare = (n) => {
    const text = GREETINGS[n];
    if (words.has(n)) return;
    words.set(n, null);
    const wait = new Promise((resolve) => { setTimeout(resolve, 5000); });
    Promise.race([document.fonts.load(FONT(100), text), wait]).catch(() => {}).then(() => words.set(n, wordPoints(text, count)));
  };
  if (greetings) prepare(0);
  let since = -Infinity;
  const next = (now) => {
    const word = words.get(turn);
    if (!word) return; // its letters are still on the way
    [from, to] = [to, word];
    turn = (turn + 1) % GREETINGS.length;
    prepare(turn);
    since = now;
    send();
  };

  return (now, p = 0, pointer = null) => {
    if (greetings && p < 0.08 && now - since > WORD_MS) next(now);
    const { w, h, ratio } = sharpen(canvas);
    const spot = place(w, h);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform1f(at.p, p);
    gl.uniform1f(at.time, still ? 1 : (now / 1000) % 3600);
    gl.uniform1f(at.ratio, ratio);
    gl.uniform1f(at.moved, Math.min(1, (now - since) / MOVE_MS));
    gl.uniform1f(at.wide, spot.wide);
    gl.uniform2f(at.steps, from.step, to.step);
    gl.uniform2f(at.size, w, h);
    gl.uniform2f(at.centre, spot.x, spot.y);
    gl.uniform2f(at.pointer, pointer ? pointer.x - w / 2 : -1e4, pointer ? h / 2 - pointer.y : -1e4);
    gl.drawArrays(gl.POINTS, 0, total);
  };
}

// The wave in the start box. Returns a function that stops them.
export function greet(canvas) {
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const hero = canvas.parentElement.querySelector(".hero");
  let draw = null;
  try {
    draw = lights(canvas, {
      count: innerWidth > 900 ? 6000 : 3600,
      still,
      // In the middle of the space above the words.
      place: (w, h) => {
        const above = hero.offsetTop + hero.firstElementChild.offsetTop;
        return { wide: Math.min(w * 0.78, above * 2.6, 760), x: 0, y: h / 2 - above / 2 };
      },
    });
  } catch {
    // Only decoration.
  }
  let running = Boolean(draw);
  let seen = true;
  const watch = new IntersectionObserver(([entry]) => { seen = entry.isIntersecting; });
  watch.observe(canvas);
  const box = canvas.parentElement;
  let pointer = null;
  box.addEventListener("pointermove", (event) => {
    const { left, top } = canvas.getBoundingClientRect();
    pointer = { x: event.clientX - left, y: event.clientY - top };
  });
  box.addEventListener("pointerleave", () => { pointer = null; });
  const frame = (now) => {
    if (!running) return;
    requestAnimationFrame(frame);
    if (seen) draw(now, 0, still ? null : pointer);
  };
  requestAnimationFrame(frame);
  return () => {
    running = false;
    watch.disconnect();
  };
}
