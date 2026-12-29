// The opening: a hand made of light changes shape as you scroll, bursts into rings,
// and gives way to the page. It is only decoration. It is left out when the visitor
// prefers less motion, when Vaani was installed as an app, and without WebGL.

const SIDE = 400; // shapes are drawn this big, then turned into points
const PER_SHAPE = innerWidth > 900 ? 5200 : 3000;
const AROUND = innerWidth > 900 ? 6500 : 3200;
const $ = (id) => document.getElementById(id);

// ---- The shapes. Orange points are the signer's, green ones the voice.

const SIGN = "#f00";
const VOICE = "#0f0";

function line(c, width, ...points) {
  c.lineWidth = width;
  c.beginPath();
  points.forEach(([x, y], i) => c[i ? "lineTo" : "moveTo"](x, y));
  c.stroke();
}

// Leave a thin gap, so that one finger can be told from the next.
function gap(c, ...points) {
  c.globalCompositeOperation = "destination-out";
  line(c, 5, ...points);
  c.globalCompositeOperation = "source-over";
}

// Round at the top, narrowing to the wrist.
function palm(c, x, y, w, h, corner) {
  c.beginPath();
  c.roundRect(x, y, w, h, [corner, corner, w * 0.46, w * 0.46]);
  c.fill();
}

function openHand(c) {
  line(c, 37, [142, 215], [112, 92]);
  line(c, 39, [183, 200], [178, 52]);
  line(c, 38, [224, 205], [242, 72]);
  line(c, 32, [260, 230], [302, 118]);
  line(c, 42, [160, 305], [108, 250], [54, 202]);
  palm(c, 124, 185, 154, 172, 62);
}

function twoFingers(c) {
  line(c, 42, [168, 215], [122, 58]);
  line(c, 42, [218, 215], [276, 62]);
  palm(c, 122, 192, 158, 164, 58);
  line(c, 38, [252, 212], [254, 262]);
  gap(c, [230, 206], [232, 268], [276, 272]);
  gap(c, [128, 246], [176, 250], [226, 284]);
  gap(c, [140, 296], [188, 290], [222, 300]);
}

function thumbUp(c) {
  line(c, 46, [160, 210], [184, 150], [188, 72]);
  palm(c, 112, 178, 168, 180, 44);
  for (const y of [222, 262, 302]) gap(c, [190, y], [286, y]);
  gap(c, [190, 184], [190, 332]);
  c.strokeStyle = VOICE;
  for (const r of [44, 78, 112]) {
    c.lineWidth = 11;
    c.beginPath();
    c.arc(234, 98, r, -0.75, 0.75);
    c.stroke();
  }
}

// Random points inside a shape: x, y and whether it belongs to the voice.
function pointsFrom(paint) {
  const canvas = Object.assign(document.createElement("canvas"), { width: SIDE, height: SIDE });
  const c = canvas.getContext("2d", { willReadFrequently: true });
  c.lineCap = c.lineJoin = "round";
  c.fillStyle = c.strokeStyle = SIGN;
  paint(c);
  const { data } = c.getImageData(0, 0, SIDE, SIDE);
  const inside = [];
  for (let n = 0; n < SIDE * SIDE; n++) if (data[n * 4 + 3] > 128) inside.push(n);
  return Array.from({ length: PER_SHAPE }, () => {
    const n = inside[Math.floor(Math.random() * inside.length)];
    return [(n % SIDE + Math.random()) / SIDE - 0.5, 0.5 - (Math.floor(n / SIDE) + Math.random()) / SIDE, data[n * 4 + 1] > 128 ? 1 : 0];
  });
}

// ---- The drawing. Every point works out its own place from how far the page has been scrolled.

const VERTEX = `
attribute vec3 open, two, thumb;
attribute vec4 seed;
attribute float kind; // 0 the hand, 1 the rings, 2 dust and waves
uniform float p, time, ratio, high;
uniform vec2 size, pointer;
varying vec4 color;
const vec3 GOLD = vec3(1., .56, .07), MINT = vec3(.45, .9, .82), WHITE = vec3(1., .96, .86);
float part(float a, float b) { return smoothstep(a, b, p); }

void main() {
  float unit = min(size.x * .8, size.y * .56); // the hand's height, in pixels
  float angle = seed.x * 6.2832;
  vec2 round_ = vec2(cos(angle), sin(angle));
  vec2 at;
  float tint, light, dot_;
  float twinkle = .55 + .45 * sin(time * (1. + seed.y * 2.) + seed.z * 40.);
  float burst = part(.5, .66), away = part(.64, .9);

  if (kind < .5) {
    float one = smoothstep(0., 1., clamp((p - .1 - seed.w * .03) / .09, 0., 1.));
    float next = smoothstep(0., 1., clamp((p - .3 - seed.w * .03) / .09, 0., 1.));
    vec2 shape = mix(mix(open.xy, two.xy, one), thumb.xy, next);
    float moving = one * (1. - one) * 4. + next * (1. - next) * 4.;
    shape += round_ * seed.y * .05 * moving;
    float sway = sin(time * .9) * .05 * (1. - moving * .5);
    shape.x += sway * (shape.y + .4);
    float reach = .5 + floor(seed.y * 3.) * .17 + (seed.w - .5) * .1;
    vec2 ring = round_ * reach * (1. + .04 * sin(angle * 5. + time));
    at = mix(shape * 1.15, ring, burst) * unit * (1. + away * 2.4 * (.5 + seed.y));
    tint = mix(thumb.z * next, step(.5, seed.z), burst);
    light = mix(.5 + .5 * twinkle, twinkle, burst) * (1. - part(.74, .92));
    dot_ = mix(1.7 + seed.y * 1.9, 2.4 + seed.y * 3.4, burst);
  } else if (kind < 1.5) {
    float n = floor(seed.y * 5.);
    float wander = .035 * sin(angle * 4. + time * .35 + n) + .02 * sin(angle * 7. - time * .25 + n * 2.);
    float loose = pow(seed.z, 5.) * .32 * (seed.w > .5 ? 1. : -.4);
    float reach = .66 + n * .115 + wander + loose;
    at = round_ * reach * unit * (1. + .06 * part(0., .5) + burst * .16 + away * 1.5);
    tint = step(1.5, n);
    light = (.25 + .5 * twinkle) * (1. - n * .1) * (1. - part(.78, .94)) * (1. + burst * .5);
    dot_ = 1. + seed.w * 1.3 + away * 1.8;
  } else if (seed.w < .14) {
    at = (vec2(seed.x, seed.y) - .5) * size;
    tint = step(.6, seed.z);
    light = twinkle * .7;
    dot_ = 1.2 + seed.z * 1.4;
  } else {
    float x = seed.x - .5;
    float crest = sin(x * 9. + time * .3) * .07 + abs(x) * .28 - .5 + pow(seed.y, 2.) * .2;
    at = vec2(x * size.x, crest * size.y);
    tint = step(.5, seed.x + (seed.z - .5) * .3);
    light = .16 + .2 * twinkle;
    dot_ = 1.1 + seed.z;
  }
  vec2 off = at - pointer;
  float near = length(off);
  if (kind < 1.5) at += off / max(near, 1.) * 26. * smoothstep(90., 0., near);
  vec3 hue = mix(GOLD, MINT, tint);
  color = vec4(mix(hue, WHITE, step(.72, seed.z) * (kind < .5 ? .8 : .25)), light);
  gl_Position = vec4((at + vec2(0., high * size.y)) / size * 2., 0., 1.);
  gl_PointSize = dot_ * ratio * 1.9;
}`;

const FRAGMENT = `
precision mediump float;
varying vec4 color;
void main() {
  float d = length(gl_PointCoord - .5) * 2.;
  float glow = smoothstep(1., .1, d);
  gl_FragColor = vec4(color.rgb * color.a * glow, 0.);
}`;

function program(gl) {
  const made = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, `precision highp float;\n${source}`);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(made, shader);
  }
  gl.linkProgram(made);
  if (!gl.getProgramParameter(made, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(made));
  return made;
}

// Returns a function that draws the scene at a point p of the story, from 0 to 1.
function painter(canvas) {
  const gl = canvas.getContext("webgl", { alpha: true, antialias: false, powerPreference: "low-power" });
  if (!gl) return null;
  const used = program(gl);
  gl.useProgram(used);
  const shapes = [openHand, twoFingers, thumbUp].map(pointsFrom);
  const values = [];
  const count = PER_SHAPE + AROUND;
  for (let i = 0; i < count; i++) {
    for (const shape of shapes) values.push(...(shape[i] ?? [0, 0, 0]));
    values.push(Math.random(), Math.random(), Math.random(), Math.random());
    values.push(i < PER_SHAPE ? 0 : i < PER_SHAPE + AROUND * 0.72 ? 1 : 2);
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(values), gl.STATIC_DRAW);
  let offset = 0;
  for (const [name, length] of [["open", 3], ["two", 3], ["thumb", 3], ["seed", 4], ["kind", 1]]) {
    const place = gl.getAttribLocation(used, name);
    gl.enableVertexAttribArray(place);
    gl.vertexAttribPointer(place, length, gl.FLOAT, false, 14 * 4, offset * 4);
    offset += length;
  }
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE);
  const at = Object.fromEntries(["p", "time", "ratio", "high", "size", "pointer"].map((name) => [name, gl.getUniformLocation(used, name)]));
  return (p, now, pointer) => {
    const ratio = Math.min(devicePixelRatio, 2);
    const [w, h] = [canvas.clientWidth, canvas.clientHeight];
    if (canvas.width !== Math.round(w * ratio)) canvas.width = Math.round(w * ratio);
    if (canvas.height !== Math.round(h * ratio)) canvas.height = Math.round(h * ratio);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.uniform1f(at.p, p);
    gl.uniform1f(at.time, now / 1000);
    gl.uniform1f(at.ratio, ratio);
    gl.uniform1f(at.high, h > w ? 0.06 : 0.03);
    gl.uniform2f(at.size, w, h);
    gl.uniform2f(at.pointer, pointer.x - w / 2, h / 2 - pointer.y);
    gl.drawArrays(gl.POINTS, 0, count);
  };
}

const between = (p, from, to) => Math.min(1, Math.max(0, (p - from) / (to - from)));

// Plays the story. `onPage` is called once, when the page behind it is first needed.
// Returns a function that ends the story at once.
export function tellStory(onPage) {
  const story = $("story");
  let draw = null;
  const unwanted = matchMedia("(prefers-reduced-motion: reduce)").matches || matchMedia("(display-mode: standalone)").matches;
  if (!unwanted) {
    story.hidden = false;
    try {
      draw = painter($("storyCanvas"));
    } catch {
      // No story, then. The page works without it.
    }
  }
  let told = false; // the page has been reached
  const reach = () => {
    if (told) return;
    told = true;
    onPage();
  };
  let ended = false;
  const end = () => {
    if (ended) return;
    ended = true;
    story.hidden = true;
    document.body.classList.remove("telling", "past");
    scrollTo(0, 0);
    reach();
  };
  if (!draw) {
    end();
    return end;
  }

  document.body.style.setProperty("--top", `${document.querySelector("#page header").offsetHeight}px`);
  document.body.classList.add("telling");
  $("storyCanvas").addEventListener("webglcontextlost", end);
  const scene = $("scene");
  const pointer = { x: -1e4, y: -1e4 };
  scene.addEventListener("pointermove", (event) => Object.assign(pointer, { x: event.clientX, y: event.clientY }));
  scene.addEventListener("pointerleave", () => Object.assign(pointer, { x: -1e4, y: -1e4 }));
  let p = 0;
  let last = 0;
  const frame = (now) => {
    if (ended) return;
    requestAnimationFrame(frame);
    const whole = story.offsetHeight - scene.offsetHeight;
    const goal = between(scrollY, 0, whole);
    p += (goal - p) * (1 - Math.exp(-(now - last) / 90)); // follow the scroll softly
    if (Math.abs(goal - p) < 0.0005) p = goal;
    last = now;
    const covered = p < 0.995;
    scene.style.visibility = covered ? "" : "hidden";
    document.body.classList.toggle("past", !covered);
    if (p > 0.8) reach();
    if (!covered) return;
    scene.style.opacity = 1 - between(p, 0.86, 0.98);
    scene.inert = p > 0.86;
    scene.style.pointerEvents = p > 0.86 ? "none" : "";
    const title = between(p, 0.62, 0.7) * (1 - between(p, 0.8, 0.88));
    $("storyTitle").style.opacity = title;
    $("storyTitle").style.transform = `scale(${0.9 + between(p, 0.6, 0.88) * 0.16})`;
    $("cue").style.opacity = 1 - between(p, 0.42, 0.52);
    scene.style.setProperty("--warm", 1 - between(p, 0.48, 0.62));
    draw(p, now, pointer);
  };
  requestAnimationFrame(frame);
  return end;
}
