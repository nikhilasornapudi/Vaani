import { Tracker, cameraMessage } from "../capture/tracker.js";
import { predict } from "../classifier/classifier.js";
import { currentModel } from "../data/store.js";
import { api } from "./api.js";

const $ = (id) => document.getElementById(id);
const REPLY_LIMIT_MS = 25000;
let model = null;
let pending = null; // the phrase waiting for a yes
let busy = false;
let bodySeen = true;

const say = (text) => { $("status").textContent = text; };
const readyMessage = () => (model
  ? "Ready. Sign a phrase."
  : "Tap a phrase to hear it, or open “Teach signs” so Vaani can learn yours.");

function addHistory(who, text) {
  const item = document.createElement("li");
  const small = document.createElement("small");
  small.textContent = who;
  item.append(small, text);
  $("history").prepend(item);
}

function buttons(target, phrases, action) {
  $(target).replaceChildren(...phrases.map((phrase) => {
    const button = document.createElement("button");
    button.textContent = target === "board" ? phrase.label : phrase.text;
    button.onclick = () => action(phrase);
    return button;
  }));
}

function show(phrase, others = []) {
  pending = phrase;
  $("sentence").textContent = phrase ? phrase.text : "";
  $("confirm").hidden = !phrase;
  buttons("others", others, (other) => show(other));
}

async function speak() {
  if (!pending || busy) return;
  const phrase = pending;
  busy = true;
  $("confirm").hidden = true;
  say("Preparing speech…");
  try {
    const result = await api(`/api/speak/${$("language").value}/${phrase.id}`);
    $("sentence").textContent = result.text;
    say("Speaking…");
    const audio = new Audio(`data:audio/wav;base64,${result.audio}`);
    await new Promise((resolve, reject) => {
      audio.onended = resolve;
      audio.onerror = () => reject(new Error("The audio could not be played."));
      audio.play().catch(reject);
    });
    addHistory(phrase.text, result.text);
    say("Spoken. Ready for the next phrase.");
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
  say("Cancelled. Sign again or tap a phrase.");
}

function onSign(frames) {
  if (busy || !model) return;
  try {
    const { accepted, top } = predict(model, frames);
    const [best, ...others] = top.map(({ id, score }) => ({ ...phrases[id], score }));
    if (!accepted) {
      say(pending ? "Not sure about that one. Is this still right?" : "Not sure. Please sign that again.");
    } else if (pending && best.id === "yes") {
      speak();
    } else if (pending && best.id === "no") {
      cancel();
    } else {
      show(best, others);
      say(`Is this right? (${Math.round(best.score * 100)}% sure)`);
    }
  } catch (error) {
    say(error.message);
  }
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
  recorder = new MediaRecorder(stream, { audioBitsPerSecond: 48000 });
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
      const { text } = await api(`/api/reply/${$("language").value}`, {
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
      if (body !== bodySeen && !busy && !pending && model) {
        say(body ? readyMessage() : "Step back so your head and shoulders are in view.");
      }
      bodySeen = body;
    },
  });
  try {
    await tracker.start();
    $("start").hidden = true;
    say(readyMessage());
  } catch (error) {
    $("start").disabled = false;
    say(cameraMessage(error));
  }
};

const config = await api("/data/phrases.json");
const phrases = Object.fromEntries(config.phrases.map((p) => [p.id, p]));
for (const [code, name] of Object.entries(config.languages)) $("language").add(new Option(name, code));
$("language").value = localStorage.getItem("language") || "hi-IN";
$("language").onchange = () => localStorage.setItem("language", $("language").value);
buttons("board", config.phrases, (phrase) => {
  if (busy) return;
  show(phrase);
  speak();
});
model = await currentModel();
$("signconfirm").hidden = !(model?.classes.includes("yes") && model.classes.includes("no"));
const features = await api("/api/config");
$("reply").hidden = !features.replies;
say(features.speech ? readyMessage() : "Speech is not set up on this site yet.");
