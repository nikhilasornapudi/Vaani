// Follows hands and upper body in the webcam picture. Video never leaves the device.

import { HandPainter } from "./draw.js";
import { realHands } from "./hands.js";

const POSE_POINTS = [0, 9, 10, 11, 12, 13, 14, 15, 16];
const STUCK_MS = 8000; // with no answer for this long, start the hand finder again
const LOAD_MS = 90000;
const RESTARTS = 3;
const PICTURE_WIDTH = 640; // plenty for tracking, and quicker than the full picture
const round = (n) => Math.round(n * 1e4) / 1e4;

// The layout the ISL word model reads: 33 body points, each hand, which hands were seen.
function wordFrame(body, hands, sides) {
  const frame = {
    pose: new Float32Array(33 * 4), left: new Float32Array(63), right: new Float32Array(63), mask: new Float32Array(2),
  };
  body?.forEach((p, i) => frame.pose.set([p.x, p.y, p.z, p.visibility || 0], i * 4));
  hands.forEach((hand, n) => {
    // MediaPipe names hands from the camera's side, so its "Left" is the signer's right.
    const slot = sides[n] === "Left" ? 1 : 0;
    if (frame.mask[slot]) return;
    hand.forEach((p, i) => frame[slot ? "right" : "left"].set([p.x, p.y, p.z], i * 3));
    frame.mask[slot] = 1;
  });
  return frame;
}

export class Tracker {
  constructor({ video, canvas, onFrame, onError = () => {}, onLost = () => {} }) {
    Object.assign(this, { video, onFrame, onError, onLost, restarts: 0, turn: 0 });
    this.painter = new HandPainter(canvas);
  }

  // Watch the camera, or a clip if one is given. A clip waits for play().
  async watch(clip) {
    const { video } = this;
    if (clip) {
      video.src = clip;
      await new Promise((resolve, reject) => {
        video.onloadeddata = resolve;
        video.onerror = () => reject(new Error("The sample did not load."));
      });
    } else {
      const camera = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 960 }, height: { ideal: 720 }, frameRate: { ideal: 30 }, facingMode: "user" },
      });
      video.removeAttribute("src");
      this.camera?.getTracks().forEach((track) => track.stop());
      this.camera = camera;
      // Unplugged, or taken by another app.
      camera.getVideoTracks()[0].onended = () => this.onLost();
      video.srcObject = camera;
      await video.play();
    }
    this.lastTime = null;
    this.painter.start(video.videoWidth, video.videoHeight);
  }

  // `models` may bring the model files, as blobs by file name.
  async start(clip, models) {
    // Ask for the camera first, so the prompt appears straight away.
    await this.watch(clip);
    this.models = await models;
    await this.work();
    this.watchdog = setInterval(() => this.check(), 1000);
  }

  // Start the worker that finds the hands.
  async work() {
    const turn = ++this.turn;
    const worker = this.worker = new Worker("/capture/detector.js");
    let timer;
    await new Promise((resolve, reject) => {
      timer = setTimeout(() => reject(new Error("Hand tracking did not load.")), LOAD_MS);
      worker.onerror = () => reject(new Error("Hand tracking did not load."));
      worker.onmessage = ({ data }) => (data.ready ? resolve() : reject(new Error(data.error)));
      worker.postMessage({ models: this.models });
    }).finally(() => clearTimeout(timer));
    if (turn !== this.turn) return worker.terminate();
    worker.onmessage = ({ data }) => { if (turn === this.turn) this.receive(data); };
    worker.onerror = () => { if (turn === this.turn) this.restart(); };
    this.asked = null;
    this.ready = true;
    this.send(turn);
  }

  // A frozen or crashed worker is replaced, so signing goes on by itself.
  check() {
    if (this.ready && this.asked && !document.hidden && performance.now() - this.asked > STUCK_MS) this.restart();
  }

  async restart() {
    this.ready = false;
    this.asked = null;
    this.worker.terminate();
    if (++this.restarts > RESTARTS) return this.onError(new Error("reload the page to start it again."));
    try {
      await this.work();
    } catch (error) {
      this.onError(error);
    }
  }

  stop() {
    this.turn += 1;
    this.ready = false;
    clearInterval(this.watchdog);
    this.worker?.terminate();
    this.camera?.getTracks().forEach((track) => track.stop());
    this.painter.stop();
  }

  // Send one picture at a time, always the newest.
  async send(turn = this.turn) {
    if (turn !== this.turn) return;
    const { video } = this;
    if (video.readyState < 2 || video.currentTime === this.lastTime) {
      return requestAnimationFrame(() => this.send(turn));
    }
    this.lastTime = video.currentTime;
    const t = Math.round(performance.now());
    try {
      const picture = await createImageBitmap(video, { resizeWidth: PICTURE_WIDTH });
      if (turn !== this.turn) return picture.close();
      this.asked = performance.now();
      this.worker.postMessage({ picture, t }, [picture]);
    } catch {
      requestAnimationFrame(() => this.send(turn)); // the camera was between pictures
    }
  }

  receive({ error, t, body, ...found }) {
    this.asked = null;
    if (error) return this.restart();
    this.send();
    const aspect = this.video.videoWidth / this.video.videoHeight || 4 / 3;
    const { hands, sides } = realHands(found.hands, found.sides, body, aspect);
    const points = (list) => list.map((p) => [round(p.x * aspect), round(p.y), round(p.z * aspect)]);
    this.painter.set(hands, sides);
    this.onFrame({
      t,
      hands: hands.map(points),
      pose: body ? points(POSE_POINTS.map((i) => body[i])) : null,
      wrists: body && [15, 16].map((i) => ({ y: body[i].y, sure: body[i].visibility ?? 0 })),
    }, { frame: wordFrame(body, hands, sides), aspect });
  }
}

export function cameraMessage(error) {
  if (error.name === "NotAllowedError") return "Allow camera access in your browser, then try again.";
  if (error.name === "NotFoundError") return "No camera was found.";
  return `Could not start: ${error.message}`;
}
