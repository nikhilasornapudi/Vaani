import { Tracker, api, cameraMessage } from "./tracker.js";

const $ = (id) => document.getElementById(id);
const REPLY_LIMIT_MS = 25000;
let config;
let pending = null; // the phrase waiting for a yes
let busy = false;
let bodySeen = true;

const say = (text) => { $("status").textContent = text; };

function addHistory(who, text, note = "") {
  const item = document.createElement("li");
  const small = document.createElement("small");
  small.textContent = note ? `${who} · ${note}` : who;
  item.append(small, text);
  $("history").prepend(item);
}

function show(phrase, others = []) {
  pending = phrase;
  $("sentence").textContent = phrase ? phrase.text : "";
  $("confirm").hidden = !phrase;
  $("others").replaceChildren(...others.map((other) => {
    const button = document.createElement("button");
    button.textContent = other.text;
    button.onclick = () => show(other);
    return button;
  }));
}

async function speak() {
  if (!pending || busy) return;
  const phrase = pending;
  busy = true;
  $("confirm").hidden = true;
  say("Preparing speech…");
  try {
    const result = await api("/api/speak", { json: { phrase: phrase.id, language: $("language").value } });
    $("sentence").textContent = result.text;
    say("Speaking…");
    const audio = new Audio(result.audio);
    await new Promise((resolve, reject) => {
      audio.onended = resolve;
      audio.onerror = () => reject(new Error("The audio could not be played."));
      audio.play().catch(reject);
    });
    addHistory("Signed", result.text, phrase.text);
    say("Spoken. Ready for the next sign.");
    pending = null;
  } catch (error) {
    say(error.message);
    $("confirm").hidden = false;
  } finally {
    busy = false;
  }
}

function cancel() {
  if (!pending || busy) return;
  show(null);
  say("Cancelled. Sign again.");
}

async function onSign(frames) {
  if (busy) return;
  busy = true;
  let next;
  try {
    say("Reading the sign…");
    const result = await api("/api/predict", { json: { frames } });
    const [best, ...others] = result.top;
    if (!result.accepted) {
      say(pending ? "Not sure about that one. Is this still right?" : "Not sure. Please sign that again.");
    } else if (pending && best.id === "yes") {
      next = speak;
    } else if (pending && best.id === "no") {
      next = cancel;
    } else {
      show(best, others);
      say(`Is this right? (${Math.round(best.score * 100)}% sure)`);
    }
  } catch (error) {
    say(error.message);
  } finally {
    busy = false;
  }
  next?.();
}

let recorder = null;
async function reply() {
  if (recorder) return recorder.stop();
  let stream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    return say("Allow microphone access to record a reply.");
  }
  const chunks = [];
  recorder = new MediaRecorder(stream);
  const timer = setTimeout(() => recorder?.stop(), REPLY_LIMIT_MS);
  recorder.ondataavailable = (event) => chunks.push(event.data);
  recorder.onstop = async () => {
    clearTimeout(timer);
    const type = recorder.mimeType;
    recorder = null;
    stream.getTracks().forEach((track) => track.stop());
    $("reply").textContent = "Record a spoken reply";
    say("Turning speech into text…");
    try {
      const { text } = await api(`/api/reply?language=${$("language").value}`, {
        method: "POST", headers: { "Content-Type": type }, body: new Blob(chunks, { type }),
      });
      addHistory("Spoken reply", text || "(nothing heard)");
      say("Reply added.");
    } catch (error) {
      say(error.message);
    }
  };
  recorder.start();
  $("reply").textContent = "Stop recording";
  say("Listening…");
}

$("say").onclick = speak;
$("cancel").onclick = cancel;
$("reply").onclick = reply;
document.addEventListener("keydown", (event) => {
  if (event.target.closest("button, select, a")) return;
  if (event.key === "Enter") speak();
  if (event.key === "Escape") cancel();
});

$("start").onclick = async () => {
  $("start").disabled = true;
  say("Starting the camera…");
  const tracker = new Tracker({
    video: $("video"),
    canvas: $("canvas"),
    onSign,
    onState: ({ body, signing }) => {
      $("camera").classList.toggle("signing", signing);
      if (body !== bodySeen && !busy && !pending) {
        say(body ? "Ready. Sign a phrase." : "Step back so your head and shoulders are in view.");
      }
      bodySeen = body;
    },
  });
  try {
    await tracker.start();
    $("start").hidden = true;
    say(config.trained ? "Ready. Sign a phrase." : "Vaani is not trained yet. Open “Record signs” first.");
  } catch (error) {
    $("start").disabled = false;
    say(cameraMessage(error));
  }
};

config = await api("/api/config");
for (const [code, name] of Object.entries(config.languages)) $("language").add(new Option(name, code));
if (!config.assets) say("Tracking files are missing. Run: python -m capture.setup_assets");
else if (config.missing.length) say(`To hear speech, set ${config.missing.join(", ")} in .env.`);
else if (!config.trained) say("Vaani is not trained yet. Open “Record signs” first.");
