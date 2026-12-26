import { Tracker, api, cameraMessage } from "./tracker.js";

const $ = (id) => document.getElementById(id);
const TARGET = 20; // samples per phrase
const config = await api("/api/config");
let current = config.phrases[0];
let tracker;

const say = (text) => { $("status").textContent = text; };
const label = (id) => config.phrases.find((p) => p.id === id).label;

function draw(counts) {
  $("sentence").textContent = current.label;
  $("phrases").replaceChildren(...config.phrases.map((phrase) => {
    const button = document.createElement("button");
    const count = document.createElement("b");
    count.textContent = counts[phrase.id];
    button.append(phrase.label, count);
    button.classList.toggle("done", counts[phrase.id] >= TARGET);
    button.setAttribute("aria-pressed", phrase === current);
    button.onclick = () => { current = phrase; tracker?.segmenter.reset(); draw(config.counts); };
    return button;
  }));
}

function update(result) {
  config.counts = result.counts;
  draw(config.counts);
}

$("signer").value = localStorage.getItem("signer") || "";
$("signer").oninput = () => localStorage.setItem("signer", $("signer").value.trim());

async function onSign(frames) {
  const phrase = current;
  try {
    update(await api("/api/samples", { json: { phrase: phrase.id, signer: $("signer").value.trim(), frames } }));
    say(`Saved ${phrase.label} (${config.counts[phrase.id]} of ${TARGET}).`);
  } catch (error) {
    say(`Not saved. ${error.message}`);
  }
}

$("start").onclick = async () => {
  if (!$("signer").value.trim()) {
    $("signer").focus();
    return say("Enter a signer name first. A nickname is fine.");
  }
  $("start").disabled = true;
  say("Starting the camera…");
  tracker = new Tracker({
    video: $("video"),
    canvas: $("canvas"),
    onSign,
    onState: ({ signing }) => $("camera").classList.toggle("signing", signing),
  });
  try {
    await tracker.start();
    $("start").hidden = true;
    $("pause").disabled = false;
    say("Recording. Lower your hands between signs.");
  } catch (error) {
    $("start").disabled = false;
    say(cameraMessage(error));
  }
};

$("pause").onclick = () => {
  tracker.paused = !tracker.paused;
  $("pause").textContent = tracker.paused ? "Resume" : "Pause";
  say(tracker.paused ? "Paused. Nothing is being saved." : "Recording.");
};

$("undo").onclick = async () => {
  try {
    update(await api("/api/samples/last", { method: "DELETE" }));
    say("Removed the last sample.");
  } catch (error) {
    say(error.message);
  }
};

$("train").onclick = async () => {
  $("train").disabled = true;
  say("Training…");
  try {
    const report = await api("/api/train", { method: "POST" });
    say("Trained. Go back to Vaani to try it.");
    const lines = [
      `${Math.round(report.accuracy * 100)}% of held-out samples read correctly (${report.method}).`,
      ...report.mistakes.slice(0, 5).map((m) => `${label(m.sign)} was read as ${label(m.read_as)} ${m.times}×.`),
    ];
    if (report.skipped.length) lines.push(`Too few samples, left out: ${report.skipped.map(label).join(", ")}.`);
    $("report").replaceChildren(...lines.map((line) => {
      const p = document.createElement("p");
      p.textContent = line;
      return p;
    }));
  } catch (error) {
    say(error.message);
  } finally {
    $("train").disabled = false;
  }
};

draw(config.counts);
if (!config.assets) say("Tracking files are missing. Run: python -m capture.setup_assets");
