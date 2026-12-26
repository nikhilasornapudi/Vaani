// Finds hands and upper body in the webcam picture. Video never leaves the page.

import { drawHands } from "./draw.js";

const POSE_POINTS = [0, 9, 10, 11, 12, 13, 14, 15, 16];
const CONFIDENCE = 0.4; // the value the ISL word model was trained with
const round = (n) => Math.round(n * 1e4) / 1e4;

async function build(vision, files, Kind, model, options) {
  const make = (delegate) => Kind.createFromOptions(files, {
    baseOptions: { modelAssetPath: `/capture/vendor/${model}`, delegate },
    runningMode: "VIDEO",
    ...options,
  });
  try {
    return await make("GPU");
  } catch {
    return make("CPU");
  }
}

// The layout the ISL word model reads: 33 body points, each hand, which hands were seen.
function wordFrame(body, hands, sides) {
  const frame = {
    pose: new Float32Array(33 * 4), left: new Float32Array(63), right: new Float32Array(63), mask: new Float32Array(2),
  };
  body?.forEach((p, i) => frame.pose.set([p.x, p.y, p.z, p.visibility || 0], i * 4));
  hands.forEach((hand, n) => {
    // MediaPipe names hands from the camera's side, so its "Left" is the signer's right.
    const slot = sides[n][0].categoryName === "Left" ? 1 : 0;
    if (frame.mask[slot]) return;
    hand.forEach((p, i) => frame[slot ? "right" : "left"].set([p.x, p.y, p.z], i * 3));
    frame.mask[slot] = 1;
  });
  return frame;
}

export class Tracker {
  constructor({ video, canvas, onFrame }) {
    Object.assign(this, { video, canvas, onFrame });
  }

  async start() {
    // Ask for the camera first, so the prompt appears straight away.
    this.video.srcObject = await navigator.mediaDevices.getUserMedia({
      video: { width: { ideal: 960 }, height: { ideal: 720 }, facingMode: "user" },
    });
    await this.video.play();
    const vision = await import("/capture/vendor/vision_bundle.mjs");
    const files = await vision.FilesetResolver.forVisionTasks("/capture/vendor/wasm");
    [this.hands, this.pose] = await Promise.all([
      build(vision, files, vision.HandLandmarker, "hand_landmarker.task", {
        numHands: 2, minHandDetectionConfidence: CONFIDENCE,
        minHandPresenceConfidence: CONFIDENCE, minTrackingConfidence: CONFIDENCE,
      }),
      build(vision, files, vision.PoseLandmarker, "pose_landmarker_lite.task", {
        numPoses: 1, minPoseDetectionConfidence: CONFIDENCE,
        minPosePresenceConfidence: CONFIDENCE, minTrackingConfidence: CONFIDENCE,
      }),
    ]);
    this.loop();
  }

  loop() {
    const { video } = this;
    if (video.readyState >= 2 && video.currentTime !== this.lastTime) {
      this.lastTime = video.currentTime;
      const now = performance.now();
      const aspect = video.videoWidth / video.videoHeight;
      const points = (list) => list.map((p) => [round(p.x * aspect), round(p.y), round(p.z * aspect)]);
      const found = this.hands.detectForVideo(video, now);
      const body = this.pose.detectForVideo(video, now).landmarks[0];
      this.canvas.width = video.videoWidth;
      this.canvas.height = video.videoHeight;
      drawHands(this.canvas, found.landmarks, now);
      this.onFrame({
        t: Math.round(now),
        hands: found.landmarks.map(points),
        pose: body ? points(POSE_POINTS.map((i) => body[i])) : null,
      }, { frame: wordFrame(body, found.landmarks, found.handedness), aspect });
    }
    requestAnimationFrame(() => this.loop());
  }
}

export function cameraMessage(error) {
  if (error.name === "NotAllowedError") return "Allow camera access in your browser, then try again.";
  if (error.name === "NotFoundError") return "No camera was found.";
  return `Could not start: ${error.message}`;
}
