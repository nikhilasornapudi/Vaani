// Finds hands and upper body in the webcam picture. Video never leaves the page.

import { Segmenter } from "./segmenter.js";

const POSE_POINTS = [0, 9, 10, 11, 12, 13, 14, 15, 16];
const round = (n) => Math.round(n * 1e4) / 1e4;

async function build(vision, Kind, model, options) {
  const { FilesetResolver } = vision;
  const files = await FilesetResolver.forVisionTasks("/static/vendor/wasm");
  const make = (delegate) => Kind.createFromOptions(files, {
    baseOptions: { modelAssetPath: `/static/vendor/${model}`, delegate },
    runningMode: "VIDEO",
    ...options,
  });
  try {
    return await make("GPU");
  } catch {
    return make("CPU");
  }
}

export class Tracker {
  constructor({ video, canvas, onSign, onState }) {
    Object.assign(this, { video, canvas, onState });
    this.segmenter = new Segmenter(onSign);
    this.paused = false;
  }

  async start() {
    const vision = await import("/static/vendor/vision_bundle.mjs");
    this.hands = await build(vision, vision.HandLandmarker, "hand_landmarker.task", { numHands: 2 });
    this.pose = await build(vision, vision.PoseLandmarker, "pose_landmarker_lite.task", { numPoses: 1 });
    this.video.srcObject = await navigator.mediaDevices.getUserMedia({
      video: { width: 640, height: 480, facingMode: "user" },
    });
    await this.video.play();
    this.loop();
  }

  loop() {
    const { video } = this;
    if (video.readyState >= 2 && video.currentTime !== this.lastTime) {
      this.lastTime = video.currentTime;
      const now = performance.now();
      const aspect = video.videoWidth / video.videoHeight;
      const points = (list) => list.map((p) => [round(p.x * aspect), round(p.y), round(p.z * aspect)]);
      const hands = this.hands.detectForVideo(video, now).landmarks;
      const body = this.pose.detectForVideo(video, now).landmarks[0];
      this.draw(hands);
      const frame = {
        t: Math.round(now),
        hands: hands.map(points),
        pose: body ? points(POSE_POINTS.map((i) => body[i])) : null,
      };
      if (this.paused) this.segmenter.reset();
      else this.segmenter.push(frame);
      this.onState?.({ body: !!body, signing: this.segmenter.active });
    }
    requestAnimationFrame(() => this.loop());
  }

  draw(hands) {
    const { canvas, video } = this;
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext("2d");
    context.fillStyle = "#ffb703";
    for (const hand of hands) {
      for (const point of hand) {
        context.beginPath();
        context.arc(point.x * canvas.width, point.y * canvas.height, 4, 0, 7);
        context.fill();
      }
    }
  }
}

export async function api(path, options = {}) {
  if (options.json) {
    options = {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(options.json),
    };
  }
  const response = await fetch(path, options);
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || "Something went wrong. Check the terminal.");
  return body;
}

export function cameraMessage(error) {
  if (error.name === "NotAllowedError") return "Allow camera access in your browser, then try again.";
  if (error.name === "NotFoundError") return "No camera was found.";
  return `Could not start: ${error.message}`;
}
