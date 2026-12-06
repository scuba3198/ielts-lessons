"use strict";

const MANIFEST_URL = "lessons/index.json";
const root = document.getElementById("home");
const back = document.getElementById("back");
const heading = document.getElementById("home-title");

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else node.setAttribute(key, value);
  }
  node.append(...children);
  return node;
}

function plural(n, word) {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

async function fetchJson(url) {
  try {
    const response = await fetch(url, { cache: "no-cache" });
    if (!response.ok) throw new Error(`${response.status} ${response.statusText}`.trim());
    return await response.json();
  } catch (error) {
    throw new Error(`${url}: ${error.message}`);
  }
}

function showError(message) {
  root.replaceChildren(el("p", { class: "home-error", text: message }));
}

function row(n, name, meta, href, soon) {
  const inner = [
    el("span", { class: "num", "aria-hidden": "true", text: String(n + 1).padStart(2, "0") }),
    el("span", { class: "name", text: name }),
    el("span", { class: "meta" }, ...meta),
  ];
  return el("li", { style: `--i:${n}` }, soon ? el("span", { class: "mod mod-soon" }, ...inner) : el("a", { class: "mod", href }, ...inner));
}

function showModules(entries) {
  const list = el("ul", { class: "mods" });
  MODULES.forEach((mod, n) => {
    const count = entries.filter((entry) => entry.module === mod.id).length;
    list.append(
      count > 0
        ? row(n, mod.label, [el("b", { class: "count", text: String(count) }), el("span", { class: "unit", text: count === 1 ? "lesson" : "lessons" })], `index.html?module=${mod.id}`, false)
        : row(n, mod.label, [el("span", { class: "unit", text: "Coming soon" })], "", true),
    );
  });
  root.replaceChildren(list);
}

async function showLessons(mod, entries) {
  document.title = `${mod.label} lessons`;
  document.body.classList.add("module-view");
  heading.textContent = `${mod.label}`;
  back.hidden = false;
  const own = entries.filter((entry) => entry.module === mod.id);
  if (own.length === 0) return showError(`${mod.label} is coming soon.`);
  const lessons = await Promise.all(own.map((entry) => fetchJson(`lessons/${entry.id}.json`).catch(() => null)));
  const list = el("ul", { class: "mods mods-lessons" });
  own.forEach((entry, n) => {
    const data = lessons[n];
    const title = data && typeof data.title === "string" ? data.title : entry.id;
    const part = data && typeof data.part === "string" ? data.part : "";
    list.append(row(n, title, [el("span", { class: "unit", text: part })], `lesson.html?lesson=${entry.id}`, false));
  });
  root.replaceChildren(list);
}

async function main() {
  if (location.protocol === "file:") {
    return showError("You opened this page from disk (file://). Start a web server in this folder and open the page through it. lessons/FORMAT.md has the command.");
  }
  let entries;
  try {
    entries = await fetchJson(MANIFEST_URL);
  } catch (error) {
    return showError(error.message);
  }
  if (!Array.isArray(entries)) return showError(`${MANIFEST_URL}: must be an array`);
  const known = new Set(MODULES.map((m) => m.id));
  const bad = entries.filter((entry) => !entry || !known.has(entry.module) || typeof entry.id !== "string");
  if (bad.length > 0) return showError(`${MANIFEST_URL}: ${plural(bad.length, "entry")} without a valid id and module (speaking, reading, writing, listening)`);

  const requested = new URLSearchParams(location.search).get("module");
  const mod = MODULES.find((m) => m.id === requested);
  if (mod) return showLessons(mod, entries);
  showModules(entries);
}

main();
