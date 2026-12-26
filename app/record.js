import { Tracker, cameraMessage } from "../capture/tracker.js";
import { Segmenter } from "../capture/segmenter.js";
import { features, arrange } from "../capture/features.js";
import { OTHER } from "../classifier/classifier.js";
import * as store from "../data/store.js";
import { api } from "./api.js";

const $ = (id) => document.getElementById(id);
const TARGET = 20; // samples per phrase
const config = await api("/data/phrases.json");
const phrases = [...config.phrases, { id: OTHER, label: "Other movement" }];
const known = new Set(phrases.map((p) => p.id));
const added = []; // keys saved in this visit, for Undo
let samples = await store.allSamples();
let current = phrases[0];
let tracker;
let paused = false;
const segmenter = new Segmenter((frames) => onSign(frames));

const say = (text) => { $("status").textContent = text; };
const label = (id) => phrases.find((p) => p.id === id).label;
const count = (id) => samples.filter((s) => s.phrase === id).length;

function draw() {
  $("sentence").textContent = current.label;
  $("phrases").replaceChildren(...phrases.map((phrase) => {
    const button = document.createElement("button");
    const total = document.createElement("b");
    total.textContent = count(phrase.id);
    button.append(phrase.label, total);
    button.classList.toggle("done", count(phrase.id) >= TARGET);
    button.setAttribute("aria-pressed", phrase === current);
    button.onclick = () => { current = phrase; segmenter.reset(); draw(); };
    return button;
  }));
}

async function refresh() {
  samples = await store.allSamples();
  draw();
}

// Run an action and show any error on the page.
const guarded = (action) => async () => {
  try {
    await action();
  } catch (error) {
    say(error.message);
  }
};

function download(name, data) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: "application/json" }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

$("signer").value = localStorage.getItem("signer") || "";
$("signer").oninput = () => localStorage.setItem("signer", $("signer").value.trim());

async function onSign(frames) {
  const phrase = current;
  const signer = $("signer").value.trim() || "unnamed";
  try {
    features(arrange(frames)); // refuse samples that training could not use
    added.push(await store.addSample({ phrase: phrase.id, signer, frames }));
    await refresh();
    say(`Saved ${phrase.label} (${count(phrase.id)} of ${TARGET}).`);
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
  const camera = new Tracker({
    video: $("video"),
    canvas: $("canvas"),
    onFrame: (frame) => {
      if (!paused) segmenter.push(frame);
      $("camera").classList.toggle("signing", segmenter.active);
    },
    onError: (error) => say(`Hand tracking stopped: ${error.message}`),
  });
  try {
    await camera.start();
    tracker = camera;
    $("start").hidden = true;
    $("pause").disabled = false;
    say("Recording. Lower your hands between signs.");
  } catch (error) {
    $("start").disabled = false;
    say(cameraMessage(error));
  }
};

function pause(on) {
  paused = on;
  segmenter.reset();
  $("pause").textContent = on ? "Resume" : "Pause";
}

$("pause").onclick = () => {
  pause(!paused);
  say(paused ? "Paused. Nothing is being saved." : "Recording.");
};

$("undo").onclick = guarded(async () => {
  if (!added.length) return say("Nothing to undo from this visit.");
  await store.removeSample(added.pop());
  await refresh();
  say("Removed the last sample.");
});

function lines(texts) {
  $("report").replaceChildren(...texts.map((text) => {
    const p = document.createElement("p");
    p.textContent = text;
    return p;
  }));
}

$("train").onclick = () => {
  if (tracker) pause(true);
  $("train").disabled = true;
  lines([]);
  say("Training…");
  const worker = new Worker("/classifier/worker.js", { type: "module" });
  const finish = (message) => {
    say(message);
    $("train").disabled = false;
    worker.terminate();
  };
  worker.onerror = () => finish("Training stopped unexpectedly.");
  worker.onmessage = async ({ data: { error, model, report } }) => {
    if (error) return finish(error);
    if (model) {
      await store.saveModel(model);
      return say("Trained, and ready to try. Now measuring how accurate it is…");
    }
    finish("Trained. Go back to the conversation to try it.");
    const text = [
      `${Math.round(report.accuracy * 100)}% of ${report.samples} samples were read correctly when held back from training.`,
      report.signers > 1
        ? `Each of the ${report.signers} signers was tested on a model that had not seen them.`
        : "All samples are from one signer, so expect a lower score for other people.",
      ...report.mistakes.slice(0, 5).map((m) => `${label(m.sign)} was read as ${label(m.readAs)} ${m.times}×.`),
    ];
    if (report.skipped.length) text.push(`Too few samples, left out: ${report.skipped.map(label).join(", ")}.`);
    lines(text);
  };
  worker.postMessage(samples);
};

$("export").onclick = () => {
  if (!samples.length) return say("There are no samples to download yet.");
  download(`vaani-samples-${($("signer").value.trim() || "unnamed").replace(/\W+/g, "-")}.json`, samples);
};

$("import").onclick = () => $("files").click();
$("files").onchange = guarded(async () => {
  const incoming = [];
  for (const file of $("files").files) incoming.push(...JSON.parse(await file.text()));
  $("files").value = "";
  const existing = new Set(samples.map((s) => JSON.stringify(s)));
  const fresh = incoming.filter((s) => {
    if (!known.has(s.phrase) || typeof s.signer !== "string") return false;
    features(arrange(s.frames));
    return !existing.has(JSON.stringify(s));
  });
  if (fresh.length) await store.addSamples(fresh);
  await refresh();
  say(`Added ${fresh.length} samples. Skipped ${incoming.length - fresh.length}.`);
});

$("clear").onclick = guarded(async () => {
  if (!confirm("Delete all samples and the trained model from this browser?")) return;
  await store.clearAll();
  added.length = 0;
  await refresh();
  lines([]);
  say("Everything was deleted from this browser.");
});

draw();
