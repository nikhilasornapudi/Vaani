import { animateHand } from "../capture/draw.js";
import { Segmenter, handsRaised } from "../capture/segmenter.js";
import { Tracker, cameraMessage } from "../capture/tracker.js";
import { predict } from "../classifier/classifier.js";
import { Gestures } from "../classifier/gestures.js";
import { WordReader, loadWords } from "../classifier/words.js";
import { ownModel } from "../data/store.js";
import { api } from "./api.js";
import { listen, play, unlock } from "./audio.js";

const $ = (id) => document.getElementById(id);
const DONE_MS = 1100; // hands down for this long means the sentence is finished
const MISSED_MS = 2200; // the model may still find the word until about now
const MAX_WORDS = 6;

let words = []; // signs read so far: {id, text, taught, at}
let mode = "idle"; // idle, watching, speaking, listening
let handsUpAt = 0;
let freshHands = true; // no word has been read since the hands were last down
let handsRoseAt = 0;
let hint = ""; // shown while waiting for the next sign
let microphone = null;
let level = 0;

const state = (text) => {
  $("state").textContent = text;
  $("state").hidden = !text;
};

function setMode(next, text) {
  mode = next;
  $("stage").classList.toggle("speaking", next === "speaking");
  $("stage").classList.toggle("listening", next === "listening");
  $("stage").classList.remove("signing");
  $("mic").classList.toggle("on", next === "listening");
  $("mic").disabled = next === "speaking";
  $("micText").textContent = next === "listening" ? "Listening. Tap to finish" : "Tap to talk back";
  state(text);
}

const live = () => $("stage").classList.contains("live");
const rest = (text) => {
  segmenter.reset();
  setMode(live() ? "watching" : "idle", text ?? (live() ? "Ready. Sign to me." : ""));
};

// ---- Conversation

function addMessage(side, text, notes, again) {
  document.querySelector("#log .empty")?.remove();
  const item = document.createElement("li");
  item.className = side;
  const main = document.createElement("b");
  main.textContent = text;
  item.append(main);
  for (const note of notes.filter(Boolean)) {
    const small = document.createElement("small");
    small.textContent = note;
    item.append(small);
  }
  if (again) {
    const button = document.createElement("button");
    button.className = "again";
    button.textContent = "Say again";
    button.onclick = again;
    item.append(button);
  }
  $("log").append(item);
  $("log").scrollTop = $("log").scrollHeight;
}

async function playAloud(audio) {
  if (mode === "speaking" || mode === "listening") return;
  setMode("speaking", "Speaking…");
  try {
    await play(audio, (value) => { level = value; });
    rest();
  } catch {
    rest("The sound could not be played.");
  }
}

async function speak(path, signed) {
  if (mode === "speaking" || mode === "listening") return;
  setMode("speaking", "Finding the words…");
  try {
    const result = await api(`/api/speak/${$("language").value}/${path}`);
    addMessage("sign", result.text, [
      result.english !== result.text && result.english, signed && `Signed: ${signed}`,
    ], () => playAloud(result.audio));
    state("Speaking…");
    await play(result.audio, (value) => { level = value; });
    rest();
  } catch (error) {
    rest(error.message);
  }
}

function speakSigns() {
  const said = words;
  words = [];
  showWords();
  if (said.length === 1 && said[0].taught) return speak(`phrase/${said[0].id}`, said[0].text);
  speak(`signs/${said.map((w) => encodeURIComponent(w.id)).join("~")}`, said.map((w) => w.text).join(" · "));
}

async function talkBack() {
  if (microphone) return microphone.stop();
  if (mode === "speaking") return;
  words = [];
  showWords();
  reader?.reset();
  setMode("listening", "Listening to them…");
  try {
    microphone = await listen((value) => {
      level = value;
      $("mic").style.setProperty("--level", Math.min(1, value * 6));
    });
  } catch {
    return rest("Allow microphone access so they can talk back.");
  }
  const { blob, heard } = await microphone.done;
  microphone = null;
  if (!heard) return rest("I didn't hear anything. Try again.");
  setMode("speaking", "Writing it down…");
  try {
    const { text, translation } = await api(`/api/reply/${$("language").value}/${$("read").value}`, {
      method: "POST", headers: { "Content-Type": blob.type }, body: blob,
    });
    if (!text) return rest("I didn't catch that. Try again.");
    addMessage("speak", translation || text, [translation && text]);
    rest(live() ? "Your turn. Sign to me." : "");
  } catch (error) {
    rest(error.message);
  }
}

// ---- Reading signs

function showWords() {
  $("tray").hidden = !words.length;
  $("chips").replaceChildren(...words.map((word) => {
    const button = document.createElement("button");
    button.textContent = word.text;
    button.title = "Remove this word";
    button.onclick = () => {
      words = words.filter((w) => w !== word);
      showWords();
    };
    return button;
  }));
}

function addWord(id, taught = false) {
  if (words.at(-1)?.id === id || words.length >= MAX_WORDS || !vocabulary[id]) return;
  freshHands = false;
  handsRoseAt = 0;
  words.push({ id, text: vocabulary[id], taught, at: performance.now() });
  showWords();
  state("Lower your hands and I'll say it.");
}

// A sign the visitor taught beats the built-in model's reading of the same movement.
function readTaught(frames) {
  if (!taughtModel || mode !== "watching") return;
  const { accepted, best } = predict(taughtModel, frames);
  if (!accepted) return;
  words = words.filter((w) => w.at < frames[0].t);
  addWord(best, true);
}

function onFrame(frame, wordInput) {
  if (mode === "speaking") reader.keep(frame.t, wordInput);
  if (mode !== "watching") return;
  const up = handsRaised(frame);
  if (up) {
    if (frame.t - handsUpAt > MISSED_MS) handsRoseAt = frame.t;
    handsUpAt = frame.t;
    hint = "";
  }
  else if (frame.t - handsUpAt > 300) freshHands = true;
  $("stage").classList.toggle("signing", up);
  if (!frame.pose) state("Step back so I can see your head and shoulders.");
  else if (!words.length) state(up ? "Watching…" : hint || "Ready. Sign to me.");

  segmenter.push(frame);
  const gesture = gestures.push(frame);
  // The end of a sign can look like a held gesture, so gestures need fresh hands.
  if (gesture && freshHands) addWord(gesture);
  reader.push(frame.t, wordInput)
    .then((answer) => { if (answer && mode === "watching") addWord(answer.word); })
    .catch((error) => state(`Sign reading stopped: ${error.message}`));

  if (handsRoseAt && !up && frame.t - handsUpAt > MISSED_MS) {
    if (!words.length && handsUpAt - handsRoseAt > 800) hint = "I missed that sign. Try it again, a little slower.";
    handsRoseAt = 0;
  }
  const last = words.at(-1);
  if (last && !up && frame.t - handsUpAt > DONE_MS && frame.t - last.at > 500) speakSigns();
}

// ---- Wave along the bottom of the stage

function drawWave(ms) {
  const canvas = $("wave");
  const context = canvas.getContext("2d");
  canvas.width = canvas.clientWidth;
  canvas.height = canvas.clientHeight;
  if (level > 0.004) {
    context.fillStyle = mode === "listening" ? "#74e6d1" : "#ffb21a";
    const bars = Math.floor(canvas.width / 9);
    for (let i = 0; i < bars; i++) {
      const middle = Math.sin((Math.PI * i) / bars);
      const height = 3 + Math.min(1, level * 5) * middle * 54 * (0.45 + 0.55 * Math.abs(Math.sin(i * 1.7 + ms / 130)));
      context.fillRect(i * 9 + 2, (canvas.height - height) / 2, 4, height);
    }
  }
  requestAnimationFrame(drawWave);
}

// ---- Set up

const segmenter = new Segmenter(readTaught);
const gestures = new Gestures();
let reader = null;
let taughtModel = null;
let vocabulary = {};
const stopIdle = animateHand($("idle"));
requestAnimationFrame(drawWave);

$("start").onclick = async () => {
  $("start").disabled = true;
  $("start").textContent = "Getting ready…";
  $("note").textContent = "The first start downloads the sign model, so give it a moment.";
  unlock();
  try {
    const tracker = new Tracker({ video: $("video"), canvas: $("hands"), onFrame });
    const [ask] = await Promise.all([loadWords(), tracker.start()]);
    reader = new WordReader(ask);
    stopIdle();
    $("idle").hidden = $("hero").hidden = true;
    $("stage").classList.add("live");
    if (mode === "idle") rest();
  } catch (error) {
    $("start").disabled = false;
    $("start").textContent = "Try again";
    $("note").textContent = cameraMessage(error);
  }
};
$("clear").onclick = () => {
  words = [];
  showWords();
  reader.reset();
  rest();
};
$("mic").onclick = talkBack;
$("wordlist").onclick = () => $("words").showModal();
$("search").oninput = () => {
  const query = $("search").value.trim().toLowerCase();
  for (const item of $("wordButtons").children) item.hidden = !item.firstChild.textContent.toLowerCase().includes(query);
};

const [config, wordTexts, features, model] = await Promise.all([
  api("/data/phrases.json"), api("/data/words.json"), api("/api/config"),
  api("/classifier/vendor/ishara/isl_meta.json"),
]);
vocabulary = wordTexts;
for (const [id, fallback] of [["language", "hi-IN"], ["read", "en-IN"]]) {
  for (const [code, name] of Object.entries(config.languages)) $(id).add(new Option(name, code));
  $(id).value = localStorage.getItem(id) || fallback;
  $(id).onchange = () => localStorage.setItem(id, $(id).value);
}
$("quick").replaceChildren(...config.phrases.map((phrase) => {
  const button = document.createElement("button");
  button.textContent = phrase.label;
  button.onclick = () => speak(`phrase/${phrase.id}`);
  return button;
}));
$("wordButtons").replaceChildren(...Object.entries(vocabulary).filter(([id]) => model.classes.includes(id)).map(([id, text]) => {
  const button = document.createElement("button");
  button.textContent = text;
  button.onclick = () => {
    $("words").close();
    speak(`signs/${encodeURIComponent(id)}`);
  };
  const how = document.createElement("a");
  how.textContent = "how";
  how.href = `https://www.youtube.com/results?search_query=${encodeURIComponent(`Indian Sign Language ISL sign for ${text}`)}`;
  how.target = "_blank";
  how.rel = "noopener";
  how.setAttribute("aria-label", `How to sign ${text}, on YouTube`);
  const item = document.createElement("span");
  item.append(button, how);
  return item;
}));
$("mic").hidden = !features.replies;
if (!features.speech) state("Speech is not set up on this site yet.");
taughtModel = await ownModel();
