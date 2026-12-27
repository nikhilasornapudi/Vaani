import { Segmenter, handsRaised } from "../capture/segmenter.js";
import { Tracker, cameraMessage } from "../capture/tracker.js";
import { predict } from "../classifier/classifier.js";
import { Gestures } from "../classifier/gestures.js";
import { WordReader, loadWords } from "../classifier/words.js";
import { ownModel } from "../data/store.js";
import { api, post } from "./api.js";
import { listen, play, unlock } from "./audio.js";
import { photograph } from "./photo.js";
import { openingAnimation } from "./particles.js";

const $ = (id) => document.getElementById(id);
const PAUSE_MS = 650; // a rest this long after a sign means the sentence is finished
const MAX_WORDS = 6;

let words = []; // signs read but not spoken yet: {id, text, taught, at}
let lines = []; // sentences waiting to be spoken
let speaking = false;
let listening = ""; // "", "on", or "writing" while the reply is written down
let microphone = null;
let level = 0;
let notice = { text: "", until: 0 };
let view = {}; // what the camera last saw
let talk = []; // the conversation so far, which helps with unclear signs and answers: {who, said}
let unsure = null; // an unclear sign being worked out
let readingPaper = false;

const live = () => $("stage").classList.contains("live");

// ---- What the page says it is doing

function notify(text) {
  notice = { text, until: performance.now() + 3500 };
  setTimeout(showState, 3600);
  showState();
}

function showState() {
  let text = "";
  if (performance.now() < notice.until) text = notice.text;
  else if (listening) text = listening === "on" ? "Listening to them…" : "Writing it down…";
  else if (!live()) text = speaking ? "Speaking…" : "";
  else if (view.pose === false) text = "Step back so I can see your head and shoulders.";
  else if (unsure) text = unsure.asked ? "Did you mean one of these?" : "Working out that sign…";
  else if (words.length) text = "Lower your hands and I'll say it.";
  else if (view.up) text = "Watching…";
  else text = speaking ? "Speaking. You can keep signing." : "Ready. Sign to me.";
  if ($("state").textContent !== text) $("state").textContent = text;
  $("state").hidden = !text;
  const { classList } = $("stage");
  classList.toggle("speaking", speaking);
  classList.toggle("listening", Boolean(listening));
  classList.toggle("signing", Boolean(view.up) && !speaking && !listening);
  $("mic").classList.toggle("on", listening === "on");
  $("mic").disabled = speaking || listening === "writing";
  $("micText").textContent = listening === "on" ? "Listening. Tap to finish" : "Tap to talk back";
}

const setLevel = (value) => {
  level = value;
  document.body.style.setProperty("--level", Math.min(1, value * 5).toFixed(3));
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
  return item;
}

function remember(who, said) {
  talk = [...talk, { who, said }].slice(-6);
}

// Speech is fetched once, and as early as possible, so it is ready when it is needed.
const fetched = new Map();
function fetchSpeech(path) {
  const url = `/api/speak/${$("language").value}/${path}`;
  if (!fetched.has(url)) {
    const speech = api(url);
    speech.catch(() => fetched.delete(url));
    fetched.set(url, speech);
  }
  return fetched.get(url);
}

function say(path, signed) {
  lines.push({ speech: fetchSpeech(path), signed });
  speakLines();
}

// The words light up in time with the voice, and stay a moment to be read.
let captionTimer;
function caption(text, seconds) {
  clearTimeout(captionTimer);
  captionTimer = setTimeout(() => { $("caption").hidden = true; }, seconds * 1000 + 1400);
  $("caption").hidden = false;
  $("caption").replaceChildren(...text.split(/\s+/).flatMap((part, i, all) => {
    const span = document.createElement("span");
    span.textContent = part;
    span.style.animationDelay = `${(i / all.length) * seconds * 0.85}s`;
    return [span, " "];
  }));
}

async function speakLines() {
  if (speaking || listening) return;
  speaking = true;
  showState();
  while (lines.length) {
    const { speech, signed, again } = lines.shift();
    try {
      const { text, english, audio } = await speech;
      const repeat = () => {
        lines.push({ speech, again: true });
        speakLines();
      };
      if (!again) {
        addMessage("sign", text, [english !== text && english, signed && `Signed: ${signed}`], repeat);
        document.querySelector("#log .answers")?.remove();
        remember("signer", english);
      }
      await play(audio, setLevel, (seconds) => caption(text, seconds));
    } catch (error) {
      notify(error.message);
    }
  }
  speaking = false;
  showState();
}

const pathFor = (signs) => (signs.length === 1 && signs[0].taught
  ? `phrase/${signs[0].id}`
  : `signs/${signs.map((w) => encodeURIComponent(w.id)).join("~")}`);

function saySigns() {
  const signs = words;
  words = [];
  showWords();
  say(pathFor(signs), signs.map((w) => w.text).join(" · "));
}

async function talkBack() {
  if (microphone) return microphone.stop();
  if (speaking || listening) return;
  words = [];
  settle();
  showWords();
  reader?.reset();
  listening = "on";
  showState();
  try {
    microphone = await listen(setLevel);
    const { blob, heard } = await microphone.done;
    microphone = null;
    if (!heard) return notify("I didn't hear anything. Try again.");
    listening = "writing";
    showState();
    const { text, translation } = await api(`/api/reply/${$("language").value}/${$("read").value}`, {
      method: "POST", headers: { "Content-Type": blob.type }, body: blob,
    });
    if (!text) return notify("I didn't catch that. Try again.");
    remember("hearing", text);
    offerAnswers(addMessage("speak", translation || text, [translation && text]));
  } catch (error) {
    notify(error.name === "NotAllowedError" ? "Allow microphone access so they can talk back." : error.message);
  } finally {
    microphone = null;
    listening = "";
    showState();
    speakLines();
  }
}

// Sarvam Prism picks the ready phrases that would answer what was just said.
async function offerAnswers(message) {
  const said = talk.at(-1);
  try {
    const { answers } = await post(`/api/answers/${$("read").value}`, { conversation: talk });
    if (!answers.length || talk.at(-1) !== said) return; // already answered
    const row = document.createElement("div");
    row.className = "answers";
    row.setAttribute("role", "group");
    row.setAttribute("aria-label", "Quick answers");
    row.append(...answers.map(({ id, text }) => {
      const button = document.createElement("button");
      button.textContent = text;
      button.onclick = () => {
        row.remove();
        say(`phrase/${id}`);
      };
      return button;
    }));
    message.after(row);
    $("log").scrollTop = $("log").scrollHeight;
  } catch {
    // Quick answers are an extra. The signer can still sign.
  }
}

// ---- Papers

async function showPaper(file) {
  if (!file || readingPaper) return;
  readingPaper = true;
  $("paper").disabled = true;
  const message = addMessage("paper", "Sarvam is reading your photo…", []);
  message.classList.add("busy");
  try {
    const { blob, url } = await photograph(file);
    const picture = new Image();
    picture.src = url;
    picture.alt = "Your photo of the paper";
    message.prepend(picture);
    $("log").scrollTop = $("log").scrollHeight;
    const language = $("read").value;
    const { job } = await api("/api/paper", { method: "POST", headers: { "Content-Type": blob.type }, body: blob });
    let result;
    const until = Date.now() + 90000;
    do {
      if (Date.now() > until) throw new Error("That took too long. Please try again.");
      await new Promise((resolve) => setTimeout(resolve, 1500));
      result = await post(`/api/paper/${job}/${language}`, {});
    } while (result.reading);
    message.querySelector("b").textContent = result.text;
    const all = document.createElement("details");
    const summary = document.createElement("summary");
    summary.textContent = "What is written on it";
    const written = document.createElement("p");
    written.textContent = result.paper;
    all.append(summary, written);
    const care = document.createElement("small");
    care.textContent = result.medicines.length
      ? "Medicines are shown as written. Ask the doctor or pharmacist before you take them."
      : "This can be wrong. Check dates and amounts with a person.";
    const medicines = document.createElement("ul");
    medicines.append(...result.medicines.map(({ written, when }) => {
      const item = document.createElement("li");
      item.textContent = written;
      if (when) item.append(Object.assign(document.createElement("strong"), { textContent: when }));
      return item;
    }));
    if (result.medicines.length) message.append(medicines);
    message.append(care, all);
    remember("signer", `(showed a paper) ${result.english}`);
  } catch (error) {
    message.querySelector("b").textContent = error.message;
  } finally {
    message.classList.remove("busy");
    readingPaper = false;
    $("paper").disabled = false;
    $("log").scrollTop = $("log").scrollHeight;
  }
}

// ---- Reading signs

function showWords() {
  $("tray").hidden = !words.length;
  const shown = new Map([...$("chips").children].map((button) => [button.word, button]));
  $("chips").replaceChildren(...words.map((word) => {
    if (shown.has(word)) return shown.get(word); // so it does not animate again
    const button = document.createElement("button");
    button.word = word;
    button.textContent = word.text;
    button.title = "Remove this word";
    button.onclick = () => {
      words = words.filter((w) => w !== word);
      showWords();
    };
    return button;
  }));
}

function addWord(id, { taught = false, replaces = false } = {}) {
  if (listening || !vocabulary[id]) return;
  if (replaces) words.pop();
  if (words.at(-1)?.id === id || words.length >= MAX_WORDS) return;
  words.push({ id, text: vocabulary[id], taught, at: performance.now() });
  settle();
  $("guide").hidden = true;
  if (words.length === 1) fetchSpeech(pathFor(words));
  tracker.painter.burst();
  showWords();
  showState();
}

// ---- Unclear signs. Sarvam Prism weighs what the sign looked like against the
// conversation. If one word clearly wins it is used. If not, the signer picks.

const LOOK = 0.04; // anything less likely than this is noise
const CLEAR = 0.6;
const ALIKE = 0.5; // the conversation settles it only between signs that looked about as likely
const PICK_MS = 7000;

function settle() {
  clearTimeout(unsure?.timer);
  unsure = null;
  $("maybe").hidden = true;
}

async function workOut(top) {
  const seen = top.filter((w) => w.score >= LOOK && vocabulary[w.word] && w.word !== words.at(-1)?.id).slice(0, 5);
  if (listening || words.length >= MAX_WORDS) return;
  if (seen.length < 2) {
    if (!words.length && !speaking) notify("I missed that sign. Try it again, a little slower.");
    return;
  }
  settle();
  const mine = unsure = {};
  showState();
  let ranked = seen.map((w) => ({ id: w.word, chance: 0 })); // if Prism can't be reached
  try {
    ({ words: ranked } = await post("/api/guess", {
      seen: Object.fromEntries(seen.map((w) => [w.word, w.score])),
      signed: words.map((w) => w.id),
      conversation: talk,
    }));
  } catch {
    // The signer picks.
  }
  if (unsure !== mine) return; // they have moved on
  const looked = seen.find((w) => w.word === ranked[0].id).score;
  if (ranked[0].chance >= CLEAR && looked >= ALIKE * seen[0].score) return addWord(ranked[0].id);
  mine.asked = true;
  mine.timer = setTimeout(() => { settle(); showState(); }, PICK_MS);
  $("maybe").replaceChildren(...ranked.slice(0, 3).map(({ id }) => {
    const button = document.createElement("button");
    button.textContent = vocabulary[id];
    button.onclick = () => addWord(id);
    return button;
  }));
  $("maybe").hidden = false;
  showState();
}

// A sign the visitor taught beats the built-in model's reading of the same movement.
function readTaught(frames) {
  if (!taughtModel || listening) return;
  const { accepted, best } = predict(taughtModel, frames);
  if (!accepted) return;
  words = words.filter((w) => w.at < frames[0].t);
  addWord(best, { taught: true });
}

function onFrame(frame, wordInput) {
  if (listening || !reader) return;
  const up = handsRaised(frame);
  const last = words.at(-1);
  segmenter.push(frame);
  const gesture = gestures.push(frame);
  // The end of a sign can look like a thumb, so a thumb counts only if nothing was read yet.
  if (gesture && !(last && last.at > (reader.start ?? Infinity))) {
    reader.skip();
    addWord(gesture);
    if (words.length === 1) saySigns(); // a yes or no needs no waiting
  }
  reader.push(frame.t, wordInput, up).catch((error) => notify(`Sign reading stopped: ${error.message}`));

  if (view.up !== up || view.pose !== Boolean(frame.pose)) {
    Object.assign(view, { up, pose: Boolean(frame.pose) });
    showState();
  }
  if (!reader.resting) restedAt = null;
  else restedAt ??= frame.t;
  if (!words.length || restedAt === null || unsure) return;
  const rested = frame.t - Math.max(restedAt, words.at(-1).at);
  if (rested > 150) fetchSpeech(pathFor(words));
  if (rested > PAUSE_MS) saySigns();
}

// ---- Ribbons of sound along the bottom of the stage

let height = 0;
function drawWave(now) {
  requestAnimationFrame(drawWave);
  const canvas = $("wave");
  const context = canvas.getContext("2d");
  height += (Math.min(1, level * 5) - height) * 0.18;
  if (canvas.width !== canvas.clientWidth) canvas.width = canvas.clientWidth;
  if (canvas.height !== canvas.clientHeight) canvas.height = canvas.clientHeight;
  const { width: w, height: h } = canvas;
  context.clearRect(0, 0, w, h);
  if (height < 0.01) return;
  const color = listening ? "116,230,209" : "255,178,26";
  context.globalCompositeOperation = "lighter";
  for (let line = 0; line < 5; line++) {
    context.beginPath();
    for (let x = 0; x <= w; x += 6) {
      const middle = Math.sin((Math.PI * x) / w) ** 2;
      const y = Math.sin(x / (46 + line * 17) + now / (190 + line * 60) + line) * Math.sin(x / 210 - now / 700);
      context.lineTo(x, h / 2 + y * middle * height * h * 0.46);
    }
    context.strokeStyle = `rgba(${color},${0.75 - line * 0.13})`;
    context.lineWidth = 5 - line * 0.8;
    context.stroke();
  }
}

// ---- Set up

const segmenter = new Segmenter(readTaught);
const gestures = new Gestures();
let reader = null;
let tracker = null;
let restedAt = null; // when the hands came to rest
let taughtModel = null;
let vocabulary = {};
const stopIdle = openingAnimation($("idle"));
requestAnimationFrame(drawWave);

async function begin(clip) {
  const button = clip ? $("sample") : $("start");
  const label = button.textContent;
  $("start").disabled = $("sample").disabled = true;
  button.textContent = "Getting ready…";
  $("note").textContent = "The first start downloads the sign model, so give it a moment.";
  unlock();
  try {
    tracker = new Tracker({
      video: $("video"), canvas: $("hands"), onFrame, onError: (error) => notify(`Hand tracking stopped: ${error.message}`),
    });
    const [ask] = await Promise.all([loadWords(), tracker.start(clip)]);
    reader = new WordReader(ask, {
      onWord: (word, replaces) => addWord(word, { replaces }),
      onMiss: workOut,
    });
    $("stage").classList.add("live");
    $("hero").inert = true;
    setTimeout(stopIdle, 900); // after it has faded out
    if (clip) await $("video").play();
    else showGuide();
    showState();
  } catch (error) {
    $("start").disabled = $("sample").disabled = false;
    button.textContent = clip ? label : "Try again";
    $("note").textContent = cameraMessage(error);
  }
}

function showGuide() {
  $("guide").hidden = false;
  $("guide").firstElementChild.play().catch(() => {});
}

$("start").onclick = () => begin();
$("sample").onclick = () => begin("/media/sample.mp4");
$("video").onended = () => {
  settle();
  $("after").hidden = false;
};
$("replay").onclick = () => {
  $("after").hidden = true;
  $("video").play();
};
$("useCamera").onclick = async () => {
  try {
    await tracker.watch();
    $("after").hidden = true;
    reader.reset();
    showGuide();
  } catch (error) {
    notify(cameraMessage(error));
  }
};
$("paper").onclick = () => $("photo").click();
$("photo").onchange = () => {
  showPaper($("photo").files[0]);
  $("photo").value = "";
};
$("clear").onclick = () => {
  words = [];
  settle();
  showWords();
  reader.reset();
  showState();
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
  button.onclick = () => say(`phrase/${phrase.id}`);
  return button;
}));
$("wordButtons").replaceChildren(...Object.entries(vocabulary).filter(([id]) => model.classes.includes(id)).map(([id, text]) => {
  const button = document.createElement("button");
  button.textContent = text;
  button.onclick = () => {
    $("words").close();
    say(`signs/${encodeURIComponent(id)}`);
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
$("mic").hidden = $("paper").hidden = !features.replies;
if (!features.speech) notify("Speech is not set up on this site yet.");
taughtModel = await ownModel();
