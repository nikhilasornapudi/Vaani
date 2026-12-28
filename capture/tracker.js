// Follows hands and upper body in the webcam picture. Video never leaves the device.

import { HandPainter } from "./draw.js";

const POSE_POINTS = [0, 9, 10, 11, 12, 13, 14, 15, 16];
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
  constructor({ video, canvas, onFrame, onError = () => {} }) {
    Object.assign(this, { video, onFrame, onError });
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
    const files = await models;
    this.worker = new Worker("/capture/detector.js");
    await new Promise((resolve, reject) => {
      this.worker.onerror = () => reject(new Error("Hand tracking did not load."));
      this.worker.onmessage = ({ data }) => (data.ready ? resolve() : reject(new Error(data.error)));
      this.worker.postMessage({ models: files });
    });
    this.worker.onmessage = ({ data }) => this.receive(data);
    this.send();
  }

  // Send one picture at a time, always the newest.
  async send() {
    const { video } = this;
    if (video.readyState < 2 || video.currentTime === this.lastTime) {
      return requestAnimationFrame(() => this.send());
    }
    this.lastTime = video.currentTime;
    const t = Math.round(performance.now());
    try {
      const picture = await createImageBitmap(video, { resizeWidth: PICTURE_WIDTH });
      this.worker.postMessage({ picture, t }, [picture]);
    } catch {
      requestAnimationFrame(() => this.send()); // the camera was between pictures
    }
  }

  receive({ error, t, hands, sides, body }) {
    if (error) return this.onError(new Error(error));
    this.send();
    const aspect = this.video.videoWidth / this.video.videoHeight;
    const points = (list) => list.map((p) => [round(p.x * aspect), round(p.y), round(p.z * aspect)]);
    this.painter.set(hands, sides);
    this.onFrame({
      t,
      hands: hands.map(points),
      pose: body ? points(POSE_POINTS.map((i) => body[i])) : null,
    }, { frame: wordFrame(body, hands, sides), aspect });
  }
}

export function cameraMessage(error) {
  if (error.name === "NotAllowedError") return "Allow camera access in your browser, then try again.";
  if (error.name === "NotFoundError") return "No camera was found.";
  return `Could not start: ${error.message}`;
}
