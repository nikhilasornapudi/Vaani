import { HandsUp, Segmenter } from "../capture/segmenter.js";
import { Tracker, cameraMessage as otherMessage } from "../capture/tracker.js";
import { predict } from "../classifier/classifier.js";
import { Gestures } from "../classifier/gestures.js";
import { WordReader, loadWords } from "../classifier/words.js";
import { ownModel } from "../data/store.js";
import { api, need, post } from "./api.js";
import { deviceVoice, hush, listen, play, unlock } from "./audio.js";
import { download } from "./download.js";
import { photograph } from "./photo.js";
import { openingAnimation } from "./particles.js";
import { showAbout } from "./about.js";
import { tellStory } from "./story.js";
import { config, phraseIn, phraseInEnglish, t, useLanguage, wordsIn } from "./text.js";

const $ = (id) => document.getElementById(id);
const PAUSE_MS = 650; // a rest this long after a sign means the sentence is finished
const BODY_MS = 700; // the body may be lost this long before we ask them to step back
const HOLD_MS = 1700; // how long the signer can read the sentence and cancel it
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
let round = 0; // goes up when everything being said or heard is dropped
let pending = null; // a sentence shown to the signer, about to be spoken
let unsure = null; // an unclear sign being worked out
let readingPaper = false;

const live = () => $("stage").classList.contains("live");

// ---- What the page says it is doing

// Details from the server are in English, so other readers get a plain line instead.
const problem = (error) => {
  if (error.offline) return t.offline;
  return error.slow || $("read").value !== "en-IN" ? t.failed : error.message;
};
const cameraMessage = (error) => ({ NotAllowedError: t.camera, NotFoundError: t.nocamera }[error.name] ?? otherMessage(error));

function notify(text) {
  notice = { text, until: performance.now() + 3500 };
  setTimeout(showState, 3600);
  showState();
}

function showState() {
  let text = "";
  if (performance.now() < notice.until) text = notice.text;
  else if (listening) text = listening === "on" ? t.listening : t.writing;
  else if (!live()) text = speaking ? t.speaking : "";
  else if (view.pose === false) text = t.back;
  else if (unsure) text = unsure.asked ? t.maybe : t.watching;
  else if (pending) text = t.check;
  else if (words.length) text = t.lower;
  else if (view.up) text = t.watching;
  else text = speaking ? t.speaking : t.ready;
  if ($("state").textContent !== text) $("state").textContent = text;
  $("state").hidden = !text;
  const { classList } = $("stage");
  classList.toggle("speaking", speaking);
  classList.toggle("listening", Boolean(listening));
  classList.toggle("signing", Boolean(view.up) && !speaking && !listening);
  $("mic").classList.toggle("on", listening === "on");
  $("mic").disabled = speaking || listening === "writing";
  $("micText").textContent = listening === "on" ? t.finish : t.talk;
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
    button.textContent = t.again;
    button.onclick = again;
    item.append(button);
  }
  $("log").append(item);
  showNewest(item);
  return item;
}

// Scroll to the newest message, or to its first line if it is taller than the space.
const showNewest = (item) => { $("log").scrollTop = item.offsetTop - $("log").offsetTop - Math.max(0, $("log").clientHeight - item.offsetHeight); };

function remember(who, said) {
  talk = [...talk, { who, said }].slice(-6);
}

// Speech is fetched once, and as early as possible, so it is ready when it is needed.
const fetched = new Map();
const MOST_KEPT = 60; // so a long conversation does not fill the memory
function fetchSpeech(path) {
  const language = $("language").value;
  const url = `/api/speak/${language}/${path}`;
  if (!fetched.has(url)) {
    const id = path.match(/^phrase\/(.+)/)?.[1];
    const speech = api(url, { patience: VOICE_MS }).catch(async () => {
      // The words are on the page, so they can always be shown.
      fetched.delete(url);
      if (!id) {
        const ids = path.slice("signs/".length).split("~").map(decodeURIComponent);
        const [text, english] = await Promise.all([language, "en-IN"].map((code) => wordsIn(ids, vocabulary, code)));
        return { text, english, language };
      }
      return { text: phraseIn(id, language), english: phraseInEnglish(id), language };
    });
    speech.catch(() => fetched.delete(url));
    fetched.set(url, speech);
    if (fetched.size > MOST_KEPT) fetched.delete(fetched.keys().next().value);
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
  const mine = round;
  speaking = true;
  showState();
  while (mine === round && lines.length) {
    const { speech, signed, again } = lines.shift();
    try {
      const { text, english, audio, language } = await speech;
      if (mine !== round) return;
      const repeat = () => {
        lines.push({ speech, again: true });
        speakLines();
      };
      if (!again) {
        addMessage("sign", text, [english !== text && english, signed && `Signed: ${signed}`], repeat);
        document.querySelector("#log .answers")?.remove();
        remember("signer", english);
      }
      let heard = Boolean(audio);
      if (audio) {
        await play(audio, setLevel, (seconds) => caption(text, seconds)).catch(() => { heard = false; });
        if (mine !== round) return;
      }
      if (!heard) await (deviceVoice(text, language ?? $("language").value) ?? showSilently(text, english));
    } catch (error) {
      if (mine === round) notify(problem(error));
    }
  }
  if (mine !== round) return;
  speaking = false;
  showState();
}

// Drop whatever is being said, fetched or heard. Nothing may hold up an emergency.
function silence() {
  round += 1;
  microphone?.stop();
  microphone = null;
  lines = [];
  speaking = false;
  listening = "";
  hush();
  $("caption").hidden = true;
  forget();
}

const pathFor = (signs) => (signs.length === 1 && signs[0].taught
  ? `phrase/${signs[0].id}`
  : `signs/${signs.map((w) => encodeURIComponent(w.id)).join("~")}`);

// Show the sentence before it is spoken, so a wrong reading is never said aloud
// without a chance to stop it. The voice is fetched meanwhile, so little time is lost.
function askFirst() {
  drop();
  const mine = pending = {};
  showState();
  const show = ({ text, english } = {}) => {
    if (pending !== mine) return;
    // The signer is the one checking, so the words they can read come first.
    const own = $("read").value === "en-IN" ? [english, text] : [text, english];
    $("sentence").textContent = own[0] ?? words.map((w) => w.text).join(" · ");
    $("meaning").textContent = own[1] !== own[0] ? own[1] ?? "" : "";
    $("tray").hidden = true;
    $("caption").hidden = true;
    $("confirm").hidden = false;
    mine.shown = true;
    countDown(true);
  };
  fetchSpeech(pathFor(words)).then(show, () => show());
  setTimeout(() => { if (!mine.shown) show(); }, SLOW_MS); // on a slow connection, show the words meanwhile
}

// The countdown waits while the hands move: they may be adding a word, or reaching
// for a button.
function countDown(on) {
  if (!pending?.shown || pending.counting === on) return;
  pending.counting = on;
  clearTimeout(pending.timer);
  if (on) pending.timer = setTimeout(saySigns, HOLD_MS);
  $("sayNow").style.animation = on ? `fill ${HOLD_MS}ms linear forwards` : "none";
}

function drop() {
  clearTimeout(pending?.timer);
  pending = null;
  $("confirm").hidden = true;
}

function forget() {
  drop();
  settle();
  words = [];
  showWords();
  reader?.reset();
  showState();
}

function saySigns() {
  drop();
  const signs = words;
  words = [];
  showWords();
  say(pathFor(signs), signs.map((w) => w.text).join(" · "));
}

async function talkBack() {
  if (microphone) return microphone.stop();
  if (listening === "on") return silence(); // the browser is still asking about the microphone
  if (speaking || listening) return;
  const mine = round;
  forget();
  listening = "on";
  showState();
  try {
    const opened = await listen(setLevel);
    if (mine !== round) return opened.stop();
    microphone = opened;
    const { blob, heard } = await opened.done;
    if (mine !== round) return;
    microphone = null;
    if (!heard) return notify(t.unheard);
    listening = "writing";
    showState();
    const { text, translation } = await api(`/api/reply/${$("language").value}/${$("read").value}`, {
      method: "POST", headers: { "Content-Type": blob.type }, body: blob,
    });
    if (mine !== round) return;
    if (!text) return notify(t.unheard);
    remember("hearing", text);
    offerAnswers(addMessage("speak", translation || text, [translation && text]));
  } catch (error) {
    if (mine === round) notify(["NotAllowedError", "NotFoundError"].includes(error.name) ? t.mic : problem(error));
  } finally {
    if (mine === round) {
      microphone = null;
      listening = "";
      showState();
      speakLines();
    }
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
  const message = addMessage("paper", t.reading, []);
  message.classList.add("busy");
  try {
    const { blob, url } = await photograph(file);
    const picture = new Image();
    picture.src = url;
    picture.alt = "Your photo of the paper";
    message.prepend(picture);
    $("log").scrollTop = $("log").scrollHeight;
    const language = $("read").value;
    const { job } = await api("/api/paper", {
      method: "POST", headers: { "Content-Type": blob.type }, body: blob, patience: 60000, // a photo is slow to send
    });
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
    summary.textContent = t.written;
    const written = document.createElement("p");
    written.textContent = result.paper;
    all.append(summary, written);
    const care = document.createElement("small");
    care.textContent = result.medicines.length
      ? t.medicines : t.care;
    const medicines = document.createElement("ul");
    medicines.append(...result.medicines.map(({ written, when }) => {
      const item = document.createElement("li");
      item.textContent = written.replace(/(\d)-(?=\d)/g, "$1\u2060-\u2060"); // never split 1-0-1 over two lines
      if (when) item.append(Object.assign(document.createElement("strong"), { textContent: when }));
      return item;
    }));
    if (result.medicines.length) message.append(medicines);
    message.append(care, all);
    remember("signer", `(showed a paper) ${result.english}`);
  } catch (error) {
    message.querySelector("b").textContent = problem(error);
  } finally {
    message.classList.remove("busy");
    readingPaper = false;
    $("paper").disabled = false;
    showNewest(message);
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
  drop(); // a sentence that was about to be spoken goes on with this word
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
const GUESS_MS = 5000;
const SLOW_MS = 2500;
const VOICE_MS = 15000;

function settle() {
  clearTimeout(unsure?.timer);
  unsure = null;
  $("maybe").hidden = true;
}

async function workOut(top) {
  const seen = top.filter((w) => w.score >= LOOK && vocabulary[w.word] && w.word !== words.at(-1)?.id).slice(0, 5);
  if (listening || words.length >= MAX_WORDS) return;
  if (words.length && top[0]?.word === words.at(-1).id) return; // the last sign again, as the hands came down
  if (seen.length < 2) {
    if (!words.length && !speaking) notify(t.missed);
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
    }, { patience: GUESS_MS }));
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
  const up = hands.push(frame);
  tracker.painter.glow = up ? 1 : 0; // resting hands are left alone
  if (frame.pose) bodySeen = frame.t;
  const pose = frame.t - bodySeen < BODY_MS;
  const last = words.at(-1);
  segmenter.push(frame);
  const gesture = gestures.push(up ? frame : { t: frame.t, hands: [] }); // a resting fist is not a thumbs down
  // The end of a sign can look like a thumb, so a thumb counts only if nothing was read yet.
  if (gesture && !(last && last.at > (reader.start ?? Infinity))) {
    reader.skip();
    addWord(gesture);
    if (words.length === 1) askFirst(); // a yes or no needs no waiting
  }
  reader.push(frame.t, wordInput, up).catch((error) => notify(`Sign reading stopped: ${error.message}`));

  if (view.up !== up || view.pose !== pose) {
    Object.assign(view, { up, pose });
    showState();
  }
  if (!reader.resting) restedAt = null;
  else restedAt ??= frame.t;
  countDown(reader.resting);
  if (!words.length || restedAt === null || unsure || pending) return;
  const rested = frame.t - Math.max(restedAt, words.at(-1).at);
  if (rested > 150) fetchSpeech(pathFor(words));
  if (rested > PAUSE_MS) askFirst();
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
const hands = new HandsUp();
let bodySeen = 0;
let reader = null;
let tracker = null;
let restedAt = null; // when the hands came to rest
let taughtModel = null;
let vocabulary = {};
let stopIdle = () => {};
const endStory = tellStory(() => { stopIdle = openingAnimation($("idle")); });
requestAnimationFrame(drawWave);

async function begin(clip) {
  const button = clip ? $("sample") : $("start");
  $("start").disabled = $("sample").disabled = true;
  button.textContent = t.loading;
  $("note").textContent = t.once;
  $("progress").hidden = false;
  unlock();
  try {
    tracker?.stop();
    tracker = new Tracker({
      video: $("video"),
      canvas: $("hands"),
      onFrame,
      onError: (error) => notify(`Hand tracking stopped: ${error.message}`),
      onLost: findCamera,
    });
    const models = download((part) => { $("progress").value = part; });
    const [ask] = await Promise.all([models.then(loadWords), tracker.start(clip, models)]);
    reader = new WordReader(ask, {
      onWord: (word, replaces) => addWord(word, { replaces }),
      onMiss: workOut,
    });
    $("stage").classList.add("live");
    endStory();
    document.body.classList.add("live");
    $("page").classList.add("live");
    scrollTo(0, 0);
    $("hero").inert = true;
    setTimeout(stopIdle, 900); // after it has faded out
    if (clip) await $("video").play();
    else showGuide();
    showState();
  } catch (error) {
    tracker.stop();
    $("start").disabled = $("sample").disabled = false;
    button.textContent = clip ? t.sample : t.retry;
    $("progress").hidden = true;
    $("note").textContent = cameraMessage(error);
  }
}

// The camera was unplugged or another app took it. Keep trying until it is back.
async function findCamera() {
  notify(t.lost);
  try {
    await tracker.watch();
    notify(t.ready);
  } catch {
    setTimeout(findCamera, 2500);
  }
}

function showGuide() {
  $("guide").hidden = false;
  $("guide").firstElementChild.play().catch(() => {});
}

$("start").onclick = () => begin();
const startAtOnce = () => {
  endStory();
  scrollTo(0, 0);
  begin();
};
$("startNow").onclick = startAtOnce;
$("scrollOn").onclick = () => $("page").scrollIntoView({ behavior: "smooth" });
$("sample").onclick = () => begin("/media/sample.mp4");
$("video").onended = () => {
  settle();
  // Let the last sentence be said first.
  const wait = setInterval(() => {
    if (pending || speaking || words.length) return;
    clearInterval(wait);
    $("after").hidden = false;
  }, 300);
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
$("clear").onclick = $("cancel").onclick = forget;
$("sayNow").onclick = saySigns;
$("typing").onsubmit = (event) => {
  event.preventDefault();
  const text = $("typed").value.trim();
  if (!text) return;
  unlock();
  const speech = post(`/api/type/${$("language").value}/${$("read").value}`, { text });
  speech.catch(() => { $("typed").value ||= text; }); // so it need not be typed again
  $("typed").value = "";
  lines.push({ speech });
  speakLines();
};
$("mic").onclick = talkBack;
$("wordlist").onclick = () => $("words").showModal();
$("search").oninput = () => {
  const query = $("search").value.trim().toLowerCase();
  for (const item of $("wordButtons").children) item.hidden = !item.firstChild.textContent.toLowerCase().includes(query);
};

// ---- Emergency. One tap says a line and fills the screen with it, so it still
// works for someone who cannot hear the phone, and without internet.

let shown = "";

function showCard(id) {
  shown = id;
  const own = phraseIn(id, $("read").value);
  $("cardText").textContent = phraseIn(id, $("language").value);
  $("cardText").lang = $("language").value;
  $("cardOwn").textContent = own === $("cardText").textContent ? "" : own;
  $("cardNote").textContent = "";
  if (!$("card").open) $("card").showModal();
  sayUrgently(id);
}

function sayUrgently(id) {
  unlock();
  silence();
  say(`phrase/${id}`);
}

// No voice could be fetched and the device has none, so the words must do.
function showSilently(text, english) {
  if (!$("card").open) {
    shown = "";
    $("cardText").textContent = text;
    $("cardOwn").textContent = english === text ? "" : english;
    $("card").showModal();
  }
  $("cardAgain").hidden = !shown;
  $("cardNote").textContent = t.silent;
}

// Keep the voices for the ready phrases, the urgent ones first.
let saving = "";
async function saveVoices() {
  const language = saving = $("language").value;
  $("saved").hidden = true;
  if (!navigator.serviceWorker) return;
  await navigator.serviceWorker.ready;
  const light = navigator.connection?.saveData || /2g/.test(navigator.connection?.effectiveType ?? "");
  let kept = 0;
  for (const { id } of light ? config.emergency : [...config.emergency, ...config.phrases]) {
    if (saving !== language) return; // they chose another language
    const response = await fetch(`/api/speak/${language}/phrase/${id}`).catch(() => null);
    if (response?.ok) kept += 1;
    if (kept === config.emergency.length) $("saved").hidden = false;
  }
}

$("sos").onclick = () => $("emergency").showModal();
$("deafCard").onclick = () => showCard("em_deaf");
$("cardClose").onclick = () => $("card").close();
$("card").onclose = () => {
  silence();
  $("cardAgain").hidden = false;
};
$("cardAgain").onclick = () => sayUrgently(shown);

const [wordTexts, features, model] = await Promise.all([
  need("/data/words.json"), need("/api/config"), need("/classifier/vendor/ishara/isl_meta.json"),
]);
vocabulary = wordTexts;
for (const [id, fallback] of [["language", "hi-IN"], ["read", "en-IN"]]) {
  for (const [code, name] of Object.entries(config.languages)) $(id).add(new Option(name, code));
  $(id).value = localStorage.getItem(id) || fallback;
}

function showLanguage() {
  const read = $("read").value;
  useLanguage(read);
  $("quick").replaceChildren(...config.phrases.map(({ id, label }) => {
    const button = document.createElement("button");
    button.textContent = read === "en-IN" ? label : phraseIn(id, read);
    button.onclick = () => say(`phrase/${id}`);
    return button;
  }));
  $("lines").replaceChildren(...config.emergency.filter(({ id }) => id !== "em_deaf").map(({ id }) => {
    const button = document.createElement("button");
    button.textContent = phraseIn(id, read);
    button.onclick = () => showCard(id);
    return button;
  }));
  showState();
}

$("emergencyLanguage").replaceChildren(...[...$("language").options].map((o) => new Option(o.text, o.value)));
$("emergencyLanguage").value = $("language").value;
$("read").onchange = () => {
  localStorage.setItem("read", $("read").value);
  showLanguage();
};
$("language").onchange = $("emergencyLanguage").onchange = ({ target }) => {
  $("language").value = $("emergencyLanguage").value = target.value;
  localStorage.setItem("language", target.value);
  drop();
  saveVoices();
};
showLanguage();
showAbout({
  vocabulary,
  start: startAtOnce,
  speak: async (code) => {
    unlock();
    const { audio, text } = await api(`/api/speak/${code}/signs/thank_you`, { patience: VOICE_MS }).catch(() => ({}));
    if (speaking || listening) return;
    if (audio) await play(audio, setLevel, () => {}).catch(() => {});
    else if (text) deviceVoice(text, code);
  },
});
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
$("mic").hidden = $("paper").hidden = $("typing").hidden = !features.replies;
if (!features.speech) notify("Speech is not set up on this site yet.");
taughtModel = await ownModel();

if (features.speech) {
  navigator.serviceWorker?.register("/sw.js").then(saveVoices).catch(() => {}); // only needed without internet
}
