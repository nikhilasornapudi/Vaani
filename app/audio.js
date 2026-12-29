// Sound in and out, with levels for the animations.

let context;

// Browsers only allow sound after a click, so call this from one.
export function unlock() {
  context ??= new AudioContext();
  return context.resume();
}

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

function meter(source) {
  const analyser = context.createAnalyser();
  analyser.fftSize = 512;
  source.connect(analyser);
  const data = new Uint8Array(analyser.fftSize);
  const level = () => {
    analyser.getByteTimeDomainData(data);
    return Math.sqrt(data.reduce((sum, v) => sum + ((v - 128) / 128) ** 2, 0) / data.length);
  };
  return { analyser, level };
}

let playingNow = null;

// Stop what is being said, so something more urgent can be.
export function hush() {
  playingNow?.stop();
  playingNow = null;
  globalThis.speechSynthesis?.cancel();
}

// Without internet, the phone or computer may have a voice of its own.
export function deviceVoice(text, language) {
  const voice = globalThis.speechSynthesis?.getVoices().find((v) => v.localService && v.lang.replace("_", "-").startsWith(language.slice(0, 2)));
  if (!voice) return null;
  return new Promise((resolve) => {
    const line = Object.assign(new SpeechSynthesisUtterance(text), { voice, lang: voice.lang, rate: 0.9 });
    line.onend = line.onerror = resolve;
    speechSynthesis.speak(line);
    setTimeout(resolve, 4000 + text.length * 150); // some devices never say that they finished
  });
}

// Play base64 audio. Resolves when it ends.
export async function play(base64, onLevel, onStart = () => {}) {
  // The browser may hold sound back, for example during a phone call.
  await Promise.race([unlock(), wait(1500)]);
  if (context.state !== "running") throw new Error("There is no sound right now.");
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const source = context.createBufferSource();
  source.buffer = await context.decodeAudioData(bytes.buffer);
  const { analyser, level } = meter(source);
  analyser.connect(context.destination);
  let playing = true;
  const tick = () => {
    if (!playing) return onLevel(0);
    onLevel(level());
    requestAnimationFrame(tick);
  };
  return new Promise((resolve) => {
    source.onended = () => { playing = false; resolve(); };
    setTimeout(source.onended, source.buffer.duration * 1000 + 3000); // if sound is cut off half way
    playingNow = source;
    source.start();
    onStart(source.buffer.duration);
    tick();
  });
}

const QUIET = 0.018;
const QUIET_MS = 1600; // stop this long after the person stops talking
const LIMIT_MS = 25000;

// Record from the microphone until stop() or a pause in speech.
export async function listen(onLevel) {
  await unlock();
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const { level } = meter(context.createMediaStreamSource(stream));
  const recorder = new MediaRecorder(stream, { audioBitsPerSecond: 48000 });
  const chunks = [];
  recorder.ondataavailable = (event) => chunks.push(event.data);
  const started = performance.now();
  let heard = 0;
  const stop = () => { if (recorder.state !== "inactive") recorder.stop(); };
  const tick = () => {
    if (recorder.state === "inactive") return onLevel(0);
    const now = performance.now();
    const loudness = level();
    onLevel(loudness);
    if (loudness > QUIET) heard = now;
    if ((heard && now - heard > QUIET_MS) || now - started > LIMIT_MS) stop();
    requestAnimationFrame(tick);
  };
  const done = new Promise((resolve) => {
    recorder.onstop = () => {
      stream.getTracks().forEach((track) => track.stop());
      resolve({ blob: new Blob(chunks, { type: recorder.mimeType }), heard: heard > 0 });
    };
  });
  recorder.start();
  tick();
  return { stop, done };
}
