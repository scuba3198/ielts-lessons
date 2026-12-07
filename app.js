"use strict";

const MANIFEST_URL = "lessons/index.json";
const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DEFAULT_SECONDS = 20;
const TICK_MS = 100;
const FILE_MESSAGE =
  "You opened this page from disk (file://). Browsers block fetch for local files, so the lesson cannot load. Start a web server in this folder and open the page through it. lessons/FORMAT.md has the command.";
const PRACTICE_STEPS = [
  { instruction: "Ask the class to answer the question.", action: "Show answer" },
  { instruction: "Now ask the class for a reason.", action: "Show reason" },
  { instruction: "Ask the class to join them into one sentence.", action: "Show full sentence" },
  { instruction: "Say the sentence together, then go to the next question.", action: "Done" },
];

const dom = {
  app: document.getElementById("app"),
  back: document.getElementById("back"),
  title: document.getElementById("lesson-title"),
  part: document.getElementById("lesson-part"),
  pickerWrap: document.getElementById("picker-wrap"),
  picker: document.getElementById("picker"),
  modes: document.getElementById("modes"),
  modeButtons: [...document.querySelectorAll("[data-mode]")],
  scoring: document.getElementById("scoring"),
  hint: document.getElementById("mode-hint"),
};

let lesson = null;
let lessonModule = null;
let worksheet = { status: "closed", index: 0 };
let practiceDrills = [];
// Visible modes in button order. The number keys follow this order, so a lesson with no Practice mode still reads 1, 2.
let modeOrder = ["lesson"];
let scoringIndex = -1;
let route = { mode: "lesson", index: 0 };
const lastIndex = { lesson: 0, drill: 0, practice: 0 };
let drillState = { phase: "idle", total: DEFAULT_SECONDS, remaining: DEFAULT_SECONDS, deadline: 0, timer: 0 };
let practiceStep = 0;
let chapterView = 0;
let pendingView = null;
let ui = {};

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else if (key === "onclick") node.addEventListener("click", value);
    else node.setAttribute(key, value === true ? "" : String(value));
  }
  node.append(...children.filter((child) => child !== null && child !== undefined && child !== false));
  return node;
}

function button(label, key, onclick, options = {}) {
  return el(
    "button",
    { type: "button", class: options.primary ? "btn btn-primary" : "btn", "data-key": key, disabled: options.disabled, onclick },
    label,
  );
}

function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isText(value) {
  return typeof value === "string" && value.trim() !== "";
}

function validateManifest(data) {
  if (!Array.isArray(data) || data.length === 0) return [`${MANIFEST_URL}: must be an array with at least one lesson`];
  const moduleIds = MODULES.map((m) => m.id);
  return data.flatMap((entry, n) => {
    if (!isObject(entry)) return [`${MANIFEST_URL}[${n}]: must be an object like { "id": "...", "module": "..." }`];
    const problems = [];
    if (typeof entry.id !== "string" || !ID_PATTERN.test(entry.id))
      problems.push(`${MANIFEST_URL}[${n}].id: must be a lesson id of lowercase letters, digits, and hyphens`);
    if (!moduleIds.includes(entry.module))
      problems.push(`${MANIFEST_URL}[${n}].module: must be one of ${moduleIds.join(", ")}`);
    return problems;
  });
}

function validateLesson(data, source) {
  if (!isObject(data)) return [`${source}: must be a JSON object`];
  const problems = [];
  const check = (ok, path, message) => {
    if (!ok) problems.push(`${source} ${path}: ${message}`);
  };
  const text = "must be a non-empty string";

  check(isText(data.title), "title", text);
  check(isText(data.part), "part", text);
  const files = data.worksheet === undefined ? [] : [].concat(data.worksheet);
  check(
    data.worksheet === undefined || (files.length > 0 && files.every(isText)),
    "worksheet",
    `${text}, or a non-empty list of them. Or leave it out`,
  );
  const isCredit = (credit) => isObject(credit) && isText(credit.author) && isText(credit.source);
  const creditOk = Array.isArray(data.credit)
    ? Array.isArray(data.worksheet) && data.credit.length === files.length && data.credit.every((credit) => credit === null || isCredit(credit))
    : isCredit(data.credit) && !Array.isArray(data.worksheet);
  check(
    data.credit === undefined || (files.length > 0 && creditOk),
    "credit",
    `must be { "author": "...", "source": "..." } with both as non-empty strings, and the lesson must name its "worksheet". With a list of worksheets, give a list of the same length, using null for a worksheet with no credit. Or leave it out`,
  );
  // An item names the worksheet it came from. With one worksheet the name is implied.
  const checkSource = (item, at) => {
    check(
      item.source === undefined || (isText(item.source) && files.length > 0),
      `${at}.source`,
      `${text}, and the lesson must name its "worksheet". Or leave it out`,
    );
    if (item.source !== undefined && files.length > 1) {
      check(
        findWorksheet(item.worksheet, files) !== undefined,
        `${at}.worksheet`,
        "the lesson has several worksheets, so an item with a source must name which one, using the file name or path from the lesson's worksheet list",
      );
    }
  };

  if (!Array.isArray(data.chapters) || data.chapters.length === 0) {
    check(false, "chapters", "must be an array with at least one chapter");
  } else {
    data.chapters.forEach((chapter, i) => {
      const at = `chapters[${i}]`;
      if (!isObject(chapter)) return check(false, at, "must be an object");
      check(isText(chapter.title), `${at}.title`, text);
      check(chapter.summary === undefined || isText(chapter.summary), `${at}.summary`, `${text}, or leave it out`);
      checkSource(chapter, at);
      check(chapter.spoiler === undefined || typeof chapter.spoiler === "boolean", `${at}.spoiler`, "must be true or false, or left out");
      if (!Array.isArray(chapter.keyPoints) || chapter.keyPoints.length === 0) {
        check(false, `${at}.keyPoints`, "must be an array with at least one string");
      } else {
        chapter.keyPoints.forEach((point, n) => check(isText(point), `${at}.keyPoints[${n}]`, text));
      }
      if (!Array.isArray(chapter.sampleAnswers)) {
        check(false, `${at}.sampleAnswers`, "must be an array. Use [] when the chapter has none");
      } else {
        chapter.sampleAnswers.forEach((sample, n) => {
          const sat = `${at}.sampleAnswers[${n}]`;
          if (!isObject(sample)) return check(false, sat, "must be an object");
          check(sample.question === undefined || isText(sample.question), `${sat}.question`, `${text}, or leave it out`);
          check(isText(sample.answer), `${sat}.answer`, text);
        });
      }
      if (chapter.criteria !== undefined) {
        if (!Array.isArray(chapter.criteria) || chapter.criteria.length === 0) {
          check(false, `${at}.criteria`, "must be an array with at least one criterion, or leave it out");
        } else {
          chapter.criteria.forEach((criterion, n) => {
            const cat = `${at}.criteria[${n}]`;
            if (!isObject(criterion)) return check(false, cat, "must be an object");
            check(isText(criterion.name), `${cat}.name`, text);
            check(Number.isFinite(criterion.weight) && criterion.weight >= 0, `${cat}.weight`, "must be a number such as 25");
            check(isText(criterion.summary), `${cat}.summary`, text);
          });
        }
      }
    });
  }

  if (data.passages !== undefined) {
    if (!isObject(data.passages)) check(false, "passages", "must be an object of passage text by name, or leave it out");
    else Object.entries(data.passages).forEach(([name, passage]) => check(isText(passage), `passages.${name}`, text));
  }

  if (!Array.isArray(data.drills)) {
    check(false, "drills", "must be an array. Use [] for a lesson with no drills");
  } else {
    data.drills.forEach((drill, i) => {
      const at = `drills[${i}]`;
      if (!isObject(drill)) return check(false, at, "must be an object");
      check(drill.group === undefined || isText(drill.group), `${at}.group`, `${text}, or leave it out`);
      checkSource(drill, at);
      check(
        drill.passage === undefined || (isText(drill.passage) && isObject(data.passages) && Object.hasOwn(data.passages, drill.passage)),
        `${at}.passage`,
        "must name an entry in the lesson's passages, or leave it out",
      );
      if (drill.type !== undefined && drill.type !== "countdown") return checkQuizDrill(drill, at, check, text);
      check(isText(drill.question), `${at}.question`, text);
      check(drill.sampleAnswer === null || isText(drill.sampleAnswer), `${at}.sampleAnswer`, "must be a non-empty string or null");
      check(isText(drill.whatToSay), `${at}.whatToSay`, text);
      check(
        drill.seconds === undefined || (Number.isInteger(drill.seconds) && drill.seconds > 0),
        `${at}.seconds`,
        "must be a whole number above 0, or leave it out",
      );
      if (drill.parts !== undefined) {
        if (!isObject(drill.parts)) return check(false, `${at}.parts`, "must be an object with answer and reason, or leave it out");
        check(isText(drill.parts.answer), `${at}.parts.answer`, text);
        check(isText(drill.parts.reason), `${at}.parts.reason`, text);
      }
    });
  }
  return problems;
}

// Self-checking drill types. A drill with no "type" is the timed "countdown" drill.
const QUIZ_TYPES = {
  "true-false": { instruction: "True or false?", hotkeys: ["t", "f"] },
  choice: { instruction: "Choose one answer.", hotkeys: ["a", "b", "c", "d"] },
  matching: { instruction: "Choose the option that matches the statement.", hotkeys: ["a", "b", "c", "d", "e", "f", "g", "h"] },
  "gap-fill": { instruction: "Type the missing word and press Enter.", hotkeys: [] },
  underline: { instruction: "Click the key words, then press Enter to check.", hotkeys: [] },
  notes: { instruction: "Fill every gap, then press Enter to check.", hotkeys: [] },
};
const GAP = "____";
const wordKey = (word) => word.toLowerCase().replace(/[^\p{L}\p{N}'-]/gu, "");

function checkQuizDrill(drill, at, check, text) {
  const type = drill.type;
  if (!Object.hasOwn(QUIZ_TYPES, type)) {
    return check(false, `${at}.type`, `must be countdown, ${Object.keys(QUIZ_TYPES).join(", ")}, or left out`);
  }
  check(isText(drill.question), `${at}.question`, text);
  check(isText(drill.explanation), `${at}.explanation`, text);
  if (type === "true-false") {
    check(typeof drill.answer === "boolean", `${at}.answer`, "must be true or false");
  } else if (type === "choice" || type === "matching") {
    const options = drill.options;
    const most = QUIZ_TYPES[type].hotkeys.length;
    const listed = Array.isArray(options) && options.length >= 2 && options.length <= most && options.every(isText);
    check(listed, `${at}.options`, `must be an array of 2 to ${most} non-empty strings`);
    check(Number.isInteger(drill.answer) && drill.answer >= 0 && drill.answer < (listed ? options.length : 0), `${at}.answer`, "must be the index of the correct option, starting at 0");
  } else if (type === "underline") {
    const words = isText(drill.question) ? drill.question.split(/\s+/).map(wordKey) : [];
    const listed = Array.isArray(drill.keywords) && drill.keywords.length > 0 && drill.keywords.every((word) => isText(word) && words.includes(wordKey(word)));
    check(listed, `${at}.keywords`, "must be an array of words that appear in the question");
  } else if (type === "notes") {
    const lines = drill.lines;
    const listed = Array.isArray(lines) && lines.length > 0 && lines.every((line) => isText(line) && line.split(GAP).length === 2);
    check(listed, `${at}.lines`, `must be an array of lines that each contain one gap ${GAP}`);
    const matched =
      listed && Array.isArray(drill.answers) && drill.answers.length === lines.length && drill.answers.every((list) => Array.isArray(list) && list.length > 0 && list.every(isText));
    check(matched, `${at}.answers`, "must be one list of accepted answers for each line");
    check(drill.limit === undefined || isText(drill.limit), `${at}.limit`, `${text}, or leave it out`);
  } else {
    check(isText(drill.question) && drill.question.includes(GAP), `${at}.question`, `must contain the gap ${GAP}`);
    const listed = Array.isArray(drill.answers) && drill.answers.length > 0 && drill.answers.every(isText);
    check(listed, `${at}.answers`, "must be an array with at least one accepted word or phrase");
  }
}

async function fetchJson(url) {
  let response;
  try {
    response = await fetch(url, { cache: "no-cache" });
  } catch (error) {
    return { error: `${url}: could not be loaded (${error.message})` };
  }
  if (!response.ok) return { error: `${url}: the server answered ${response.status} ${response.statusText}`.trim() };
  const body = await response.text();
  try {
    return { data: JSON.parse(body) };
  } catch (error) {
    return { error: `${url}: is not valid JSON (${error.message})` };
  }
}

function lessonUrl(id) {
  return `lessons/${id}.json`;
}

function showProblems(problems) {
  document.title = "Lesson could not load";
  dom.title.textContent = "This lesson could not load";
  dom.app.replaceChildren(
    el(
      "main",
      { class: "problems" },
      el("h2", { class: "block-title", text: problems.length === 1 ? "1 problem" : `${problems.length} problems` }),
      el("ul", {}, ...problems.map((problem) => el("li", { text: problem }))),
    ),
  );
}

async function load() {
  if (location.protocol === "file:") return showProblems([FILE_MESSAGE]);
  const problems = [];
  let manifest = [];
  let entries = [];
  const manifestResult = await fetchJson(MANIFEST_URL);
  if (manifestResult.error) {
    problems.push(manifestResult.error);
  } else {
    const manifestProblems = validateManifest(manifestResult.data);
    problems.push(...manifestProblems);
    if (manifestProblems.length === 0) {
      entries = manifestResult.data;
      manifest = entries.map((entry) => entry.id);
    }
  }

  const requested = new URLSearchParams(location.search).get("lesson");
  const id = requested ?? manifest[0];
  if (id === undefined) return showProblems(problems);
  if (!ID_PATTERN.test(id)) {
    problems.push(`?lesson=${id}: a lesson id uses only lowercase letters, digits, and hyphens`);
    return showProblems(problems);
  }

  const owner = entries.find((entry) => entry.id === id);
  if (owner) {
    dom.back.href = `index.html?module=${owner.module}`;
    dom.back.textContent = `All ${MODULES.find((m) => m.id === owner.module).label} lessons`;
  }

  lessonModule = owner ? MODULES.find((m) => m.id === owner.module).label : null;
  const url = lessonUrl(id);
  const result = await fetchJson(url);
  if (result.error) problems.push(result.error);
  else problems.push(...validateLesson(result.data, url));
  if (problems.length > 0) return showProblems(problems);
  const siblings = owner ? entries.filter((entry) => entry.module === owner.module).map((entry) => entry.id) : manifest;
  start(result.data, siblings, id);
}

function countFor(mode) {
  if (mode === "lesson") return lesson.chapters.length;
  if (mode === "drill") return lesson.drills.length;
  return practiceDrills.length;
}

function start(data, manifest, id) {
  lesson = data;
  worksheet = { status: lessonModule ? "closed" : "missing", index: 0 };
  practiceDrills = data.drills.filter((drill) => drill.parts);
  scoringIndex = data.chapters.findIndex((chapter) => chapter.criteria);

  document.title = data.title;
  dom.title.textContent = data.title;
  dom.part.textContent = data.part;

  for (const modeButton of dom.modeButtons) {
    modeButton.hidden = countFor(modeButton.dataset.mode) === 0;
    modeButton.addEventListener("click", () => switchMode(modeButton.dataset.mode));
  }
  const shown = dom.modeButtons.filter((modeButton) => !modeButton.hidden);
  modeOrder = shown.map((modeButton) => modeButton.dataset.mode);
  shown.forEach((modeButton, position) => {
    const key = modeButton.querySelector("kbd");
    if (key) key.textContent = String(position + 1);
  });
  dom.modes.hidden = shown.length < 2;
  dom.scoring.hidden = scoringIndex < 0;
  dom.scoring.addEventListener("click", showScoring);
  if (manifest.length > 1) buildPicker(manifest, id, data.title);

  window.addEventListener("hashchange", applyHash);
  document.addEventListener("keydown", onKey);
  applyHash();
}

async function buildPicker(ids, currentId, currentTitle) {
  const choices = ids.includes(currentId) ? ids : [currentId, ...ids];
  const titles = await Promise.all(
    choices.map(async (id) => (id === currentId ? currentTitle : (await fetchJson(lessonUrl(id))).data?.title)),
  );
  choices.forEach((id, n) => {
    const title = isText(titles[n]) ? titles[n] : id;
    dom.picker.append(el("option", { value: id, selected: id === currentId }, title));
  });
  dom.picker.addEventListener("change", () => {
    const url = new URL(location.href);
    url.searchParams.set("lesson", dom.picker.value);
    url.hash = "";
    location.assign(url.href);
  });
  dom.pickerWrap.hidden = false;
}

function parseHash() {
  const match = /^#(lesson|drill|practice)\/(\d+)$/.exec(location.hash);
  return match ? { mode: match[1], index: Number(match[2]) } : null;
}

function normalize(target) {
  const mode = target && countFor(target.mode) > 0 ? target.mode : "lesson";
  const index = target && target.mode === mode ? Math.min(Math.max(target.index, 0), countFor(mode) - 1) : 0;
  return { mode, index };
}

function hashFor(target) {
  return `#${target.mode}/${target.index}`;
}

function applyHash() {
  const next = normalize(parseHash());
  if (location.hash !== hashFor(next)) history.replaceState(null, "", hashFor(next));
  route = next;
  lastIndex[next.mode] = next.index;
  stopTimer();
  drillState = { phase: "idle", total: DEFAULT_SECONDS, remaining: DEFAULT_SECONDS, deadline: 0, timer: 0 };
  practiceStep = 0;
  chapterView = pendingView ?? 0;
  pendingView = null;
  render();
}

function go(mode, index) {
  const next = hashFor(normalize({ mode, index }));
  if (next !== location.hash) location.hash = next;
}

function switchMode(mode) {
  if (countFor(mode) > 0) go(mode, lastIndex[mode]);
}

function switchByKey(position) {
  const mode = modeOrder[position - 1];
  if (mode) switchMode(mode);
}

function showScoring() {
  if (scoringIndex < 0) return;
  pendingView = chapterViews(lesson.chapters[scoringIndex]).findIndex((view) => view.kind === "scoring");
  if (route.mode === "lesson" && route.index === scoringIndex) {
    chapterView = pendingView;
    pendingView = null;
    render();
  } else {
    go("lesson", scoringIndex);
  }
}

function stepView(delta) {
  const count = chapterViews(lesson.chapters[route.index]).length;
  const next = Math.min(Math.max(chapterView + delta, 0), count - 1);
  if (next === chapterView) return;
  chapterView = next;
  render();
}

function move(delta) {
  go(route.mode, route.index + delta);
}

const RENDERERS = { lesson: renderLesson, drill: renderDrill, practice: renderPractice };

// One line under the header that says what the current mode is for and when to use the next one.
function modeHint() {
  const hasDrills = lesson.drills.length > 0;
  if (route.mode === "lesson") {
    const next = practiceDrills.length > 0 ? "press 2 to practise building answers, then 3 for the drills" : `press ${modeOrder.indexOf("drill") + 1} to try the drills`;
    return hasDrills
      ? `Read the chapters, then ${next}. A chapter that gives away answers stays hidden until you choose to show it.`
      : "Read the chapters in order.";
  }
  if (route.mode === "drill") {
    const timed = lesson.drills[route.index].type === undefined || lesson.drills[route.index].type === "countdown";
    return timed
      ? "Press Enter to start the timer, say your answer out loud, then press Enter to see the sample answer. Press 1 to go back to the lesson."
      : "Choose or type your answer, then press Enter for the next question. Press 1 to go back to the lesson.";
  }
  return "Do this before the drills. Press Enter to show the answer, then the reason, then the full sentence.";
}

function render() {
  dom.hint.textContent = modeHint();
  dom.hint.hidden = false;
  const active = document.activeElement;
  const focusKey = active && dom.app.contains(active) ? active.dataset.key : undefined;
  for (const modeButton of dom.modeButtons) {
    modeButton.setAttribute("aria-pressed", String(modeButton.dataset.mode === route.mode));
  }
  dom.app.replaceChildren(RENDERERS[route.mode]());
  if (focusKey) {
    const target = dom.app.querySelector(`[data-key="${focusKey}"]`);
    if (target && !target.disabled) target.focus();
  }
}

function pager(mode, index, count, ...middle) {
  return el(
    "div",
    { class: "pager" },
    button("Previous", "prev", () => go(mode, index - 1), { disabled: index === 0 }),
    ...middle,
    button("Next", "next", () => go(mode, index + 1), { disabled: index === count - 1 }),
    el("p", { class: "position", text: `${index + 1} / ${count}` }),
  );
}

function section(title, content) {
  return el("section", { class: "block" }, el("h3", { class: "block-title", text: title }), content);
}

function labelled(label, value, valueClass) {
  return el("div", { class: "reveal-row" }, el("p", { class: "label", text: label }), el("p", { class: valueClass, text: value }));
}

function chapterViews(chapter) {
  const views = [
    {
      kind: "points",
      name: "Key points",
      build: () => el("ul", { class: "key-points" }, ...chapter.keyPoints.map((point) => el("li", { text: point }))),
    },
  ];
  if (chapter.sampleAnswers.length > 0) {
    views.push({
      kind: "samples",
      name: "Sample answers",
      build: () =>
        el(
          "div",
          { class: "samples" },
          ...chapter.sampleAnswers.map((sample) =>
            el(
              "div",
              { class: "sample" },
              sample.question ? el("p", { class: "sample-q", text: sample.question }) : null,
              el("p", { class: "sample-a", text: sample.answer }),
            ),
          ),
        ),
    });
  }
  if (chapter.criteria) {
    views.push({
      kind: "scoring",
      name: "Scoring",
      build: () =>
        el(
          "ol",
          { class: "criteria" },
          ...chapter.criteria.map((criterion) =>
            el(
              "li",
              { class: "criterion" },
              el("p", { class: "weight", text: `${criterion.weight}%` }),
              el("p", { class: "criterion-name", text: criterion.name }),
              el("p", { class: "criterion-summary", text: criterion.summary }),
            ),
          ),
        ),
    });
  }
  return views;
}

function viewSection(chapter) {
  const views = chapterViews(chapter);
  const active = views[chapterView];
  const heading =
    views.length > 1
      ? el(
          "div",
          { class: "view-tabs", role: "group", "aria-label": "Chapter views" },
          ...views.map((view, n) =>
            el("button", { type: "button", class: "view-tab", "aria-pressed": String(n === chapterView), "data-key": `view-${n}`, onclick: () => stepView(n - chapterView) }, view.name),
          ),
          el("span", { class: "view-hint", text: "Up and down arrows switch views" }),
        )
      : el("h3", { class: "block-title", text: active.name });
  return el("section", { class: "block" }, heading, active.build());
}

// A discreet line naming the worksheet section an item was copied from. Nothing shows without a source.
function sourceNote(item) {
  if (!item.source) return null;
  const file = findWorksheet(item.worksheet, worksheetFiles()) ?? worksheetFiles()[0];
  return el(
    "div",
    { class: "source-row" },
    el("p", { class: "source", text: `From ${worksheetName(file)}, ${item.source}` }),
    el("a", { class: "btn source-open", href: worksheetUrl(file), target: "_blank", rel: "noopener", text: "Open worksheet" }),
  );
}

// Worksheet PDFs live in worksheets/<Module>/. A local server can list a folder, so the page checks there first.
// A published site has no folder listing, so the page just opens the file.
function canProbeWorksheets() {
  return ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
}
// A bare file name lives in worksheets/<Module>/. A name with a slash is a path from worksheets/, such as
// "IELTS-Simon-Worksheets-full/04 Reading/file.pdf", so a collection folder works without moving its files.
// A lesson names one worksheet as a string or several as a list.
function worksheetFiles() {
  return lesson.worksheet === undefined ? [] : [].concat(lesson.worksheet);
}
// An item may name its worksheet by full value or by file name alone.
function findWorksheet(value, files) {
  return files.find((file) => file === value || worksheetName(file) === value);
}
function worksheetParts(file) {
  return file.includes("/") ? file.split("/") : [lessonModule, file];
}
function worksheetName(file) {
  return worksheetParts(file).at(-1);
}
function worksheetFolder(file) {
  return `worksheets/${worksheetParts(file).slice(0, -1).map(encodeURIComponent).join("/")}/`;
}
function worksheetUrl(file) {
  return worksheetFolder(file) + encodeURIComponent(worksheetName(file));
}
function worksheetCredit(index) {
  return Array.isArray(lesson.credit) ? lesson.credit[index] : index === 0 ? lesson.credit : undefined;
}
// Ask the folder listing first, because a request for a missing file puts a 404 in the console.
// A server with no listing gets a HEAD request for the file instead.
async function worksheetExists(file) {
  try {
    const listing = await fetch(worksheetFolder(file), { cache: "no-store" });
    if (listing.ok && (listing.headers.get("content-type") ?? "").includes("text/html")) {
      const page = new DOMParser().parseFromString(await listing.text(), "text/html");
      return [...page.querySelectorAll("a[href]")].some(
        (link) => decodeURIComponent(link.getAttribute("href")).replace(/\/$/, "") === worksheetName(file),
      );
    }
  } catch {
    // Fall through to the HEAD request.
  }
  try {
    return (await fetch(worksheetUrl(file), { method: "HEAD", cache: "no-store" })).ok;
  } catch {
    return false;
  }
}
async function openWorksheet(index) {
  worksheet = { status: "checking", index };
  render();
  const file = worksheetFiles()[index];
  const found = canProbeWorksheets() ? await worksheetExists(file) : true;
  worksheet = { status: found ? "open" : "missing", index };
  render();
}
// One worksheet: its file name and Open button, or its viewer, then its credit line.
function worksheetEntry(index) {
  const file = worksheetFiles()[index];
  const url = worksheetUrl(file);
  const name = worksheetName(file);
  const { status } = worksheet.index === index ? worksheet : { status: "closed" };
  const credit = worksheetCredit(index);
  const parts = [];
  if (status === "open") {
    parts.push(
      el(
        "div",
        { class: "worksheet-bar" },
        el("a", { class: "btn", href: url, target: "_blank", rel: "noopener", text: "Open in new tab" }),
        el("a", { class: "btn", href: url, download: name, text: "Download" }),
        button("Close worksheet", `worksheet-${index}`, () => ((worksheet = { status: "closed", index }), render())),
      ),
      el("iframe", { class: "worksheet-frame", src: url, title: `Worksheet: ${name}` }),
    );
  } else if (status === "missing") {
    parts.push(el("p", { class: "worksheet-note", text: "The worksheet isn't included in the online version." }));
  } else {
    parts.push(
      el("p", { class: "worksheet-name", text: name }),
      el("button", { type: "button", class: "btn", "data-key": `worksheet-${index}`, disabled: status === "checking", onclick: () => openWorksheet(index) }, "Open worksheet"),
    );
  }
  if (credit) parts.push(el("p", { class: "source", text: `Credit: ${credit.author}, ${credit.source}` }));
  return parts;
}
// A chapter shows only the worksheet it names. When no chapter names a worksheet, a lesson with one worksheet
// shows it on every chapter. A chapter that names none shows no worksheet panel otherwise.
function worksheetPanel(chapter) {
  const files = worksheetFiles();
  if (files.length === 0) return null;
  const anyNamed = lesson.chapters.some((item) => item.worksheet !== undefined);
  const own = files.length === 1 && !anyNamed ? files[0] : findWorksheet(chapter.worksheet, files);
  if (own === undefined) return null;
  return el("section", { class: "block worksheet" }, el("h3", { class: "block-title", text: "Worksheet" }), ...worksheetEntry(files.indexOf(own)));
}
// Chapters marked "spoiler" give away drill answers, so they stay hidden until the student opens them.
const openedSpoilers = new Set();

function spoilerGate(index) {
  return el(
    "div",
    { class: "spoiler-gate" },
    el("p", { class: "spoiler-text", text: lesson.worksheet === undefined ? "This chapter gives away the answers. Try the drills first, then come back to check your work." : "This chapter gives away the answers. Print the worksheet and try the drills first, then come back to check your work." }),
    el(
      "div",
      { class: "spoiler-actions" },
      button("Go to drills", "spoiler-drills", () => switchMode("drill"), { primary: true }),
      ...worksheetFiles().map((file, n, all) =>
        el("a", { class: "btn", href: worksheetUrl(file), target: "_blank", rel: "noopener", text: all.length > 1 ? `Open ${worksheetName(file)}` : "Open worksheet" }),
      ),
      button("Show this chapter", "spoiler-show", () => {
        openedSpoilers.add(index);
        render();
      }),
    ),
  );
}

function renderLesson() {
  const chapters = lesson.chapters;
  const index = route.index;
  const chapter = chapters[index];

  const rail = el(
    "nav",
    { class: "rail", "aria-label": "Chapters" },
    el(
      "ol",
      {},
      ...chapters.map((item, n) =>
        el(
          "li",
          {},
          el(
            "button",
            {
              type: "button",
              class: "rail-item",
              "aria-current": n === index ? "true" : null,
              "data-key": `chapter-${n}`,
              onclick: () => go("lesson", n),
            },
            el("span", { class: "rail-num", text: String(n + 1) }),
            el("span", { class: "rail-title", text: item.title }),
          ),
        ),
      ),
    ),
  );

  const gated = chapter.spoiler === true && lesson.drills.length > 0 && !openedSpoilers.has(index);
  const body = el(
    "div",
    { class: "lesson-body" },
    el("p", { class: "eyebrow", text: `Chapter ${index + 1}` }),
    el("h2", { class: "chapter-title", text: chapter.title }),
    ...(gated
      ? [spoilerGate(index)]
      : [
          chapter.summary ? el("p", { class: "summary", text: chapter.summary }) : null,
          sourceNote(chapter),
          viewSection(chapter),
        ]),
    worksheetPanel(chapter),
  );

  return el(
    "div",
    { class: "lesson" },
    rail,
    el("main", { class: "lesson-main" }, el("div", { class: "scroll" }, body), pager("lesson", index, chapters.length)),
  );
}

function renderDrill() {
  const drill = lesson.drills[route.index];
  if (drill.type !== undefined && drill.type !== "countdown") return renderQuiz(drill);
  drillState.total = drill.seconds ?? DEFAULT_SECONDS;
  drillState.remaining = drillState.total;

  const view = el("main", { class: "drill" });
  const number = el("p", { class: "count-number", "aria-live": "off" });
  const bar = el("div", { class: "count-bar" });
  const status = el("p", { class: "count-status", role: "status" });
  const reveal = el("div", { class: "reveal", role: "status" });
  const startButton = button("Start", "start", startCountdown);
  const revealButton = button("Reveal", "reveal", revealDrill);
  ui = { view, drill, number, bar, status, reveal, startButton, revealButton };

  view.append(
    el(
      "div",
      { class: "stage" },
      drill.group ? el("p", { class: "eyebrow", text: drill.group }) : null,
      el("h2", { class: "question", text: drill.question }),
      sourceNote(drill),
      el("div", { class: "countdown" }, number, el("div", { class: "count-side" }, el("div", { class: "count-track" }, bar), status)),
      reveal,
    ),
    pager("drill", route.index, lesson.drills.length, startButton, revealButton),
  );
  updateDrill();
  return view;
}

function updateDrill() {
  const { phase } = drillState;
  ui.view.classList.toggle("is-timeup", phase === "timeup");
  ui.startButton.disabled = phase !== "idle";
  ui.startButton.classList.toggle("btn-primary", phase === "idle");
  ui.revealButton.disabled = phase === "revealed";
  ui.revealButton.classList.toggle("btn-primary", phase === "running" || phase === "timeup");
  ui.status.textContent = phase === "timeup" ? "Time" : "";
  if (phase === "revealed" && !ui.reveal.hasChildNodes()) {
    if (ui.drill.sampleAnswer !== null) ui.reveal.append(labelled("Sample answer", ui.drill.sampleAnswer, "reveal-answer"));
    ui.reveal.append(labelled("What to say", ui.drill.whatToSay, "reveal-guide"));
  }
  updateCountdown();
}

function updateCountdown() {
  ui.number.textContent = String(Math.ceil(drillState.remaining));
  ui.bar.style.transform = `scaleX(${drillState.remaining / drillState.total})`;
}

function startCountdown() {
  if (drillState.phase !== "idle") return;
  drillState.phase = "running";
  drillState.deadline = performance.now() + drillState.remaining * 1000;
  drillState.timer = setInterval(tick, TICK_MS);
  updateDrill();
}

function tick() {
  drillState.remaining = Math.max(0, (drillState.deadline - performance.now()) / 1000);
  if (drillState.remaining > 0) return updateCountdown();
  stopTimer();
  drillState.phase = "timeup";
  updateDrill();
}

function stopTimer() {
  clearInterval(drillState.timer);
  drillState.timer = 0;
}

function revealDrill() {
  if (drillState.phase === "revealed") return;
  stopTimer();
  drillState.phase = "revealed";
  updateDrill();
}

function advanceDrill() {
  if (drillState.phase === "idle") startCountdown();
  else revealDrill();
}

function normalizeAnswer(value) {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function renderQuiz(drill) {
  const kind = QUIZ_TYPES[drill.type];
  const status = el("p", { class: "count-status", role: "status" });
  const feedback = el("div", { class: "reveal", role: "status" });
  const quizKeys = { ArrowRight: () => move(1), ArrowLeft: () => move(-1) };
  let settled = false;
  let lock = () => {};

  const settle = (correct, shownAnswer) => {
    if (settled) return;
    settled = true;
    lock();
    status.textContent = correct ? "Correct" : "Incorrect";
    status.classList.toggle("is-wrong", !correct);
    feedback.append(labelled("Answer", shownAnswer, "reveal-answer"), labelled("Why", drill.explanation, "reveal-guide"));
    quizKeys.Space = quizKeys.Enter = () => move(1);
  };

  let controls;
  let heading = el("h2", { class: "question", text: drill.question });
  let instruction = kind.instruction;
  if (drill.type === "underline") {
    const keys = new Set(drill.keywords.map(wordKey));
    const words = drill.question.split(/\s+/).map((word) => el("button", { type: "button", class: "word", "aria-pressed": "false", text: word }));
    words.forEach((node) =>
      node.addEventListener("click", (event) => {
        if (!settled) node.setAttribute("aria-pressed", String(node.getAttribute("aria-pressed") !== "true"));
        if (event.detail > 0) node.blur();
      }),
    );
    const check = () => {
      let right = true;
      words.forEach((node) => {
        const wanted = keys.has(wordKey(node.textContent));
        const chosen = node.getAttribute("aria-pressed") === "true";
        right = right && wanted === chosen;
        node.classList.toggle("is-correct", wanted);
        node.classList.toggle("is-wrong", chosen && !wanted);
      });
      settle(right, drill.keywords.join(", "));
    };
    const submit = button("Check", "check", check, { primary: true });
    lock = () => {
      submit.disabled = true;
      words.forEach((node) => (node.disabled = true));
    };
    quizKeys.Enter = check;
    heading = el("h2", { class: "question words" }, ...words);
    controls = el("div", { class: "gap-row" }, submit);
  } else if (drill.type === "notes") {
    const inputs = drill.lines.map((line, n) => {
      const input = el("input", { type: "text", class: "gap-input", "data-key": `gap-${n}`, autocomplete: "off", spellcheck: "false", "aria-label": `Gap ${n + 1}` });
      input.addEventListener("keydown", (event) => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        check();
      });
      const [before, after] = line.split(GAP);
      return { input, row: el("p", { class: "note-line" }, before, input, after) };
    });
    const check = () => {
      if (inputs.some(({ input }) => input.value.trim() === "")) return;
      let right = true;
      inputs.forEach(({ input }, n) => {
        const good = drill.answers[n].some((accepted) => normalizeAnswer(accepted) === normalizeAnswer(input.value));
        right = right && good;
        input.classList.toggle("is-correct", good);
        input.classList.toggle("is-wrong", !good);
      });
      settle(right, drill.lines.map((line, n) => line.replace(GAP, drill.answers[n][0])).join("; "));
    };
    const submit = button("Check", "check", check, { primary: true });
    lock = () => {
      submit.disabled = true;
      inputs.forEach(({ input }) => (input.disabled = true));
    };
    if (drill.limit) instruction = `${drill.limit}. ${instruction}`;
    controls = el("div", { class: "notes" }, ...inputs.map(({ row }) => row), submit);
  } else if (drill.type === "gap-fill") {
    const input = el("input", { type: "text", class: "gap-input", "data-key": "gap", autocomplete: "off", spellcheck: "false", "aria-label": "Your answer" });
    const check = () => {
      if (input.value.trim() === "") return;
      const given = normalizeAnswer(input.value);
      settle(drill.answers.some((accepted) => normalizeAnswer(accepted) === given), drill.answers[0]);
    };
    input.addEventListener("keydown", (event) => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      check();
    });
    const submit = button("Check", "check", check, { primary: true });
    lock = () => {
      input.disabled = true;
      submit.disabled = true;
    };
    controls = el("div", { class: "gap-row" }, input, submit);
  } else {
    const labels = drill.type === "true-false" ? ["True", "False"] : drill.options;
    const correct = drill.type === "true-false" ? (drill.answer ? 0 : 1) : drill.answer;
    const buttons = labels.map((label, n) =>
      el(
        "button",
        { type: "button", class: "option", "data-key": `option-${n}`, onclick: () => pick(n) },
        el("span", { class: "option-key", text: kind.hotkeys[n].toUpperCase() }),
        label,
      ),
    );
    const pick = (n) => {
      if (settled) return;
      buttons[correct].classList.add("is-correct");
      if (n !== correct) buttons[n].classList.add("is-wrong");
      settle(n === correct, labels[correct]);
    };
    lock = () => buttons.forEach((b) => (b.disabled = true));
    kind.hotkeys.slice(0, labels.length).forEach((hotkey, n) => (quizKeys[hotkey] = () => pick(n)));
    controls = el("div", { class: "options" }, ...buttons);
  }

  ui = { quizKeys };
  const passage = drill.passage
    ? el(
        "aside",
        { class: "passage", "aria-label": "Passage" },
        el("p", { class: "eyebrow", text: "Passage" }),
        ...lesson.passages[drill.passage].split(/\n\s*\n/).map((paragraph) => el("p", { text: paragraph })),
      )
    : null;
  return el(
    "main",
    { class: "drill" },
    el(
      "div",
      { class: passage ? "stage has-passage" : "stage" },
      drill.group ? el("p", { class: "eyebrow", text: drill.group }) : null,
      heading,
      sourceNote(drill),
      passage,
      el("p", { class: "instruction", text: instruction }),
      controls,
      status,
      feedback,
    ),
    pager("drill", route.index, lesson.drills.length),
  );
}

function renderPractice() {
  const drill = practiceDrills[route.index];
  const slot = (label) => {
    const value = el("p", { class: "slot-value" });
    return { row: el("div", { class: "slot" }, el("p", { class: "label", text: label }), value), value };
  };
  const answer = slot("Answer");
  const reason = slot("Reason");
  const instruction = el("p", { class: "instruction", "aria-live": "polite" });
  const sentence = el("div", { class: "sentence", role: "status" });
  const stepButton = button("", "step", advancePractice, { primary: true });
  ui = { drill, answer, reason, instruction, sentence, stepButton };

  const view = el(
    "main",
    { class: "practice" },
    el(
      "div",
      { class: "stage" },
      drill.group ? el("p", { class: "eyebrow", text: drill.group }) : null,
      el("h2", { class: "question", text: drill.question }),
      sourceNote(drill),
      instruction,
      el("div", { class: "slots" }, answer.row, reason.row),
      sentence,
    ),
    pager("practice", route.index, practiceDrills.length, stepButton),
  );
  updatePractice();
  return view;
}

function updatePractice() {
  const step = PRACTICE_STEPS[practiceStep];
  const { drill } = ui;
  ui.instruction.textContent = step.instruction;
  ui.stepButton.textContent = step.action;
  ui.stepButton.disabled = practiceStep === PRACTICE_STEPS.length - 1;
  ui.answer.value.textContent = practiceStep >= 1 ? drill.parts.answer : "";
  ui.reason.value.textContent = practiceStep >= 2 ? drill.parts.reason : "";
  ui.answer.row.classList.toggle("is-filled", practiceStep >= 1);
  ui.reason.row.classList.toggle("is-filled", practiceStep >= 2);
  if (practiceStep === 3 && !ui.sentence.hasChildNodes()) {
    ui.sentence.append(
      labelled("Full sentence", drill.sampleAnswer ?? `${drill.parts.answer} ${drill.parts.reason}`, "sentence-text"),
    );
  }
}

function advancePractice() {
  if (practiceStep >= PRACTICE_STEPS.length - 1) return;
  practiceStep += 1;
  updatePractice();
}

const KEYS = {
  lesson: { ArrowRight: () => move(1), ArrowLeft: () => move(-1), ArrowDown: () => stepView(1), ArrowUp: () => stepView(-1) },
  drill: { ArrowRight: () => move(1), ArrowLeft: () => move(-1), Space: advanceDrill, Enter: advanceDrill, r: revealDrill },
  practice: { ArrowRight: () => move(1), ArrowLeft: () => move(-1), Space: advancePractice, Enter: advancePractice },
  global: { 1: () => switchByKey(1), 2: () => switchByKey(2), 3: () => switchByKey(3), s: showScoring },
};

function onKey(event) {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const target = event.target instanceof Element ? event.target : null;
  if (target && target.closest("select, input")) return;
  const key = event.key === " " ? "Space" : event.key.length === 1 ? event.key.toLowerCase() : event.key;
  const activation = key === "Space" || key === "Enter";
  if (activation && target && target.closest("button")) return;
  const modeKeys = route.mode === "drill" && ui.quizKeys ? ui.quizKeys : KEYS[route.mode];
  const action = Object.hasOwn(modeKeys, key) ? modeKeys[key] : Object.hasOwn(KEYS.global, key) ? KEYS.global[key] : null;
  if (!action) return;
  event.preventDefault();
  if (activation && event.repeat) return;
  action();
}

load();
