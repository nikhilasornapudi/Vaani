// Finds hands and body in each picture, in its own worker so the page stays smooth.
// This is a classic worker because MediaPipe loads its engine with importScripts.

const CONFIDENCE = 0.4; // the value the ISL word model was trained with
const VENDOR = "/capture/vendor";
const SLOW_MS = 70; // a graphics chip slower than this is worse than the processor
let hands;
let pose;
let body = null;
let count = 0;

async function build(vision, files, delegate) {
  const make = (Kind, model, options) => Kind.createFromOptions(files, {
    baseOptions: { modelAssetPath: `${VENDOR}/${model}`, delegate },
    runningMode: "VIDEO",
    ...options,
  });
  hands = await make(vision.HandLandmarker, "hand_landmarker.task", {
    numHands: 2, minHandDetectionConfidence: CONFIDENCE,
    minHandPresenceConfidence: CONFIDENCE, minTrackingConfidence: CONFIDENCE,
  });
  pose = await make(vision.PoseLandmarker, "pose_landmarker_lite.task", {
    numPoses: 1, minPoseDetectionConfidence: CONFIDENCE,
    minPosePresenceConfidence: CONFIDENCE, minTrackingConfidence: CONFIDENCE,
  });
}

// Time a few blank pictures. The first is slow whatever happens, so it does not count.
function speed() {
  const blank = new OffscreenCanvas(640, 480);
  blank.getContext("2d").fillRect(0, 0, 640, 480);
  let started;
  for (let t = 1; t <= 4; t++) {
    if (t === 2) started = performance.now();
    hands.detectForVideo(blank, t);
    pose.detectForVideo(blank, t);
  }
  return (performance.now() - started) / 3;
}

async function load() {
  const vision = await import(`${VENDOR}/vision_bundle.mjs`);
  const files = await vision.FilesetResolver.forVisionTasks(`${VENDOR}/wasm`);
  try {
    await build(vision, files, "GPU");
    if (speed() < SLOW_MS) return;
    hands.close();
    pose.close();
  } catch {
    // No usable graphics chip.
  }
  await build(vision, files, "CPU");
}

onmessage = async ({ data: { picture, t } }) => {
  try {
    if (!picture) {
      await load();
      return postMessage({ ready: true });
    }
    const found = hands.detectForVideo(picture, t);
    // The body moves slowly, so every second picture is enough.
    if (count++ % 2 === 0 || !body) body = pose.detectForVideo(picture, t).landmarks[0] || null;
    picture.close();
    postMessage({ t, hands: found.landmarks, sides: found.handedness.map((h) => h[0].categoryName), body });
  } catch (error) {
    postMessage({ error: error.message || String(error) });
  }
};
