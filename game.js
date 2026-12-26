import { slotList, homeKey, importCopies } from "./archive.js";
import { requirements, diagnose } from "./planner.js";
import { slots } from "./slots.js";
import { skyline } from "./skyline.js";
import { generate, industrialTerrain, obstacle } from "./world.js";
import { create } from "./engine.js";
import { encode, validate, decode } from "./save.js";
import { connect, detour } from "./routing.js";
import { atlas } from "./atlas.js";
import { sound, setSound } from "./sound.js";
import { sprite, belt, ground, arrow, wreck, landmark } from "./art.js";
const $ = (s) => document.querySelector(s),
  canvas = $("#yard"),
  c = canvas.getContext("2d", { alpha: false }),
  panel = $("section"),
  note = $("#note");
const data = await (await fetch("content.json")).json(),
  { machines: M, items: I, goals: G } = data;
const [worldHash, slotId] = location.hash.split("~");
const branch = /^[a-z0-9]+$/.test(slotId || "") ? slotId : "";
let slotName = "";
const seed = Number(/^#seed-(\d{1,10})$/.exec(worldHash)?.[1]) >>> 0;
const originalData = { ...data };
if (seed) Object.assign(data, generate(data, seed));
const difficulties = ["Classic", "Relaxed", "Industrial", "Survival"];
const cleared = new Set();
const hard = () => a[399] >= 2;
const needsKit = (k) =>
  hard() && k >= 5 && k <= 11 && (a[399] === 3 ? k >= 6 : k >= 8);
const fits = (i, k) =>
  !(hard() && k === 4) &&
  !data.blocked?.has(i) &&
  (!seed || k !== 2 || nodes.get(i) === 2);
const { a, step, research, power, refreshGrid, receipts } = await create(
  data,
  await (await fetch("sim.wasm")).arrayBuffer(),
);
const scenario = Number(worldHash.slice(1)),
  trial = data.trials[scenario - 1];
const baseKey = seed
    ? "slagSeed" + seed
    : trial
      ? "slagTrial" + scenario
      : "slag1",
  key = baseKey + (branch ? "~" + branch : ""),
  backup = seed || trial || branch ? key + "Backup" : "slagBackup";
const bound = trial ? trial[1] : 62;
const legal = (i) =>
  !data.blocked?.has(i) &&
  Math.abs((((i - 1024) / 16) % 128) - 64) <= bound &&
  Math.abs(Math.floor((i - 1024) / 2048) - 64) <= bound;
const idx = (x, y) => 1024 + ((64 + y) * 128 + 64 + x) * 16,
  D = [16, 2048, -16, -2048],
  A = Math.PI / 2;
let w,
  h,
  z,
  cx = 0,
  cy = 0.5,
  mode = 0,
  kind = 2,
  dir = 0,
  sel,
  path = [],
  history = [],
  rate = 1,
  menu = "",
  flash = "",
  until = 0,
  dirty = true;
let pendingFrame = 0,
  sleepTimer = 0,
  noticeTimer = 0,
  saver = false;
try {
  saver = localStorage.slagSaver === "1";
} catch {}
function wake() {
  clearTimeout(sleepTimer);
  sleepTimer = 0;
  if (!pendingFrame && !document.hidden)
    pendingFrame = requestAnimationFrame(loop);
}
function invalidate() {
  dirty = true;
  wake();
}
function expireNotice() {
  clearTimeout(noticeTimer);
  if (until)
    noticeTimer = setTimeout(
      () => {
        if (performance.now() < until) return expireNotice();
        until = 0;
        if (!document.hidden) hud();
      },
      Math.max(1, until - performance.now() + 5),
    );
}
function fit() {
  w = innerWidth;
  h = innerHeight;
  let r = Math.min(devicePixelRatio, 2);
  canvas.width = w * r;
  canvas.height = h * r;
  canvas.style.width = w + "px";
  canvas.style.height = h + "px";
  c.setTransform(r, 0, 0, r, 0, 0);
  invalidate();
}
function home() {
  cx = 0;
  cy = 0.5;
  z = Math.min(79, w / 8, (h - 220) / 9);
  z = Math.max(22, z);
}
fit();
home();
onresize = fit;
function put(x, y, k, d = 0) {
  a.set([k, d], idx(x, y));
}
function start() {
  if (trial) {
    a[1] = trial[2];
    a[2] = G.length;
    a[13] = scenario;
    a.fill(1, 9, 13);
    return;
  }
  a[1] = 100;
  if (seed) {
    a[399] =
      Number(sessionStorage.getItem("rules" + branch)) ||
      Math.max(
        0,
        difficulties.findIndex((n) => n.toLowerCase() === branch),
      );
    sessionStorage.removeItem("rules" + branch);
    if (a[399]) {
      slotName = difficulties[a[399]] + " " + seed;
      if (a[399] === 1) a[1] = 250;
      if (hard()) {
        a[1] = 155;
        put(3, 3, 4);
        put(-3, -3, 4);
        put(2, -3, 4);
        a[idx(2, -3) + 15] = 1;
        for (let j = 940; j < 977; j++)
          a[j] = Math.floor(a[j] * (a[399] === 3 ? 0.75 : 1.5));
      }
    }
    let [x, y] = data.wrecks[0];
    put(x, y, 2, data.side);
    return;
  }
  put(0, -3, 2, 1);
  put(0, -2, 1, 1);
  put(0, -1, 1, 1);
  put(0, 0, 3, 1);
  put(-3, 0, 4);
  put(0, 1, 1, 0);
  put(1, 1, 1);
  put(2, 1, 5, 1);
  put(2, 2, 1, 1);
  put(2, 3, 1, 1);
  put(2, 4, 4);
  for (let i = 0; i < 37; i++) step();
}
function say(msg) {
  flash = msg;
  until = performance.now() + 2600;
  expireNotice();
  hud();
}
function snapshot() {
  return {
    ...encode(a, cx, cy, z),
    cleared: [...cleared],
    seed,
    name: slotName,
    savedAt: Date.now(),
  };
}
function restore(s) {
  validate(s, data, trial ? scenario : 0);
  decode(a, s);
  for (const i of s.cleared || []) cleared.add(i);
  receipts.fill(0);
  if (ready) inlets.fill(-1);
  refreshGrid();
  slotName = typeof s.name === "string" ? s.name.slice(0, 36) : "";
  cx = s.cx;
  cy = s.cy;
  z = s.z;
}
let stale = false,
  ready = false;
// Only the final metadata field changes when a paused yard is saved twice.
const payload = (raw) => raw.replace(/,"savedAt":\d+}$/, "}");
function save(name) {
  if (stale) return;
  try {
    if (typeof name === "string") slotName = name;
    let previous = localStorage.getItem(key);
    let next = JSON.stringify(snapshot());
    if (previous && payload(previous) === payload(next)) return true;
    localStorage.setItem(key, next);
    if (previous)
      try {
        validate(JSON.parse(previous), data, trial ? scenario : 0);
        localStorage[backup] = previous;
      } catch {}
    return true;
  } catch {
    if (ready) say("Storage full · export a backup from the ledger");
  }
}
try {
  let saved = localStorage.getItem(key);
  if (saved !== null) restore(JSON.parse(saved));
  else if (localStorage.getItem(backup) !== null)
    throw Error("Missing primary");
  else {
    start();
    if (branch) {
      slotName =
        sessionStorage.getItem("fresh" + branch) || slotName || "New factory";
      sessionStorage.removeItem("fresh" + branch);
    }
  }
} catch {
  try {
    restore(JSON.parse(localStorage[backup]));
    flash = "Recovered previous save";
    until = performance.now() + 3000;
  } catch {
    start();
    // Keep unreadable bytes available rather than overwriting the only copy.
    try {
      const raw = localStorage.getItem(key);
      if (raw !== null) localStorage.setItem(key + ".unreadable", raw);
    } catch {}
    flash = "Could not read save";
    until = performance.now() + 3000;
  }
}
window.addEventListener("storage", (e) => {
  if ((e.key === key || e.key === null) && !stale) {
    stale = true;
    rate = 0;
    let dialog = document.createElement("dialog");
    dialog.innerHTML =
      '<p>This yard is active in another tab. Close that tab and reload here to continue.</p><button class="primary">Reload yard</button>';
    document.body.append(dialog);
    dialog.oncancel = (e) => e.preventDefault();
    dialog.querySelector("button").onclick = () => location.reload();
    dialog.showModal();
  }
});
if (a[399] === 1) {
  data.blocked.clear();
  data.pits = [];
  a[90] = 0;
}
if (hard()) {
  industrialTerrain(data, a[399], cleared);
  M[5][4] = a[181] = 11;
  if (a[399] === 3) {
    M[8][4] = a[211] = 12;
    M[8][8] = "Recover spent solvent through the blue outlet.";
  }
  data.tech[1][3] = "Rapid recovery";
  data.tech[1][4] = "Double Reclaimer speed for waste and plastic.";
  M[19][7] = 0;
  M[19][6] = 25;
  M[19][8] =
    "Feed two slag, solvent or plastic into one scrap. Route the scrap back to a sorter or ship it.";
  M[5][8] =
    "Send plates forward and slag clockwise to a Reclaimer. Both outlets must drain.";
  M[22][8] = "Place inside the live grid to extend power three tiles.";
}
const nodes = new Map(
  (trial ? [] : data.wrecks).map(([x, y, k]) => [idx(x, y), k]),
);

if (!trial)
  data.projects.forEach(([, x, y], id) => {
    if (!a[idx(x, y)]) put(x, y, 16, id);
  });
refreshGrid();
const seams = new Map(data.wrecks.map(([x, y], n) => [idx(x, y), 940 + n]));
const bonusItem = (i) =>
  hard() && nodes.get(i) === 2 && seams.get(i) > 940
    ? seams.get(i) % 4 === 1
      ? 2
      : 3
    : 0;
const needsPower = (k) => k === 3 || (k >= 5 && k <= 11) || k === 19;
const darkCell = (i, k) =>
  seed && a[399] !== 1 && needsPower(k) && !power[(i - 1024) / 16];
let audible = false;
function jump(x, y, open = false) {
  tool(0);
  cx = clamp(Math.round(x), -62, 62);
  cy = clamp(Math.round(y), -62, 62);
  z = clamp(w / 9, 36, 66);
  let i = idx(cx, cy);
  if (open && a[i]) inspect(i);
  else if (open && hard() && i === idx(...data.bridge)) crossing(i);
}
function worlds() {
  tool(0);
  const ids = Object.keys(localStorage)
    .map((k) => /^slagSeed([0-9]+)(?:~(industrial|survival|relaxed))?$/.exec(k))
    .filter(Boolean)
    .map(([, num, level]) => [
      Number(num),
      Math.max(
        0,
        difficulties.findIndex((n) => n.toLowerCase() === level),
      ),
    ])
    .reverse();
  show(
    seed ? difficulties[a[399]] + " · Seed " + seed : "Seeded runs",
    '<label>New run <select id="difficulty">' +
      difficulties
        .map((n, i) => '<option value="' + i + '">' + n + "</option>")
        .join("") +
      '</select></label><p id="ruleHelp"></p><input id="seed" inputmode="numeric" placeholder="Seed 1–4294967295"><div class="row"><button class="primary" id="random">Random run</button><button id="openSeed">Open seed</button></div><button class="list" data-id="0">Main yard</button>' +
      ids
        .map(
          ([id, level]) =>
            '<button class="list" data-level="' +
            level +
            '" data-id="' +
            id +
            '">Seed ' +
            id +
            " · " +
            difficulties[level] +
            (id === seed && a[399] === level ? " · current" : "") +
            "</button>",
        )
        .join(""),
  );
  const picker = $("#difficulty");
  picker.onchange = () =>
    ($("#ruleHelp").textContent = [
      "Original rules. Portable depots, local power and slow tailings.",
      "Open terrain, unlimited deposits and power. Ship at your own pace.",
      "Fixed ports and lab, finite seams, connected power and slag recycling. Sustain deliveries for two shifts. Advanced shops need a plate on site.",
      "Scarce seams, fuel-dependent expansion, solvent and slag. Higher targets. Deliver a plate to every processing shop after the press.",
    ][picker.value]);
  picker.value = String(a[399]);
  picker.onchange();
  function go(id, level = 0) {
    if (!Number.isInteger(id) || id < 0 || id > 4294967295)
      return say("Enter a positive 32-bit number");
    if (!save()) return;
    window.history.replaceState(
      null,
      "",
      location.pathname +
        location.search +
        (id
          ? "#seed-" +
            id +
            (level ? "~" + difficulties[level].toLowerCase() : "")
          : ""),
    );
    location.reload();
  }
  $("#random").onclick = () =>
    go(crypto.getRandomValues(new Uint32Array(1))[0] || 1, +picker.value);
  $("#openSeed").onclick = () =>
    go(Number($("#seed").value) || NaN, +picker.value);
  panel
    .querySelectorAll("[data-id]")
    .forEach(
      (b) =>
        (b.onclick = () =>
          go(Number(b.dataset.id), Number(b.dataset.level) || 0)),
    );
}
function trials() {
  tool(0);
  show(
    "Challenge yards",
    '<p>Ship pairs in 60 seconds of factory time. Fixed construction budget, free retries. Every yard saves separately.</p><button class="list" id="mainyard">Main yard　›</button>' +
      data.trials
        .map(([name, r, b, u, v, stars], j) => {
          let best = 0;
          try {
            best =
              j + 1 === scenario
                ? a[14]
                : JSON.parse(localStorage.getItem("slagTrial" + (j + 1)))
                    ?.head[14] || 0;
          } catch {}
          let won = stars.filter((n) => best >= n).length;
          return (
            '<button class="list" data-yard="' +
            (j + 1) +
            '"><span>' +
            name +
            "<small>" +
            I[u] +
            " + " +
            I[v] +
            " · " +
            (2 * r + 1) +
            "×" +
            (2 * r + 1) +
            " · ◆ " +
            b +
            "</small></span><b>" +
            "★".repeat(won) +
            "☆".repeat(3 - won) +
            " " +
            best +
            "</b></button>"
          );
        })
        .join(""),
  );
  const travel = (id) => {
    if (!save()) return;
    location.hash = id;
    location.reload();
  };
  $("#mainyard").onclick = () => travel("");
  panel
    .querySelectorAll("[data-yard]")
    .forEach((b) => (b.onclick = () => travel(b.dataset.yard)));
}
function trialInfo() {
  tool(0);
  show(
    trial[0],
    "<p>" +
      trial[6] +
      "</p><p>Ship one " +
      I[trial[3]] +
      " and one " +
      I[trial[4]] +
      " for each pair. You have ◆ " +
      trial[2] +
      " for machines. Sales do not increase the budget.</p><b>★ " +
      trial[5].join("　★ ") +
      "</b><p>Last minute " +
      a[6] +
      " · Best " +
      a[14] +
      '</p><div class="row"><button id="restart">Restart minute</button><button id="yards">Change yard</button></div>',
  );
  $("#restart").onclick = () => {
    a.fill(0, 16, 32);
    a[5] = 0;
    save();
    tool(0);
  };
  $("#yards").onclick = trials;
}
function survey(k = 2) {
  tool(0);
  show(
    "Scout deposits",
    '<div class="row" id="resources"></div><small>Nearest unused sites · distance by belt tiles before detours. Extraction runs off-grid.</small><div id="sites"></div>',
    "survey",
  );
  for (const type of [2, 14, 15]) {
    const b = document.createElement("button");
    b.textContent = I[M[type][3]];
    b.classList.toggle("primary", type === k);
    b.onclick = () => survey(type);
    $("#resources").append(b);
  }
  const choices = data.wrecks
    .filter(([x, y, t]) => t === k && !a[idx(x, y)] && a[seams.get(idx(x, y))])
    .map(([x, y]) => ({
      x,
      y,
      dist: Math.abs(Math.round(cx) - x) + Math.abs(Math.round(cy) - y),
    }))
    .sort((l, r) => l.dist - r.dist);
  if (!choices.length)
    $("#sites").textContent = "All rich deposits occupied or spent";
  for (const { x, y, dist } of choices) {
    const i = idx(x, y),
      b = document.createElement("button");
    b.className = "list";
    const exits = D.map((d, n) => n).filter(
      (n) => legal(i + D[n]) && !a[i + D[n]],
    );
    exits.sort(
      (l, r) =>
        power[(i + D[r] - 1024) / 16] - power[(i + D[l] - 1024) / 16] ||
        Math.abs(x + [1, 0, -1, 0][l] - cx) +
          Math.abs(y + [0, 1, 0, -1][l] - cy) -
          Math.abs(x + [1, 0, -1, 0][r] - cx) -
          Math.abs(y + [0, 1, 0, -1][r] - cy),
    );
    const info = !exits.length
      ? "Outlets occupied"
      : power[(i + D[exits[0]] - 1024) / 16]
        ? "Powered outlet"
        : "Off-grid outlet";
    b.innerHTML =
      "<span>" +
      a[seams.get(i)] +
      " rich · " +
      dist +
      " tiles<small>" +
      (bonusItem(i) ? "+ " + I[bonusItem(i)] + " every 4 · " : "") +
      info +
      " · " +
      x +
      ", " +
      y +
      "</small></span><b>" +
      (a[2] < M[k][7] ? "Tier " + M[k][7] : "◆ " + M[k][6]) +
      " ›</b>";
    b.onclick = () => {
      jump(x, y);
      if (a[2] < M[k][7]) return say(M[k][0] + " unlocks at tier " + M[k][7]);
      kind = k;
      dir = exits[0] ?? 0;
      tool(2, true);
      inspect(i, true);
    };
    $("#sites").append(b);
  }
  panel.scrollTop = 0;
  hud();
}
$("#prospect").onclick = () => survey();
let updateRail;
$("#map").onclick = () => {
  if (trial) return trials();
  tool(0);
  updateRail = atlas({ a, data, idx, show, jump, darkCell });
  if (seed) {
    const scout = document.createElement("button");
    scout.className = "list";
    scout.id = "scout";
    scout.textContent = "Scout deposits ›";
    scout.onclick = () => survey();
    $("#overview").before(scout);
  }
};
// Paused edits already save synchronously. Preserve camera changes on hide.
setInterval(() => {
  if (rate && !document.hidden) save();
}, 10000);
onpagehide = save;
document.onvisibilitychange = () => {
  if (document.hidden) {
    clearTimeout(sleepTimer);
    cancelAnimationFrame(pendingFrame);
    pendingFrame = 0;
    save();
  } else {
    hud();
    invalidate();
  }
  last = performance.now();
};
// Changes are synchronous between simulation ticks. Store only the edited cells
// and the construction bill, so an undo never rewinds research or other lines.
let pending;
const resources = [1, 3, 4, 7];
function checkpoint(ids) {
  pending = {
    before: resources.map((i) => a[i]),
    cells: ids.filter((i) => a[i] !== 16).map((i) => [i, a.slice(i, i + 16)]),
  };
}
function finished(fx = "place") {
  inlets.fill(-1);
  if (seed) refreshGrid();
  if (pending) {
    pending.bill = resources.map((i, n) => pending.before[n] - a[i]);
    if (pending.cells.length) history.push(pending);
    if (history.length > 32) history.shift();
    pending = null;
  }
  sound(fx);
  invalidate();
  save();
  tool(0);
}
$("#undo").onclick = () => {
  let edit = history.at(-1);
  if (!edit) return;
  if (resources.some((i, n) => a[i] + edit.bill[n] < 0))
    return say("Insufficient resources to undo");
  history.pop();
  for (let [i, cell] of edit.cells) {
    if (cell[0] === a[i]) {
      a[i + 1] = cell[1];
      a[i + 14] = cell[14];
      if (cell[0] === 12 && cell[15] !== a[i + 15]) a[i + 10] = cell[10];
      a[i + 15] = cell[15];
    } else a.set(cell, i);
  }
  resources.forEach((i, n) => (a[i] += edit.bill[n]));
  finished("rotate");
  say("Edit undone");
};
$("#home").onclick = () => {
  home();
  invalidate();
};
$("#speed").onclick = (e) => {
  last = performance.now();
  rate = rate === 1 ? 2 : rate === 2 ? 0 : 1;
  e.target.textContent = rate ? rate + "×" : "▶";
  invalidate();
};
const tools = ["Move", "Belt", "Build", "Rotate", "Remove"],
  icons = [
    "M12 2v20M2 12h20M9 5l3-3 3 3M9 19l3 3 3-3M5 9l-3 3 3 3M19 9l3 3-3 3",
    "M3 5h18v14H3zM7 9l3 3-3 3m7-6 3 3-3 3",
    "M12 3v18M3 12h18",
    "M20 10A8 8 0 1 0 19 16M20 4v6h-6",
    "M4 6h16M6 6l1 15h10l1-15M9 6V3h6v3M10 10v7m4-7v7",
  ];
$("nav").innerHTML = tools
  .map(
    (s, i) =>
      '<button><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="' +
      icons[i] +
      '"/></svg>' +
      s +
      "</button>",
  )
  .join("");
const buttons = [...document.querySelectorAll("nav button")];
buttons.forEach((b, i) => (b.onclick = () => tool(i === mode ? 0 : i)));
let repeatMachine = false,
  machineSetting = null;
function tool(i, resume = false) {
  if (!resume) {
    repeatMachine = false;
    machineSetting = null;
  }
  sourceTile = boxStart = boxEnd = 0;
  blueprint = null;
  repeatLine = false;
  refreshLine = null;
  mode = i;
  path = [];
  sel = null;
  menu = "";
  panel.hidden = true;
  until = 0;
  buttons.forEach((b, j) => b.classList.toggle("active", i === j));
  if (i === 2 && !resume) catalog();
  invalidate();
  hud();
}
function show(title, html, id = "") {
  $("#copyBar").hidden = true;
  note.textContent = "";
  $("#prospect").hidden = true;
  menu = id;
  panel.hidden = false;
  panel.scrollTop = 0;
  panel.innerHTML =
    '<div class="row"><h3>' +
    title +
    '</h3><button id="close">✕</button></div>' +
    html;
  $("#close").onclick = () => tool(0);
}
const split = (k) => [12, 17, 18].includes(k);
const license = (k) =>
  hard() && k === 19
    ? -1
    : data.tech.findIndex(([id]) => id === (k === 21 ? 20 : k));
function lab() {
  tool(0);
  show(
    "Research lab",
    hard()
      ? "<p>Route parts to LAB at (+2, −3). Research consumes its stock.</p>" +
          renderTech()
      : "<p>Spend shipped parts on new equipment. Order totals stay intact.</p>" +
          renderTech(),
  );
  function renderTech() {
    return data.tech
      .map(([k, item, cost, title, desc], i) => {
        let available = hard()
          ? a[406 + item]
          : a[32 + item] - (item === 4 ? a[3] : item === 7 ? a[7] : 0);
        return (
          '<button data-tech="' +
          i +
          '" class="list" ' +
          (a[i === 4 ? 59 : 9 + i] || cost > available ? "disabled" : "") +
          "><span>" +
          title +
          "<small>" +
          desc +
          "</small><b>" +
          (a[i === 4 ? 59 : 9 + i]
            ? "Researched"
            : I[item] + " · " + available + " / " + cost) +
          "</b></span></button>"
        );
      })
      .join("");
  }
  panel.querySelectorAll("[data-tech]").forEach(
    (b) =>
      (b.onclick = () => {
        let i = +b.dataset.tech;
        if (research(i)) {
          finished("order");
          say(data.tech[i][3] + " unlocked");
        }
      }),
  );
}
const recipe = (k) => {
  if (k === 19 && hard()) return (a[93] ? 1 : 2) + " waste or plastic → Scrap";
  if (k === 19) return (a[93] ? 1 : 2) + " Plastic → Scrap";
  if (k === 22) return "Wind → power · radius 3";
  if (k === 23) return "Plastic → power · radius 6";
  if (k === 20) return "Cargo → Freight";
  if (k === 21) return "Freight → Cargo";
  if (k === 17) return "Primary lane + overflow";
  if (k === 18) return "Extract a selected material";
  if (k === 13) return "Two independent straight lanes";
  if (k === 12) return "Any cargo → two lanes";
  let [, u, v, p, q] = M[k];
  return (
    [u, v]
      .filter(Boolean)
      .map((i) => I[i])
      .join(" + ") +
    (p ? " → " + I[p] + (q ? " + " + I[q] : "") : "Any cargo → credits")
  );
};
function catalog() {
  show(
    "Workshop",
    '<div class="row workshopTools"><button id="lab">Research lab</button>' +
      (!trial && a[2]
        ? '<button id="area">Copy area</button><button id="library">Blueprints</button>'
        : "") +
      "</div>" +
      data.workshop
        .map(([label, ids]) => {
          const rows = ids
            .slice()
            .sort((x, y) => Number(M[x][7] > a[2]) - Number(M[y][7] > a[2]))
            .map((k) => {
              const m = M[k];
              return k < 2 ||
                (hard() && k === 4) ||
                (a[399] === 1 && k >= 22) ||
                (!seed && k >= 22) ||
                k === 13 ||
                k === 16 ||
                (trial && [14, 15, 20, 21].includes(k)) ||
                (license(k) >= 0 && !a[9 + license(k)])
                ? ""
                : '<button class="list" data-k="' +
                    k +
                    '" ' +
                    (m[7] > a[2] || m[6] > a[1] ? "disabled" : "") +
                    '><canvas width="88" height="88" style="width:44px;height:44px"></canvas><span>' +
                    m[0] +
                    "<small>" +
                    recipe(k) +
                    "</small></span><b>" +
                    (m[7] > a[2]
                      ? "Tier " + m[7]
                      : m[6]
                        ? "◆ " + m[6]
                        : "Free") +
                    "</b></button>";
            })
            .join("");
          return rows
            ? '<small class="category">' + label + "</small>" + rows
            : "";
        })
        .join(""),
    "shop",
  );
  $("#lab").onclick = lab;
  if ($("#library")) $("#library").onclick = library;
  if ($("#area")) $("#area").onclick = beginArea;
  panel.querySelectorAll("[data-k]").forEach((b) => {
    let k = +b.dataset.k;
    sprite(b.firstChild.getContext("2d"), k, 44, 44, 86);
    b.onclick = () => {
      kind = k;
      panel.hidden = true;
      menu = "";
      dir = 0;
      hud();
    };
  });
}

let blueprint = null,
  repeatLine = false,
  refreshLine = null;
const conflicts = new Set();
const libraryKey = "slagworks.lines.v1";
function validLine(line) {
  if (!Array.isArray(line) || !line.length || line.length > 15625) return false;
  const used = new Set();
  for (const tile of line) {
    if (
      !Array.isArray(tile) ||
      tile.length !== 5 ||
      !tile.every(Number.isSafeInteger)
    )
      return false;
    const [x, y, k, d, c] = tile,
      key = x + "," + y;
    if (
      used.has(key) ||
      Math.abs(x) > 124 ||
      Math.abs(y) > 124 ||
      !M[k] ||
      k === 16 ||
      d < 0 ||
      d > 3 ||
      c < 0 ||
      c > 4294967295
    )
      return false;
    if (k === 12 && c >= data.patterns.length) return false;
    if ((k === 18 && (!c || c >= I.length)) || ([20, 21].includes(k) && c > 3))
      return false;
    used.add(key);
  }
  return used.has("0,0");
}
function lines() {
  return checkedLines(JSON.parse(localStorage.getItem(libraryKey) || "[]"));
}
function checkedLines(entries) {
  if (
    !Array.isArray(entries) ||
    !entries.every((e) => typeof e.name === "string" && validLine(e.tiles))
  )
    throw Error("Invalid library");
  return entries;
}
function editLines(change) {
  try {
    let entries = lines();
    if (!change(entries)) return false;
    localStorage.setItem(libraryKey, JSON.stringify(entries));
    return true;
  } catch {
    say("Cannot update library · check device storage");
    return false;
  }
}
function nameLine(i) {
  show(
    "Save blueprint",
    '<p>Available in every yard on this device.</p><input id="lineName" maxlength="32" placeholder="Line name" aria-label="Line name"><div class="row"><button id="backLine">Back</button><button class="primary" id="storeLine">Save blueprint</button></div>',
    "naming",
  );
  const input = $("#lineName");
  input.value = M[blueprint[0][2]][0] + " · " + blueprint.length + " tiles";
  input.select();
  function back() {
    if (i) return stamp(i);
    panel.hidden = true;
    menu = "copy";
    hud();
  }
  $("#backLine").onclick = back;
  $("#storeLine").onclick = () => {
    const name = input.value.trim();
    if (!name) return input.focus();
    if (
      editLines((entries) => {
        if (entries.some((e) => e.name === name)) {
          say("Choose a unique name");
          input.select();
          return false;
        }
        entries.unshift({ name, tiles: blueprint });
        return true;
      })
    ) {
      back();
      if (!i) return say("Blueprint saved");
      $("#saveLine").textContent = "✓ Saved";
      $("#saveLine").disabled = true;
    }
  };
  input.onkeydown = (e) => {
    if (e.key === "Enter") $("#storeLine").click();
  };
}
function library() {
  tool(0);
  let entries;
  try {
    entries = lines();
  } catch {
    return say("Cannot read blueprint library");
  }
  show(
    "Blueprints",
    entries.length
      ? ""
      : "<p>Choose Copy area in Build and drag around equipment, then tap Save line.</p>",
    "library",
  );
  for (const { name, tiles } of entries) {
    let reason = "",
      cost = 0;
    const preview = document.createElement("canvas");
    preview.width = preview.height = 144;
    preview.style.cssText =
      "width:64px;height:64px;background:#12292b;border-radius:8px";
    const ctx = preview.getContext("2d"),
      xs = tiles.map((t) => t[0]),
      ys = tiles.map((t) => t[1]),
      left = Math.min(...xs),
      top = Math.min(...ys),
      w = Math.max(...xs) - left + 1,
      h = Math.max(...ys) - top + 1,
      s = 132 / Math.max(w, h);
    for (const [x, y, k, , config] of tiles) {
      cost += M[k][6];
      if (k === 12 && config && !a[59]) reason = "Research precision metering";
      else if (!seed && k >= 22) reason = "Seeded yards only";
      else if (!reason && M[k][7] > a[2])
        reason = "Tier " + M[k][7] + " required";
      else if (!reason && license(k) >= 0 && !a[9 + license(k)])
        reason = "Research " + M[k][0];
      ctx.fillStyle =
        x === 0 && y === 0 ? "#ffb457" : k === 1 ? "#759495" : "#73dac5";
      ctx.fillRect(
        72 + (x - left - w / 2) * s,
        72 + (y - top - h / 2) * s,
        s * 0.9,
        s * 0.9,
      );
    }
    const row = document.createElement("div");
    row.className = "row";
    row.innerHTML =
      '<button class="list loadLine"><span style="overflow-wrap:anywhere"></span></button><button aria-label="Delete blueprint">×</button>';
    const load = row.firstChild,
      label = load.firstChild,
      del = row.lastChild;
    load.prepend(preview);
    label.textContent = name;
    const detail = document.createElement("small");
    detail.textContent = reason || w + " × " + h + " · ◆ " + cost;
    label.append(detail);
    load.disabled = !!reason;
    load.onclick = () => {
      tool(0);
      blueprint = tiles;
      panel.hidden = true;
      menu = "copy";
      hud();
    };
    del.onclick = () => {
      del.textContent = "Delete?";
      del.onclick = () => {
        if (
          editLines((all) => {
            const n = all.findIndex(
              (e) =>
                e.name === name &&
                JSON.stringify(e.tiles) === JSON.stringify(tiles),
            );
            if (n < 0) return false;
            all.splice(n, 1);
            return true;
          })
        )
          library();
      };
    };
    panel.append(row);
  }
}

let sourceTile = 0,
  boxStart = 0,
  boxEnd = 0;
function beginArea() {
  tool(0);
  menu = "area";
  hud();
}
$("#redraw").onclick = beginArea;
$("#quickSave").onclick = () => nameLine(null);
const tileX = (i) => (((i - 1024) / 16) % 128) - 64;
const tileY = (i) => Math.floor((i - 1024) / 2048) - 64;
function boundsOf(i, j) {
  return [
    Math.min(tileX(i), tileX(j)),
    Math.min(tileY(i), tileY(j)),
    Math.max(tileX(i), tileX(j)),
    Math.max(tileY(i), tileY(j)),
  ];
}
function selectArea(start, end) {
  const [left, top, right, bottom] = boundsOf(start, end),
    group = [];
  for (let y = top; y <= bottom; y++)
    for (let x = left; x <= right; x++) {
      const j = idx(x, y);
      if (a[j] && a[j] !== 16 && !(hard() && a[j] === 4)) group.push(j);
    }
  if (!group.length) {
    say("No equipment here · drag again");
    return;
  }
  const distance = (j) =>
    Math.abs(tileX(j) - tileX(start)) + Math.abs(tileY(j) - tileY(start));
  group.sort((a, b) => distance(a) - distance(b));
  selectTiles(group[0], group);
}
function copyLine(i) {
  let group = new Set([i]);
  const outputs = (p, d) =>
    a[p] &&
    ![4, 20].includes(a[p]) &&
    (a[p + 1] === d ||
      ((split(a[p]) || M[a[p]][4]) && (a[p + 1] + 1) % 4 === d));
  for (let j of group)
    D.forEach((delta, d) => {
      if (
        a[j + delta] &&
        a[j + delta] !== 16 &&
        !(hard() && a[j + delta] === 4) &&
        (outputs(j, d) || outputs(j + delta, (d + 2) % 4))
      )
        group.add(j + delta);
    });
  selectTiles(i, group);
}
function selectTiles(i, group) {
  sourceTile = i;
  until = 0;
  blueprint = [...group].map((j) => [
    (((j - 1024) / 16) % 128) - (((i - 1024) / 16) % 128),
    Math.floor((j - i + ((i - 1024) % 2048)) / 2048),
    a[j],
    a[j + 1],
    a[j + 15],
  ]);
  panel.hidden = true;
  menu = "copy";
  sel = null;
  invalidate();
  hud();
}
function stamp(i) {
  sourceTile = 0;
  sel = i;
  invalidate();
  let tiles = blueprint.map(([x, y, k, d, channel]) => [
    i + x * 16 + y * 2048,
    k,
    d,
    channel,
  ]);
  let cost = tiles.reduce((v, [, k]) => v + M[k][6], 0),
    plates = tiles.filter(([, k]) => k !== 1 && k !== 4).length;
  conflicts.clear();
  blueprint.forEach(([x, y], n) => {
    if (
      Math.abs((((i - 1024) / 16) % 128) - 64 + x) > 62 ||
      Math.abs(Math.floor((i - 1024) / 2048) - 64 + y) > 62 ||
      !fits(tiles[n][0], tiles[n][1]) ||
      a[tiles[n][0]] ||
      ([14, 15].includes(tiles[n][1]) && nodes.get(tiles[n][0]) !== tiles[n][1])
    )
      conflicts.add(n);
  });
  const blocked = conflicts.size > 0;
  let bots, bill;
  show(
    "Duplicate " + tiles.length + " tiles",
    '<div class="row"><strong id="lineCost"></strong><button id="repeatLine">Repeat</button></div><small id="lineStock"></small><div class="row"><button id="saveLine">Save line</button><button id="turnLine">↻ Rotate</button><button id="stamp" class="primary"></button></div>',
    "copy",
  );
  const repeat = $("#repeatLine"),
    build = $("#stamp"),
    stock = $("#lineStock"),
    price = $("#lineCost");
  function toggleRepeat(value) {
    repeatLine = value;
    repeat.setAttribute("aria-pressed", String(value));
    repeat.textContent = value ? "✓ Repeat" : "Repeat";
    repeat.classList.toggle("primary", value);
  }
  toggleRepeat(repeatLine);
  repeat.onclick = () => toggleRepeat(!repeatLine);
  refreshLine = () => {
    const robots = a[40] - a[4],
      available = a[36] - a[3];
    bots = Math.min(robots, Math.ceil(plates / 5));
    bill = Math.max(0, plates - bots * 5);
    price.textContent =
      "◆ " + cost + " · " + bill + " plates · " + bots + " robots";
    stock.textContent =
      "Available " + available + " plates · " + robots + " robots";
    build.disabled = blocked || cost > a[1] || bill > available;
    build.textContent = blocked
      ? conflicts.size + " blocked"
      : cost > a[1]
        ? "Need ◆ " + (cost - a[1])
        : bill > available
          ? "Need " + (bill - available) + " plates"
          : "Build line";
  };
  refreshLine();
  $("#saveLine").onclick = () => nameLine(i);
  $("#turnLine").onclick = () => {
    blueprint = blueprint.map(([x, y, k, d, channel]) => [
      -y,
      x,
      k,
      (d + 1) % 4,
      channel,
    ]);
    sound("rotate");
    stamp(i);
  };
  $("#stamp").onclick = () => {
    checkpoint(tiles.map(([i]) => i));
    a[1] -= cost;
    a[3] += bill;
    a[4] += bots;
    let automated = bots * 5;
    for (let [j, k, d, channel] of tiles) {
      a.set([k, d], j);
      a[j + 15] = channel;
      if (needsKit(k)) {
        if (automated) automated--;
        else a[j + 10] = 1;
      }
    }
    const next = repeatLine && blueprint;
    finished("copy");
    if (next) {
      blueprint = next;
      repeatLine = true;
      menu = "copy";
      hud();
    }
  };
}
function inspect(i, ghost = false) {
  let k = ghost ? kind : a[i],
    m = M[k];
  sel = i;
  invalidate();
  if (hard() && k === 4) {
    show(
      a[i + 15] ? "Research lab" : "Shipping port",
      a[i + 15]
        ? '<p>Route research materials here from any side. These parts stay out of shipping totals.</p><button id="lab">Research stock ›</button>'
        : "<p>Fixed port · Ship goods from any side for credits and orders. Recycle waste first.</p>",
    );
    if ($("#lab")) $("#lab").onclick = lab;
    return;
  }
  if (k === 16) {
    const id = a[i + 1],
      [reward, benefit] = data.rewards[id];
    let [name, , , stages, about] = data.projects[a[i + 1]];
    show(
      name,
      "<p>" +
        about +
        '</p><div class="benefit"><strong id="reward">' +
        reward +
        "</strong><small>" +
        benefit +
        '</small></div><div id="requirements"></div><button id="planSite" class="list"></button>',
      "site",
    );
    $("#planSite").onclick = () => {
      const stage = a[i + 8],
        [item, qty] = stage < 4 ? stages[stage] : data.districts[id];
      planRate = stage === 4 ? qty * (a[52] + 1) : 10;
      planner(item);
    };
    panel.scrollTop = 0;
    hud();
    return;
  }
  show(
    m[0] + " " + (ghost ? "· ◆ " + m[6] : ""),
    "<p>" +
      (k === 1 ? "Conveyor" : recipe(k)) +
      "</p><small>" +
      (k === 19 && a[93]
        ? "Full recovery · feed scrap back to a sorter."
        : k === 12 && a[59]
          ? '<span id="lanes"></span>'
          : m[8]) +
      '</small><p id="state"></p><div class="row">' +
      (![4, 13, 20, 22, 23].includes(k)
        ? '<button id="turn">↻ Rotate</button>'
        : "") +
      (ghost
        ? '<button id="repeatMachine">Repeat</button><button class="primary" id="place">Build here</button>'
        : '<button id="sell">Remove +' + m[6] + "</button>") +
      "</div>",
    ghost ? "preview" : "inspect",
  );
  let setting = ghost ? (machineSetting ?? (k === 18 ? 3 : 0)) : a[i + 15];
  if (ghost) {
    const toggle = $("#repeatMachine");
    const paint = () => {
      toggle.classList.toggle("primary", repeatMachine);
      toggle.setAttribute("aria-pressed", String(repeatMachine));
      toggle.textContent = repeatMachine ? "✓ Repeat" : "Repeat";
    };
    toggle.onclick = () => {
      repeatMachine = !repeatMachine;
      paint();
    };
    paint();
  }
  if (k === 12 && a[59] && !trial) {
    const box = document.createElement("div");
    box.innerHTML = '<div class="ratios"></div><small id="schedule"></small>';
    panel.insertBefore(box, $("#state"));
    data.patterns.forEach((seq, n) => {
      const b = document.createElement("button");
      b.dataset.ratio = n;
      const amber = seq.split("A").length - 1;
      b.textContent = n ? amber + ":" + (seq.length - amber) : "Flex";
      b.setAttribute("aria-pressed", String(setting === n));
      b.onclick = () => {
        if (n === setting) return;
        if (!ghost) {
          checkpoint([i]);
          a[i + 15] = n;
          a[i + 10] = 0;
          finished("rotate");
          inspect(i);
          return;
        }
        setting = machineSetting = n;
        for (const el of box.querySelectorAll("button"))
          el.setAttribute("aria-pressed", String(+el.dataset.ratio === n));
        invalidate();
        hud();
      };
      box.firstChild.append(b);
    });
  }
  if ([18, 20, 21].includes(k)) {
    let field = document.createElement("label");
    let options = k === 18 ? I : ["Line A", "Line B", "Line C", "Line D"];
    field.innerHTML =
      (k === 18 ? "Blue outlet " : "Freight route ") +
      "<select>" +
      options
        .map((v, n) =>
          v ? '<option value="' + n + '">' + v + "</option>" : "",
        )
        .join("") +
      "</select>";
    let select = field.querySelector("select");
    select.value = setting;
    select.onchange = () => {
      setting = +select.value;
      if (ghost) machineSetting = setting;
      if (!ghost) {
        checkpoint([i]);
        a[i + 15] = setting;
        if (needsKit(k)) {
          if (a[40] > a[4]) a[4]++;
          else a[i + 10] = 1;
        }
        finished("rotate");
      }
    };
    panel.insertBefore(field, $("#state"));
  }
  if (!ghost && [1, 12, 13, 17, 18].includes(k) && (a[i + 2] || a[i + 11])) {
    let clear = document.createElement("button");
    clear.textContent = "Clear cargo";
    clear.onclick = () => {
      a[i + 2] = a[i + 4] = a[i + 7] = a[i + 11] = a[i + 12] = 0;
      finished("remove");
    };
    panel.append(clear);
  }
  if (!trial && !ghost && a[2] > 0) {
    let copy = document.createElement("button");
    copy.textContent = "Copy line";
    copy.onclick = () => copyLine(i);
    panel.querySelectorAll(".row")[1].append(copy);
  }
  if (
    !trial &&
    !ghost &&
    a[39] &&
    ![1, 4, 12, 13, 17, 18, 20, 21, 22, 23].includes(k)
  ) {
    let boost = document.createElement("button");
    boost.id = "retrofit";
    boost.disabled = a[i + 14] || a[39] - a[7] < 3;
    boost.textContent = a[i + 14]
      ? "Twin drive installed"
      : "Double speed · 3 motors (" + (a[39] - a[7]) + " available)";
    boost.onclick = () => {
      checkpoint([i]);
      a[i + 14] = 1;
      a[7] += 3;
      finished("order");
    };
    panel.append(boost);
  }
  if (seed && !ghost && seams.has(i) && nodes.get(i) === k) {
    const scout = document.createElement("button");
    scout.className = "list";
    scout.textContent = "Find next " + I[m[3]] + " deposit ›";
    scout.onclick = () => survey(k);
    panel.append(scout);
  }
  if (seed && a[399] !== 1 && !ghost && needsPower(k)) {
    const wind = document.createElement("button");
    wind.id = "wind";
    wind.className = "list";
    wind.textContent = "Extend grid · Wind tower ◆ " + M[22][6] + " ›";
    wind.onclick = () => {
      kind = 22;
      dir = 0;
      tool(2, true);
      const spot = [-2048, -16, 16, 2048, -2064, -2032, 2032, 2064]
        .map((off) => i + off)
        .find((j) => legal(j) && !a[j] && !nodes.has(j));
      if (spot) inspect(spot, true);
    };
    panel.append(wind);
  }
  if ($("#turn"))
    $("#turn").onclick = () => {
      if (ghost) {
        dir = (dir + 1) % 4;
        invalidate();
        hud();
      } else rotate(i);
    };
  if (ghost)
    $("#place").onclick = () => {
      if (a[i] > 1 || a[1] < m[6]) return;
      checkpoint([i]);
      a.fill(0, i, i + 16);
      a[1] -= m[6];
      a.set([k, dir], i);
      a[i + 15] = setting;
      const again = repeatMachine;
      finished();
      if (again) {
        repeatMachine = true;
        machineSetting = setting;
        tool(2, true);
      }
    };
  else $("#sell").onclick = () => remove([i]);
  hud();
}
function rotate(i) {
  if (a[i] && ![4, 13, 16, 20].includes(a[i])) {
    checkpoint([i]);
    a[i + 1] = (a[i + 1] + 1) % 4;
    finished("rotate");
  }
}
function remove(ids) {
  checkpoint(ids);
  for (let i of ids)
    if (a[i] && a[i] !== 16 && !(hard() && a[i] === 4)) {
      if (a[i + 14]) a[7] -= 3;
      a[1] += M[a[i]][6];
      a.fill(0, i, i + 16);
    }
  finished("remove");
}
function sample() {
  return [...a.slice(32, 48), ...a.slice(920, 936)];
}
let planRate = 10,
  refreshPlan;
function planner(target = trial ? trial[3] : G[a[2]]?.[0] || 8) {
  tool(0);
  show(
    "Chain planner",
    '<div class="row"><select id="planItem" aria-label="Product">' +
      I.slice(0, hard() ? (a[399] === 3 ? 13 : 12) : 11)
        .map((v, n) =>
          n ? '<option value="' + n + '">' + v + "</option>" : "",
        )
        .join("") +
      '</select><select id="planRate" aria-label="Target per minute">' +
      [...new Set([5, 10, 20, 30, 60, planRate])]
        .sort((a, b) => a - b)
        .map((n) => '<option value="' + n + '">' + n + " / min</option>")
        .join("") +
      '</select></div><small id="constraint"></small><small id="surplus"></small><div id="planRows"></div><small>Standard recipes · all yard output, including salvage. Rates use the last 60s or time since opening. Tap a row to inspect or build.</small>',
    "plan",
  );
  const product = $("#planItem"),
    rate = $("#planRate");
  product.value = target;
  rate.value = planRate;
  product.onchange = rate.onchange = () => {
    planRate = +rate.value;
    planner(+product.value);
  };
  const chain = requirements(M, target, planRate);
  const list = $("#planRows");
  const surplus = chain
    .filter((r) => M[r.k][4])
    .map(({ item, k, need }) => {
      const other = M[k][3] === item ? M[k][4] : M[k][3];
      const extra = need - (chain.find((r) => r.item === other)?.need || 0);
      return extra > 0
        ? "Route " + extra + " spare " + I[other] + " / min"
        : "";
    })
    .filter(Boolean);
  $("#surplus").textContent = surplus.join(" · ");
  panel.scrollTop = 0;
  const buttons = chain.map(({ item, k }) => {
    const b = document.createElement("button");
    b.className = "list";
    b.dataset.item = item;
    b.innerHTML =
      '<canvas width="76" height="76" style="width:38px;height:38px"></canvas><span>' +
      I[item] +
      "<small></small></span><b></b>";
    sprite(b.firstChild.getContext("2d"), k, 38, 38, 74);
    list.append(b);
    return b;
  });
  let last = -1;
  refreshPlan = () => {
    if (last === Math.floor(a[0] / 5)) return;
    last = Math.floor(a[0] / 5);
    const rows = diagnose(a, M, chain, darkCell, seams);
    let limit = "",
      worst = 1;
    rows.forEach(
      (
        { item, k, index, priority, missing, blocked, count, capacity, need },
        n,
      ) => {
        const b = buttons[n],
          m = M[k],
          actual =
            samples.length > 1
              ? ((samples.at(-1)[16 + item] - samples[0][16 + item]) * 60) /
                (samples.length - 1)
              : null;
        const issue =
          priority === 4
            ? "No power"
            : blocked
              ? I[blocked] + " blocked"
              : priority === 2
                ? "Depleted"
                : missing
                  ? "Needs " + I[missing]
                  : count
                    ? "Running"
                    : m[7] > a[2]
                      ? "Tier " + m[7]
                      : "Build";
        const status = count
          ? M[a[index]][0] + " · " + issue
          : issue +
            " " +
            m[0] +
            " ×" +
            Math.ceil((need * a[132 + 10 * k]) / 600);
        const score =
          priority >= 3 && (actual ?? 0) < need
            ? -priority
            : Math.min(capacity, actual ?? Infinity) / need;
        if (score < worst || (score === worst && !count)) {
          limit = I[item] + " · " + status;
          worst = score;
        }
        const extra = Math.ceil(((need - capacity) * a[132 + 10 * k]) / 600);
        b.querySelector("small").textContent =
          status +
          (count && extra > 0 && priority < 2
            ? " · add " + extra + " " + m[0]
            : "");
        b.lastChild.textContent =
          (actual === null ? "–" : Math.round(actual)) + " / " + need;
        b.lastChild.style.color = score < 1 ? "#ffbd79" : "var(--mint)";
        b.onclick = () => {
          if (count) {
            jump(
              (((index - 1024) / 16) % 128) - 64,
              Math.floor((index - 1024) / 2048) - 64,
              true,
            );
            const back = document.createElement("button");
            back.className = "list";
            back.textContent = "‹ " + I[target] + " plan";
            back.onclick = () => planner(target);
            panel.append(back);
          } else {
            tool(2);
            const entry = panel.querySelector('[data-k="' + k + '"]');
            if (entry && !entry.disabled) entry.click();
            else entry?.scrollIntoView({ block: "center" });
          }
        };
      },
    );
    $("#constraint").textContent =
      (limit || (samples.length > 1 ? "Target met" : "Measuring")) +
      " · made / needed per min";
  };
  hud();
}
function ledger() {
  let rows = I.map((name, i) => {
    if (!i || (i >= 11 && !hard()) || (i === 12 && a[399] !== 3)) return "";
    let series = [];
    for (let end = samples.length - 1; end > 0; end -= 5) {
      let start = Math.max(0, end - 5);
      series.unshift(samples[end][16 + i] - samples[start][16 + i]);
    }
    let peak = Math.max(1, ...series);
    let bars = series
      .map(
        (n) =>
          '<i style="height:' +
          Math.max(2, (n / peak) * 17) +
          "px;opacity:" +
          (n ? 1 : 0.15) +
          '"></i>',
      )
      .join("");
    return (
      '<div class="flow"><span>' +
      name +
      '</span><span class="bars">' +
      bars +
      "</span><em>" +
      (a[920 + i] - samples[0][16 + i]) +
      "</em><b>" +
      (a[32 + i] - samples[0][i]) +
      "</b><span>" +
      a[32 + i] +
      "</span></div>"
    );
  });
  $("#ledger").innerHTML =
    '<div class="flow"><small>Material</small><small>Output</small><small>Made</small><small>Sent</small><small>Total</small></div>' +
    rows.join("");
}
let samples = [sample()];
function chooseSlot() {
  tool(0);
  slots({
    storage: localStorage,
    key,
    show,
    save,
    snapshot,
    say,
    data: originalData,
  });
}
$("#slotMenu").onclick = chooseSlot;
function downloadFile(value, label) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(
    new Blob([JSON.stringify(value)], { type: "application/json" }),
  );
  link.download = "slagworks-" + label + "-" + Date.now() + ".json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
function reviewArchive(file) {
  if (
    !Array.isArray(file.yards) ||
    !file.yards.length ||
    file.yards.length > 1000
  )
    throw Error();
  const entries = file.yards.map((s) => ({
    s,
    base: homeKey(s, originalData),
  }));
  const library = checkedLines(file.lines ?? []);
  show(
    "Import as copies?",
    "<p>" +
      entries.length +
      " factories · " +
      library.length +
      ' blueprints</p><small>Existing slots stay intact. Identical blueprints are skipped.</small><button class="primary" id="restoreAll">Import copies</button>',
  );
  $("#restoreAll").onclick = () => {
    try {
      const merged = lines(),
        seen = new Set(merged.map((e) => JSON.stringify(e.tiles))),
        names = new Set(merged.map((e) => e.name));
      for (const e of library) {
        const signature = JSON.stringify(e.tiles);
        if (seen.has(signature)) continue;
        let name = e.name.slice(0, 32) || "Blueprint",
          n = 2;
        const base = name;
        while (names.has(name)) name = base.slice(0, 24) + " " + n++;
        merged.push({ name, tiles: e.tiles });
        seen.add(signature);
        names.add(name);
      }
      importCopies(
        localStorage,
        entries,
        libraryKey,
        library.length ? merged : null,
      );
      tool(0);
      say("Imported " + entries.length + " copies · open Save slots");
    } catch {
      say("Import failed · check storage and blueprint library");
    }
  };
}
function backupPanel() {
  tool(0);
  show(
    "Yard saves",
    '<button id="allSlots" class="list">Save slots · switch or copy ›</button><div class="row"><button id="download">Export yard</button><button id="upload">Restore file</button></div><button class="list" id="downloadAll">Export all slots + blueprints ↓</button><button class="list" id="recover">Recover previous save as a copy ›</button><small id="offline"></small><input type="file" accept=".json,application/json" hidden>',
  );
  $("#allSlots").onclick = chooseSlot;
  $("#download").onclick = () => downloadFile(snapshot(), key);
  $("#downloadAll").onclick = () => {
    try {
      const yards = slotList(localStorage, originalData)
        .filter((row) => row.key !== key)
        .map((row) => row.s);
      downloadFile(
        {
          format: "slagworks-1",
          yards: [snapshot(), ...yards],
          lines: lines(),
        },
        "all",
      );
    } catch {
      say("Cannot read all slots · export this yard separately");
    }
  };
  const recover = $("#recover");
  try {
    const old = validate(
      JSON.parse(localStorage.getItem(backup)),
      data,
      trial ? scenario : 0,
    );
    recover.onclick = () => reviewArchive({ yards: [old] });
  } catch {
    recover.hidden = true;
  }
  offlineStatus();
  let input = panel.querySelector("input");
  $("#upload").onclick = () => input.click();
  input.onchange = async () => {
    let file = input.files[0];
    input.value = "";
    if (!file) return;
    try {
      if (file.size > 20000000) throw Error();
      const parsed = JSON.parse(await file.text());
      if (parsed.format === "slagworks-1") return reviewArchive(parsed);
      if (homeKey(parsed, originalData) !== baseKey)
        return reviewArchive({ yards: [parsed] });
      let s = validate(parsed, data, trial ? scenario : 0);
      show(
        "Restore this yard?",
        "<p>" +
          s.cells.length +
          " tiles · ◆ " +
          s.head[1] +
          " · " +
          s.head[40] +
          ' robots shipped</p><p>Keep both layouts or replace this slot.</p><div class="row"><button class="primary" id="copyFile">Import copy</button><button id="restore">Replace current save</button></div>',
      );
      $("#copyFile").onclick = () => reviewArchive({ yards: [s] });
      $("#restore").onclick = () => {
        if (stale) return;
        try {
          localStorage.setItem(backup, JSON.stringify(snapshot()));
          localStorage.setItem(key, JSON.stringify(s));
        } catch {
          return say("Restore failed · check device storage");
        }
        // Suppress the outgoing page's pagehide save after a successful replacement.
        stale = true;
        location.reload();
      };
    } catch {
      say("Use a valid backup for this yard");
    }
  };
}
$("#stats").onclick = () => {
  tool(0);
  show(
    "Production",
    '<div class="row"><button id="planner">Chain planner ›</button><button id="saver"></button></div><small>Last minute · total shows lifetime shipments</small><div id="ledger"></div><div class="row"><button id="audio"></button><button id="saves">Saves</button><button id="diagnose">Find jams ›</button></div>',
    "stats",
  );
  $("#planner").onclick = () => planner();
  $("#saves").onclick = backupPanel;
  const powerMode = $("#saver");
  function labelSaver() {
    powerMode.setAttribute("aria-pressed", String(saver));
    powerMode.textContent = "Battery saver " + (saver ? "on" : "off");
  }
  labelSaver();
  powerMode.onclick = () => {
    saver = !saver;
    try {
      localStorage.slagSaver = saver ? "1" : "0";
    } catch {}
    labelSaver();
    invalidate();
  };
  let audio = $("#audio");
  const label = () => (audio.textContent = "Sound " + (audible ? "on" : "off"));
  label();
  audio.onclick = () => {
    audible = !audible;
    setSound(audible);
    sound("tap");
    label();
  };
  $("#diagnose").onclick = () => $("#map").click();
  hud();
};
$("#goal").onclick = () => (cityActive() ? cityPanel() : orders());
function shiftHint(g) {
  const n = a[399] === 3 ? 3 : 2;
  return (
    "Shift " +
    (1 + a[403]) +
    "/2 · " +
    Math.ceil((300 - a[400]) / 10) +
    "s · " +
    I[g[0]] +
    " " +
    (a[404] ? a[32 + g[0]] - a[401] : 0) +
    "/" +
    2 * n +
    " · Plates " +
    (a[404] ? a[36] - a[402] : 0) +
    "/" +
    n
  );
}
function orders() {
  if (trial) return trialInfo();
  tool(0);
  show(
    "Research orders",
    '<button class="primary" id="lab">Research lab ›</button> <button id="yards">Challenges ›</button><button class="list" id="runs">Seeded runs ›</button>' +
      (hard()
        ? "<p>Ship at NW or SE. Feed research to the NE lab. Drain press slag into a Reclaimer. Extend towers from powered ground. After plates, meet both targets for two consecutive 30-second shifts and fill the order total. Tap obstacles to clear them. Restore the east rail bridge on the map for another port.</p>"
        : "<p>Ship to any depot to unlock the next machine. Earlier shipments count.</p>") +
      G.map(
        ([i, n, t], j) =>
          '<div class="list"><span>' +
          t +
          "<small>" +
          I[i] +
          " · " +
          Math.min(a[i + 32], n) +
          " / " +
          n +
          "</small></span><b>" +
          (j < a[2] ? "✓" : j === G.length - 1 ? "Yard master" : M[6 + j][0]) +
          "</b></div>",
      ).join(""),
  );
  $("#lab").onclick = lab;
  $("#runs").onclick = worlds;
  $("#yards").onclick = trials;
}
const cityActive = () => a[8] === 4 && a[2] === G.length;
function cityPanel() {
  tool(0);
  show(
    a[52] ? "City online · rank " + a[52] : "City commissioning",
    skyline(a, data, idx) +
      '<p>Supply all four in one minute for ◆ 5,000.</p><small>Last minute · current / target · tap to travel</small><div id="cityRows"></div><div class="row"><button id="orders">Research</button><button id="newYard">Seeded runs</button></div>',
    "city",
  );
  $("#newYard").onclick = worlds;
  $("#orders").onclick = orders;
  hud();
}
function districtRows() {
  let el = $("#cityRows");
  if (!el.children.length)
    data.projects.forEach(([name, x, y], j) => {
      let button = document.createElement("button");
      button.className = "list";
      button.innerHTML =
        "<span>" +
        name +
        "<small>" +
        I[data.districts[j][0]] +
        "</small></span><b></b>";
      button.onclick = () => jump(x, y, true);
      el.append(button);
    });
  data.districts.forEach(([, n], j) => {
    const delivered = a[48 + j],
      target = n * (a[52] + 1),
      button = el.children[j];
    button.lastChild.textContent =
      a[55 + j] + " · " + delivered + " / " + target;
    button.style.setProperty(
      "--filled",
      Math.min(100, (delivered * 100) / target) + "%",
    );
    button.style.setProperty(
      "--pace",
      delivered >= target
        ? "#76edc1"
        : delivered * 600 < target * a[54]
          ? "#ffb973"
          : "#c0e6df",
    );
  });
}
function contract() {
  if (cityActive()) {
    let done = data.districts.filter(
      ([, n], j) => a[48 + j] >= n * (a[52] + 1),
    ).length;
    return (
      "City rank " +
      a[52] +
      " · " +
      done +
      "/4 supplied · " +
      Math.ceil((600 - a[54]) / 10) +
      "s<small>Tap for district quotas · best output ×" +
      a[53] +
      "</small>"
    );
  }

  if (trial) {
    let [name, , , u, v, stars] = trial;
    return (
      name +
      " · " +
      Math.ceil((600 - a[5]) / 10) +
      "s　<b>★ " +
      a[14] +
      "</b><small>" +
      I[u] +
      " " +
      a[16 + u] +
      " + " +
      I[v] +
      " " +
      a[16 + v] +
      "　·　Next " +
      (stars.find((n) => n > a[14]) || "✓") +
      "</small>"
    );
  }
  let [i, n, j, m] = data.contracts[a[6] % 3],
    scale = 1 + Math.floor(a[6] / 3);
  return (
    "Shift " +
    (a[6] + 1) +
    " · " +
    Math.ceil((600 - a[5]) / 10) +
    "s left · ◆ 500<small>" +
    I[i] +
    " " +
    a[16 + i] +
    "/" +
    n * scale +
    "　" +
    I[j] +
    " " +
    a[16 + j] +
    "/" +
    m * scale +
    " · retries free</small>"
  );
}
function hud() {
  if (menu === "copy" && !panel.hidden) refreshLine?.();
  const tier = a[2],
    g = G[tier],
    jam =
      !seed &&
      a[idx(0, 0)] === 3 &&
      a[idx(0, 0) + 1] === 1 &&
      a[idx(0, 0) + 3] &&
      !a[idx(-1, 0)];
  $("#cash").textContent =
    "◆ " + (a[1] > 99999 ? (a[1] / 1000).toFixed(1) + "k" : a[1]);
  $("#undo").disabled = !history.length;
  $("#goal").innerHTML = g
    ? "<b>0" +
      (tier + 1) +
      "</b>　Ship " +
      g[1] +
      " " +
      [
        "",
        "",
        "",
        "",
        "plates",
        "wire coils",
        "circuits",
        "motors",
        "robots",
        "pellets",
        "servos",
      ][g[0]] +
      '<span style="float:right">' +
      a[32 + g[0]] +
      " / " +
      g[1] +
      '　›</span><meter min="0" max="' +
      g[1] +
      '" value="' +
      a[32 + g[0]] +
      '"></meter><small>' +
      (hard()
        ? tier
          ? shiftHint(g)
          : "Press → port · Blue slag outlet → Reclaimer → port"
        : jam
          ? "Plastic blocked · connect the blue outlet to the left depot"
          : tier
            ? data.hints[tier]
            : seed
              ? "Build Sorter → Press → Depot. Drain plastic too."
              : "Unlocks Granulator, Divider & Copy line") +
      "</small>"
    : contract();
  $("#copyBar").hidden = !(sourceTile && menu === "copy" && panel.hidden);
  note.textContent =
    menu === "area" || (sourceTile && menu === "copy")
      ? performance.now() < until
        ? flash
        : sourceTile
          ? blueprint.length +
            (blueprint.length === 1 ? " tile" : " tiles") +
            " · Tap to place gold anchor · Drag to reselect"
          : "Drag around equipment · Two fingers to pan"
      : blueprint && menu !== "naming"
        ? "Tap a new anchor · Move cancels"
        : performance.now() < until
          ? flash
          : !panel.hidden
            ? ""
            : [
                seed
                  ? difficulties[a[399]] +
                    " · Seed " +
                    seed +
                    (hard()
                      ? " · ⚡ " +
                        a[420] +
                        "/" +
                        a[421] +
                        (a[420] > a[421] ? " · Overload" : "")
                      : " · Tap the order to switch runs")
                  : "" + (jam ? "Drag the blue arrow ← to the depot" : ""),
                "End on a belt to merge · Trace back to cancel",
                repeatMachine
                  ? "Repeat " + M[kind][0] + " · Move to finish"
                  : "Place " + M[kind][0] + " on a tile or belt",
                "Tap a machine or belt to turn it",
                "Drag to reclaim · full refund",
              ][mode];
  const prospect = $("#prospect");
  prospect.hidden = !(
    menu !== "area" &&
    seed &&
    a[399] !== 1 &&
    mode === 0 &&
    !blueprint &&
    panel.hidden &&
    performance.now() >= until &&
    a[940] <= 90 &&
    a[idx(...data.wrecks[0])] === 2 &&
    !data.wrecks.some(
      ([x, y, k], n) => n && k === 2 && a[idx(x, y)] === 2 && a[940 + n],
    )
  );
  if (!prospect.hidden) {
    note.textContent = "";
    prospect.textContent =
      (a[940]
        ? a[940] + " rich scrap left"
        : hard()
          ? "Starter heap depleted"
          : "Starter heap at ⅛ speed") + " · Scout deposits ›";
  }
  if (menu === "preview") {
    const gap = M[kind][6] - a[1];
    $("#place").disabled = gap > 0;
    $("#place").textContent = gap > 0 ? "Need ◆ " + gap : "Build here";
    let targets = [4, 20, 22, 23].includes(kind)
      ? []
      : [
          dir,
          ...(M[kind][4] || bonusItem(sel) || split(kind)
            ? [(dir + 1) % 4]
            : []),
        ];
    let incoming = D.flatMap((off, side) => {
      let j = sel + off,
        k = a[j],
        travel = (side + 2) % 4;
      if (!k || [4, 16, 20, 22, 23].includes(k)) return [];
      let primary = a[j + 1] === travel,
        secondary = (split(k) || M[k][4]) && (a[j + 1] + 1) % 4 === travel;
      if (!primary && !secondary && k !== 13) return [];
      let item =
        k === 13
          ? a[j + (travel % 2 ? 11 : 2)]
          : M[k][secondary ? 4 : 3] || a[j + 2];
      return [
        "→↓←↑"[side] +
          " " +
          (I[item] || "belt") +
          (item &&
          !(kind === 19 && item >= 11) &&
          M[kind][1] !== item &&
          M[kind][2] !== item &&
          ![4, 12, 17, 18, 20].includes(kind)
            ? " ×"
            : ""),
      ];
    });
    let details = targets.map((d, n) => {
      let k = a[sel + D[d]],
        output = M[kind][3 + n] || (n && bonusItem(sel));
      return (
        "→↓←↑"[d] +
        " " +
        (I[output] || "Cargo") +
        " · " +
        (!k
          ? "open"
          : (k === 19 && output >= 11) ||
              k === 1 ||
              [4, 12, 13, 17, 18, 20].includes(k) ||
              !output ||
              M[k].slice(1, 3).includes(output)
            ? M[k][0]
            : "incompatible")
      );
    });
    $("#state").textContent =
      (a[sel] ? "Replace belt · " : "") +
      (incoming.length ? "In " + incoming.join(" / ") + " · " : "") +
      (details.length
        ? "Out " + details.join(" / ")
        : "Accepts from every side");
  }
  if (menu === "inspect")
    $("#state").textContent = a[sel + 7]
      ? "Blocked · " +
        I[a[sel + (a[sel + 7] === 2 ? (a[sel] === 13 ? 11 : 3) : 2)]]
      : a[sel] === 1 || split(a[sel]) || a[sel] === 13
        ? I[a[sel + 2]] || "Empty"
        : a[sel] === 4
          ? a[sel + 8] + " shipped"
          : a[sel + 8] +
            " made · " +
            (600 / Math.ceil(a[132 + 10 * a[sel]] / (1 + a[sel + 14]))).toFixed(
              1,
            ) +
            "/min capacity " +
            [1, 2]
              .filter((n) => M[a[sel]][n])
              .map((n) => I[M[a[sel]][n]] + " ×" + a[sel + 4 + n])
              .join(" ");
  if ((menu === "inspect" || menu === "preview") && $("#schedule")) {
    const preview = menu === "preview",
      seq = data.patterns[preview ? machineSetting || 0 : a[sel + 15]],
      phase = preview ? 0 : a[sel + 10],
      d = preview ? dir : a[sel + 1];
    const arrows = "→↓←↑";
    const destinations = [d, (d + 1) % 4].map((side, n) => {
      let j = sel + D[side],
        heading = side;
      const seen = new Set();
      while (a[j] === 1 || a[j] === 13) {
        if (seen.has(j)) return "Loop";
        seen.add(j);
        if (a[j] === 1) heading = a[j + 1];
        j += D[heading];
      }
      return j === sel ? "Loop" : M[a[j]]?.[0] || "Open";
    });
    $("#lanes").innerHTML = destinations
      .map(
        (name, n) =>
          '<b style="color:' +
          (n ? "#58d9f7" : "#ffc348") +
          '">' +
          arrows[(d + n) % 4] +
          " " +
          name +
          "</b>",
      )
      .join("　/　");
    $("#schedule").innerHTML = seq
      ? Array.from(
          seq,
          (out, j) =>
            '<b style="color:' +
            (out === "A" ? "#ffc348" : "#58d9f7") +
            '">' +
            (j === phase ? "[" : " ") +
            arrows[(d + Number(out === "B")) % 4] +
            (j === phase ? "]" : " ") +
            "</b>",
        ).join("") +
        (!preview && a[sel + 7] ? " Waiting for " : " Next · ") +
        destinations[Number(seq[phase] === "B")]
      : "Alternates · skips blocked outlets";
  }
  if (menu === "inspect" && [20, 21].includes(a[sel])) {
    let base = 800 + 24 * a[sel + 15];
    $("#state").textContent =
      ["Loading", "In transit", "Unloading", "Returning"][a[base + 1]] +
      " · " +
      (a[base] - a[base + 3]) +
      " / 8 · " +
      Array.from(a.slice(base + 4 + a[base + 3], base + 4 + a[base]))
        .map((n) => I[n])
        .join(", ");
  }
  if (seed && (menu === "preview" || menu === "inspect")) {
    let k = menu === "preview" ? kind : a[sel],
      status = $("#state");
    if (needsKit(k) && (menu === "preview" || a[sel + 10]))
      status.textContent =
        menu === "preview" && a[40] > a[4]
          ? "Auto-build · spends 1 shipped robot"
          : "Construction · deliver 1 plate or robot here by belt";
    if (hard() && k >= 22 && !power[(sel - 1024) / 16])
      status.textContent = "Outside grid · connect a tower first";
    else if (k === 22)
      status.textContent = hard()
        ? a[399] === 3
          ? "Relay only · Feed gasifiers for capacity"
          : "Connected · +3 capacity"
        : "Wind · continuous power";
    if (k === 23 && (!hard() || power[(sel - 1024) / 16]))
      status.textContent =
        menu === "preview"
          ? "Feed plastic from any side"
          : (a[sel + 4]
              ? "Running · " + Math.ceil(a[sel + 4] / 10) + "s"
              : "Needs plastic") +
            " · " +
            a[sel + 5] +
            " in reserve";
    if ($("#wind")) $("#wind").hidden = !darkCell(sel, k);
    if (needsPower(k))
      status.textContent =
        (darkCell(sel, k)
          ? "⚡ No power · build a wind tower. "
          : hard() && a[420] > a[421]
            ? "⚡ Overloaded · add capacity. "
            : "⚡ Powered · ") + status.textContent;
    if (hard() && k >= 22)
      status.textContent += " · Grid " + a[420] + "/" + a[421];
    if (a[399] !== 1 && [2, 14, 15].includes(k) && seams.has(sel)) {
      let n = a[seams.get(sel)];
      if (bonusItem(sel))
        status.textContent =
          "Every fourth scrap also outputs " + I[bonusItem(sel)] + " clockwise";
      status.textContent =
        (n
          ? n + " rich units left · "
          : hard()
            ? "Depleted · "
            : "Tailings · ⅛ speed · ") +
        (n ? status.textContent : "expand at another site");
    }
  }
  if (menu === "inspect") {
    const k = a[sel];
    if (a[91] && [20, 21].includes(k))
      $("#state").textContent += " · Express freight";
    if (a[92] && [5, 7].includes(k))
      $("#state").textContent += " · Hot rolling";
    if (a[94] && needsPower(k)) $("#state").textContent += " · 8 per input";
  }
  if (menu === "site") {
    let stages = data.projects[a[sel + 1]][3],
      stage = a[sel + 8];
    const id = a[sel + 1],
      current = stage < 4 ? stages[stage] : data.districts[id];
    $("#reward").textContent =
      (stage === 4 ? "Active · " : "Unlock · ") + data.rewards[id][0];
    $("#planSite").textContent =
      "Plan " +
      I[current[0]] +
      (stage === 4 ? " · " + current[1] * (a[52] + 1) + "/min" : " supply") +
      " ›";
    $("#requirements").innerHTML =
      "<small>Deliver directly by belt · ◆ 250 per stage</small>" +
      stages
        .map(
          ([id, n], j) =>
            '<div class="row">' +
            I[id] +
            "<b>" +
            (j < stage ? "✓" : (j === stage ? a[sel + 5] : 0) + " / " + n) +
            "</b></div>",
        )
        .join("");
  }
  if (menu === "city") districtRows();
  if (menu === "site" && a[sel + 8] === 4) {
    let id = a[sel + 1],
      [item, n] = data.districts[id];
    $("#requirements").innerHTML =
      "<p>Restored" +
      (seed ? " · supplies power within six tiles" : "") +
      "</p><b>" +
      I[item] +
      " · " +
      a[48 + id] +
      " / " +
      n * (a[52] + 1) +
      " per minute</b><small>" +
      (cityActive()
        ? "Deliver directly here."
        : "Restore all four sites and finish robot research to start.") +
      "</small>";
  }
  if (menu === "plan") refreshPlan();
  if (menu === "stats") ledger();
  if (menu === "atlas") updateRail?.();
}
const points = new Map(),
  clamp = (x, l, r) => Math.max(l, Math.min(r, x));
function cell(x, y) {
  let u = Math.round(cx + (x - w / 2) / z),
    v = Math.round(cy + (y - h / 2) / z);
  return Math.abs(u) <= bound && Math.abs(v) <= bound ? idx(u, v) : 0;
}
let stroke = [];
function extend(i) {
  if (mode !== 1) return trace(i);
  if (stroke.at(-1) === i) return;
  path = stroke;
  trace(i);
  path = detour(a, stroke, legal);
}
function trace(i) {
  if (!i) return;
  if (!path.length) {
    path.push(i);
    return;
  }
  let p = path.at(-1);
  while (p !== i) {
    let dx = ((i - 1024) % 2048) - ((p - 1024) % 2048);
    p += dx ? Math.sign(dx) * 16 : Math.sign(i - p) * 2048;
    let j = path.indexOf(p);
    if (j >= 0) path.length = j + 1;
    else path.push(p);
  }
}
function direction(j) {
  return D.indexOf(path[j + 1] - path[j]);
}
function route() {
  if (!path.every(legal)) return say("Stay inside the marked yard");
  let changes = [];
  for (let j = 0; j < path.length; j++) {
    let i = path[j],
      d = direction(j);
    if (a[i] === 13 && j && direction(j - 1) === d) continue;
    if (
      a[i] === 1 &&
      j &&
      d >= 0 &&
      direction(j - 1) === d &&
      d % 2 !== a[i + 1] % 2
    ) {
      if (a[2] < 2) return say("Overpasses unlock after pellets");
      changes.push([i, d, 13]);
      continue;
    }
    if (a[i] > 1) {
      if (j === path.length - 1 && j > 0) {
        let source = path[0],
          m = M[a[source]],
          target = M[a[i]];
        let output = m && m[a[source + 1] === direction(0) ? 3 : 4];
        if (
          output &&
          ![4, 12, 13, 16, 17, 18, 20].includes(a[i]) &&
          !(a[i] === 19 && output >= 11) &&
          !(a[i] >= 5 && a[i] <= 11 && a[i + 10] && [4, 8].includes(output)) &&
          !target.slice(1, 3).includes(output)
        )
          return say(target[0] + " cannot take " + I[output]);
      }
      if (j && j < path.length - 1) return say("Route around the machine");
      if (
        (!j &&
          d >= 0 &&
          !(
            d === a[i + 1] ||
            ((M[a[i]][4] || bonusItem(i) || split(a[i])) &&
              d === (a[i + 1] + 1) % 4)
          )) ||
        (!j && [4, 16, 20, 22, 23].includes(a[i]))
      )
        return say("Start at a colored outlet");
      continue;
    }
    if (d === -1) d = j ? direction(j - 1) : dir;
    if (j && j === path.length - 1 && a[i] === 1) continue;
    changes.push([i, d]);
  }
  if (changes.length) {
    checkpoint(changes.map(([i]) => i));
    for (let [i, d, k = 1] of changes) {
      if (k === 13) {
        let old = a[i + 1];
        if (old % 2) {
          a[i + 11] = a[i + 2];
          a[i + 12] = a[i + 4];
          a[i + 13] = old;
          a[i + 2] = 0;
          a[i + 4] = 0;
        } else a[i + 9] = old;
      }
      a.set([k, d], i);
    }
    finished("belt");
  }
}
function handle(x, y) {
  if (mode || menu === "area" || blueprint || !panel.hidden) return null;
  const i = cell(x, y),
    k = a[i];
  if (!i || k < 2 || [4, 13, 16, 20].includes(k)) return null;
  let px = cx + (x - w / 2) / z,
    py = cy + (y - h / 2) / z;
  const d = a[i + 1];
  for (let side of M[k][4] || bonusItem(i) || split(k)
    ? [d, (d + 1) % 4]
    : [d]) {
    if (
      Math.hypot(
        px - Math.round(px) - 0.42 * Math.cos(side * A),
        py - Math.round(py) - 0.42 * Math.sin(side * A),
      ) < 0.29
    )
      return [i, side];
  }
  return null;
}
let startPt, moved, multi, port, lastTarget;
function drawConnection(i) {
  if (i === lastTarget) return;
  lastTarget = i;
  path = connect(a, port[0], port[1], i, legal);
}

canvas.onpointerdown = (e) => {
  canvas.setPointerCapture(e.pointerId);
  let p = [e.clientX, e.clientY];
  points.set(e.pointerId, p);
  multi = points.size > 1;
  boxStart = boxEnd = 0;
  stroke = [];
  path = [];
  invalidate();
  if (!multi) {
    startPt = p;
    moved = false;
    port = handle(...p);
    if (menu === "area" || (sourceTile && menu === "copy"))
      boxStart = cell(...p);
    lastTarget = 0;
    if (mode === 1 || mode === 4) extend(cell(...p));
  }
};
canvas.onpointermove = (e) => {
  let p = points.get(e.pointerId);
  if (!p) return;
  let q = [e.clientX, e.clientY],
    other = [...points.values()].find((v) => v !== p);
  points.set(e.pointerId, q);
  invalidate();
  if (other) {
    let dist = (r) => Math.hypot(r[0] - other[0], r[1] - other[1]);
    let nz = clamp((z * dist(q)) / Math.max(1, dist(p)), 19, 110);
    cx += (p[0] + other[0] - w) / (2 * z) - (q[0] + other[0] - w) / (2 * nz);
    cy += (p[1] + other[1] - h) / (2 * z) - (q[1] + other[1] - h) / (2 * nz);
    z = nz;
  } else if (!multi) {
    moved ||= Math.hypot(q[0] - startPt[0], q[1] - startPt[1]) > 6;
    if (boxStart) {
      if (moved) boxEnd = cell(...q);
    } else if (port) drawConnection(cell(...q));
    else if (mode === 1 || mode === 4) extend(cell(...q));
    else {
      cx -= (q[0] - p[0]) / z;
      cy -= (q[1] - p[1]) / z;
    }
  }
  cx = clamp(cx, -bound, bound);
  cy = clamp(cy, -bound, bound);
};
canvas.onpointercancel = (e) => {
  points.delete(e.pointerId);
  multi = true;
  boxStart = boxEnd = 0;
  path = [];
  invalidate();
};
canvas.onpointerup = (e) => {
  points.delete(e.pointerId);
  if (multi) return;
  let i = cell(e.clientX, e.clientY);
  invalidate();
  if (boxStart) {
    const start = boxStart;
    boxStart = boxEnd = 0;
    if (moved || menu === "area") {
      if (i) selectArea(start, i);
      return;
    }
  }
  if (port && moved) {
    drawConnection(i);
    if (path.length) route();
    else say("No clear route from this outlet");
    port = null;
    path = [];
    return;
  }
  if (mode === 1 || mode === 4) {
    extend(i);
    if (mode === 1) {
      if (i && (!moved || path.length > 1)) route();
    } else if (path.length) remove(path);
    path = [];
    return;
  }
  if (moved || !i) return;
  if (hard() && mode === 0 && !blueprint && data.blocked.has(i))
    return crossing(i);
  if (blueprint) stamp(i);
  else if (mode === 3) rotate(i);
  else if (mode === 2) {
    if (menu === "shop") return;
    if (!fits(i, kind))
      return say(
        data.blocked?.has(i)
          ? hard()
            ? "Move → tap terrain to clear it"
            : "Flooded ground"
          : "Place salvagers on gold scrap heaps",
      );
    if ([14, 15].includes(kind) && nodes.get(i) !== kind)
      return say("Find a matching wreck on the yard map");
    if (a[i] <= 1) {
      if (a[i]) dir = a[i + 1];
      inspect(i, true);
    } else say("Choose an empty tile");
  } else if (a[i]) inspect(i);
  else if (nodes.has(i)) {
    let k = nodes.get(i);
    if (a[2] < M[k][7] || a[1] < M[k][6])
      say(M[k][0] + " · Tier " + M[k][7] + " · ◆ " + M[k][6]);
    else {
      kind = k;
      dir = 0;
      inspect(i, true);
    }
  } else tool(0);
};
function crossing(i) {
  const rail = i === idx(...data.bridge);
  const type = obstacle(seed, i);
  const [plates, motors, bots] = rail
    ? [20, 8, 2]
    : type === 1
      ? [4, 0, 0]
      : type === 2
        ? [0, 0, 1]
        : [2, 1, 0];
  show(
    rail
      ? "Restore east rail bridge"
      : type === 1
        ? "Clear ruins"
        : type === 2
          ? "Decontaminate"
          : "Build crossing",
    "<p>" +
      (rail
        ? "Open a permanent remote shipping port on the eastern line. Deliver goods here instead of hauling everything home."
        : "Clear this tile permanently for construction.") +
      "</p><p>" +
      plates +
      " plates · " +
      motors +
      " motors" +
      (bots ? " · " + bots + " robots" : "") +
      '</p><button id="bridge">Build</button>',
  );
  $("#bridge").disabled =
    a[36] - a[3] < plates || a[39] - a[7] < motors || a[40] - a[4] < bots;
  $("#bridge").onclick = () => {
    a[3] += plates;
    a[7] += motors;
    a[4] += bots;
    if (rail) {
      a[422] = 1;
      put(...data.bridge, 4);
    }
    cleared.add(i);
    data.blocked.delete(i);
    data.pits = data.pits.filter(([x, y]) => idx(x, y) !== i);
    prev = null;
    tool(0);
    save();
  };
}
canvas.onwheel = (e) => {
  e.preventDefault();
  z = clamp(z * Math.exp(-e.deltaY * 0.002), 19, 110);
  invalidate();
};
// Cosmetic transients never write into the simulation.
let pulses = new Map(),
  lastCounts = new Map();
function impact(i, t, k) {
  let count = a[i + 8],
    previous = lastCounts.get(i);
  if (previous !== undefined && count > previous) pulses.set(i, t);
  lastCounts.set(i, count);
  const age = t - (pulses.get(i) ?? -100);
  if (age < 0 || age > 6) return;
  let v = age / 6;
  c.save();
  c.globalAlpha = 1 - v;
  if (k === 4) {
    c.fillStyle = "#19443e";
    c.beginPath();
    c.roundRect(-17, -45 - v * 23, 34, 20, 6);
    c.fill();
    c.fillStyle = "#97ffd7";
    c.font = "bold 16px sans-serif";
    c.fillText("+1", -10, -30 - v * 23);
  } else {
    for (let n = 0; n < 5; n++) {
      let dir = n * 1.257,
        r = 23 + v * 18;
      c.fillStyle = n % 2 ? "#ffce4e" : "#fff6c4";
      c.fillRect(Math.cos(dir) * r, Math.sin(dir) * r - v * 9, 4, 4);
    }
  }
  c.restore();
}
const inlets = new Int8Array(16384).fill(-1);
const beltTiles = new Int32Array(16384),
  dx = [1, 0, -1, 0],
  dy = [0, 1, 0, -1];
let terrainX = 0,
  terrainY = 0;
let terrain = document.createElement("canvas"),
  prev = "";
function render(t) {
  let x0 = Math.floor(cx - w / 2 / z),
    x1 = Math.ceil(cx + w / 2 / z),
    y0 = Math.floor(cy - h / 2 / z),
    y1 = Math.ceil(cy + h / 2 / z);
  // A small apron absorbs ordinary finger motion without repainting the ground.
  const padding = 96,
    r = c.getTransform().a;
  let key = [z, w, h, r].join();
  if (
    key !== prev ||
    Math.abs(cx - terrainX) * z > padding ||
    Math.abs(cy - terrainY) * z > padding
  ) {
    terrainX = cx;
    terrainY = cy;
    const pad = Math.ceil(padding / z);
    prev = key;
    const tw = canvas.width + Math.ceil(2 * padding * r),
      th = canvas.height + Math.ceil(2 * padding * r);
    if (terrain.width !== tw) terrain.width = tw;
    if (terrain.height !== th) terrain.height = th;
    let bg = terrain.getContext("2d");
    bg.setTransform(c.getTransform());
    bg.fillStyle = "#9a987f";
    bg.fillRect(0, 0, w + 2 * padding, h + 2 * padding);
    bg.translate(padding, padding);
    bg.translate(w / 2 - cx * z, h / 2 - cy * z);
    bg.scale(z / 64, z / 64);
    for (let x = x0 - pad; x <= x1 + pad; x++)
      for (let y = y0 - pad; y <= y1 + pad; y++)
        if (Math.abs(x) <= bound && Math.abs(y) <= bound) {
          ground(bg, x * 64, y * 64, idx(x, y) + seed);
          if (data.blocked?.has(idx(x, y))) {
            if (hard() && idx(x, y) === idx(...data.bridge)) {
              bg.fillStyle = "#463937";
              bg.fillRect(x * 64 - 32, y * 64 - 32, 64, 64);
              bg.fillStyle = "#ffbc49";
              bg.font = "bold 20px system-ui";
              bg.fillText("RAIL", x * 64 - 24, y * 64 + 6);
              continue;
            }
            const type = hard() ? obstacle(seed, idx(x, y)) : 0;
            if (type === 1 || type === 2) {
              bg.fillStyle = type === 1 ? "#877669" : "#687b46";
              bg.fillRect(x * 64 - 32, y * 64 - 32, 65, 65);
              bg.fillStyle = type === 1 ? "#b8a18b" : "#d3ed65";
              if (type === 1) {
                for (const [dx, dy] of [
                  [-21, 7],
                  [3, 7],
                  [-10, -9],
                ])
                  bg.fillRect(x * 64 + dx, y * 64 + dy, 21, 13);
              } else {
                bg.font = "bold 32px system-ui";
                bg.fillText("⚠", x * 64 - 16, y * 64 + 11);
              }
              continue;
            }
            bg.fillStyle = "#48767b";
            bg.fillRect(x * 64 - 32, y * 64 - 32, 65, 65);
            bg.fillStyle = "#8fb6ae";
            bg.fillRect(x * 64 - 19, y * 64 - 8, 21, 3);
            bg.fillRect(x * 64 + 3, y * 64 + 9, 12, 2);
          }
        }
  }
  c.drawImage(
    terrain,
    (padding + (cx - terrainX) * z) * r,
    (padding + (cy - terrainY) * z) * r,
    canvas.width,
    canvas.height,
    0,
    0,
    w,
    h,
  );
  c.save();
  c.translate(w / 2 - cx * z, h / 2 - cy * z);
  c.scale(z / 64, z / 64);
  let machines = [],
    beltCount = 0;
  for (let x = Math.max(-62, x0); x <= Math.min(62, x1); x++)
    for (let y = Math.max(-62, y0); y <= Math.min(62, y1); y++) {
      let i = idx(x, y),
        k = sel === i && menu === "preview" ? 0 : a[i],
        d = a[i + 1];
      if (
        seed &&
        a[399] !== 1 &&
        legal(i) &&
        (mode === 2 || (menu === "inspect" && a[sel] >= 22))
      ) {
        let target = menu === "preview" ? kind : a[sel],
          r = target === 22 ? 3 : target === 23 ? 6 : 0;
        let covered =
          sel &&
          (!hard() || power[(sel - 1024) / 16]) &&
          r &&
          Math.abs(x - ((((sel - 1024) / 16) % 128) - 64)) <= r &&
          Math.abs(y - (Math.floor((sel - 1024) / 2048) - 64)) <= r;
        c.fillStyle = covered
          ? "#17a68377"
          : power[(i - 1024) / 16]
            ? "#40d59a35"
            : "#5a434324";
        c.fillRect(x * 64 - 31, y * 64 - 31, 62, 62);
      }
      if (!k && nodes.has(i)) {
        c.save();
        c.translate(x * 64, y * 64);
        if (nodes.get(i) === 2) {
          c.fillStyle = "#ffbe46";
          c.beginPath();
          c.arc(0, 0, 25, 0, 7);
          c.fill();
          sprite(c, -1, 0, 0, 108);
        } else wreck(c, nodes.get(i));
        c.restore();
      }
      if (k === 16) {
        c.save();
        c.translate(x * 64, y * 64);
        landmark(c, d, a[i + 8]);
        let req =
          data.projects[d][3][a[i + 8]] ||
          (cityActive() ? data.districts[d] : null);
        if (req) sprite(c, -req[0], 0, -38, 72);
        c.restore();
        continue;
      }
      if (k === 13) {
        c.save();
        c.translate(x * 64, y * 64);
        for (let [slot, progress, f] of [
          [11, 12, 13],
          [2, 4, 9],
        ]) {
          let angle = (a[i + slot] ? a[i + f] : slot === 11 ? 1 : 0) * A;
          belt(c, angle, angle, (t / 5) % 1);
          if (a[i + slot]) {
            let u = Math.min(1, (a[i + progress] + (t % 1)) / 5) * 58 - 29;
            sprite(
              c,
              -a[i + slot],
              u * Math.cos(angle),
              u * Math.sin(angle),
              82,
            );
          }
        }
        c.restore();
        continue;
      }
      if (k === 1) {
        const tile = (i - 1024) / 16;
        let from = inlets[tile];
        if (from < 0) {
          from = D.findIndex((delta, f) => {
            let j = i - delta;
            return (
              a[j] &&
              a[j] !== 4 &&
              a[j] !== 16 &&
              a[j] !== 20 &&
              (a[j + 1] === f ||
                ((M[a[j]][4] || split(a[j])) && (a[j + 1] + 1) % 4 === f))
            );
          });
          inlets[tile] = from = from < 0 ? d : from;
        }
        belt(c, d * A, from * A, a[i + 7] ? 0 : (t / 5) % 1, x * 64, y * 64);
        if (a[i + 2]) beltTiles[beltCount++] = i;
      } else if (k || (sel === i && menu === "preview"))
        machines.push([i, x, y, k || kind, k ? d : dir]);
      if (i === sel) {
        c.strokeStyle = "#137c65";
        c.lineWidth = 5;
        c.strokeRect(x * 64 - 32, y * 64 - 32, 64, 64);
      }
    }
  for (let [i, x, y, k, d] of machines) {
    c.save();
    c.translate(x * 64, y * 64);
    if (sel === i && menu === "preview") c.globalAlpha = 0.8;
    const moving = k === 22 || (k === 23 && a[i + 4]);
    const duration =
      a[132 + 10 * k] *
      (seed && nodes.get(i) === k && !a[seams.get(i)] ? 8 : 1);
    const cycle =
      a[i + 4] && !darkCell(i, k) && !split(k) && duration
        ? Math.floor((16 * (a[i + 4] + (t % 1) * (1 + a[i + 14]))) / duration) %
          16
        : 0;
    sprite(c, k, 0, 0, 64, moving ? Math.floor(t * 2) % 16 : cycle);
    if (hard() && (k === 4 || (needsKit(k) && a[i + 10]))) {
      c.fillStyle = "#183033";
      c.fillRect(-30, -15, 60, 30);
      c.fillStyle = "#ffbc49";
      c.font = "bold 19px system-ui";
      c.textAlign = "center";
      c.fillText(k === 4 ? (a[i + 15] ? "LAB" : "PORT") : "KIT", 0, 7);
    }
    if (z >= 28 && k !== 12) impact(i, t, k);
    if ((k !== 4 && k < 20) || k === 21) arrow(c, d * A, "#ffc348");
    if (M[k][4] || bonusItem(i) || split(k))
      arrow(c, ((d + 1) % 4) * A, "#58d9f7");
    if (k !== 4 && !split(k) && a[i + 4] && z > 29) {
      c.fillStyle = "#142829";
      c.fillRect(-18, 19, 36, 5);
      c.fillStyle = "#8effc9";
      c.fillRect(-17, 20, 34 * Math.min(1, a[i + 4] / duration), 3);
    }
    if (
      darkCell(i, k) ||
      (k === 23 && !a[i + 4]) ||
      (seed && [2, 14, 15].includes(k) && !a[seams.get(i)])
    ) {
      c.fillStyle = "#422934";
      c.fillRect(-16, -17, 32, 30);
      c.fillStyle = "#ffd055";
      c.font = "bold 23px sans-serif";
      c.fillText(
        k === 23 ? "P" : needsPower(k) ? "ϟ" : hard() ? "×" : "⅛",
        -9,
        6,
      );
    }
    if (a[i + 14]) {
      c.fillStyle = "#fff199";
      c.font = "bold 22px sans-serif";
      c.fillText("»", -26, -12);
    }
    if (k === 20 || k === 21) {
      c.fillStyle = "#fff5dc";
      c.font = "bold 17px sans-serif";
      c.fillText("ABCD"[a[i + 15]], -7, 16);
      let base = 800 + a[i + 15] * 24;
      for (let j = 0; j < a[base] - a[base + 3]; j++) {
        c.fillStyle = "#ffba40";
        c.fillRect(j * 5 - 20, -22, 4, 5);
      }
    }
    if (k === 12 && z >= 28) {
      const preview = i === sel && menu === "preview";
      const seq = data.patterns[preview ? machineSetting || 0 : a[i + 15]];
      if (seq) {
        c.fillStyle = "#12272b";
        c.fillRect(-5 * seq.length - 2, -24, 10 * seq.length + 4, 11);
        for (let j = 0; j < seq.length; j++) {
          c.fillStyle = seq[j] === "A" ? "#ffc348" : "#58d9f7";
          c.fillRect(
            j * 10 - 5 * seq.length + 1,
            -22,
            8,
            j === (preview ? 0 : a[i + 10]) ? 8 : 4,
          );
        }
      }
    }
    if (split(k) && a[i + 2] && (z < 28 || a[i + 4] >= 2))
      sprite(c, -a[i + 2], 0, 0, 64);
    if (a[i + 7]) {
      c.fillStyle = "#b53a26";
      c.beginPath();
      c.arc(22, -24, 13 + Math.sin(t) * 1.5, 0, 7);
      c.fill();
      c.fillStyle = "white";
      c.font = "bold 20px sans-serif";
      c.fillText("!", 19, -17);
    }
    c.restore();
  }
  for (let n = 0; n < beltCount; n++) {
    const i = beltTiles[n],
      tile = (i - 1024) / 16,
      x = (tile % 128) - 64,
      y = (tile >> 7) - 64,
      d = a[i + 1];
    const u = Math.min(1, (a[i + 4] + (t % 1)) / 5),
      from = a[i + 9],
      to = d;
    // Quadratic turns share the incoming and outgoing belt tangents.
    const source = a[i - D[a[i + 9]]];
    const reach = source > 1 && source !== 13 && z >= 28 ? 48 : 32;
    const incoming = -reach * (1 - u) * (1 - u),
      outgoing = (a[i + 7] ? 22 : 32) * u * u;
    sprite(
      c,
      -a[i + 2],
      x * 64 + incoming * dx[from] + outgoing * dx[to],
      y * 64 + incoming * dy[from] + outgoing * dy[to],
      82,
    );
    if (a[i + 7]) {
      c.fillStyle = "#d0492f";
      c.fillRect(x * 64 - 6, y * 64 - 5, 4, 11);
      c.fillRect(x * 64 + 2, y * 64 - 5, 4, 11);
    }
  }
  // Draw after both neighbors so placement order never hides a transfer.
  if (z >= 28)
    for (const [i, x, y, k] of machines) {
      if (!a[i]) continue;
      const base = (i - 1024) / 4;
      for (let d = 0; d < 4; d++) {
        const receipt = receipts[base + d];
        if (!receipt) continue;
        const age = t - (receipt >>> 4);
        const duration = split(k) ? 2 : 2.5;
        if (age < 0 || age >= duration) continue;
        const source = a[i - D[d]];
        if (!source) continue;
        const u = age / duration,
          dist = (source === 1 || source === 13 ? 32 : 52) * (1 - u) + u * 6;
        const px = x * 64 - dist * Math.cos(d * A),
          py = y * 64 - dist * Math.sin(d * A);
        c.save();
        c.globalAlpha = split(k) ? 1 : 1 - u * u;
        c.fillStyle = "#15252366";
        c.beginPath();
        c.ellipse(px, py + 7, 11, 6, 0, 0, 7);
        c.fill();
        sprite(
          c,
          -(receipt & 15),
          px,
          py - 7 * Math.sin(Math.PI * u),
          84 - 20 * u,
        );
        c.restore();
      }
    }
  if (
    !seed &&
    a[idx(0, 0)] === 3 &&
    a[idx(0, 0) + 1] === 1 &&
    !a[idx(-1, 0)] &&
    !path.length &&
    a[2] === 0
  ) {
    c.strokeStyle = "#187e88";
    c.lineWidth = 4;
    c.setLineDash([8, 7]);
    c.lineDashOffset = t * 3;
    c.beginPath();
    c.moveTo(-39, 0);
    c.lineTo(-155, 0);
    c.stroke();
    c.setLineDash([]);
    c.fillStyle = "#187e88";
    c.font = "bold 32px sans-serif";
    c.fillText("◀", -160, 11);
  }
  if (boxEnd || (sourceTile && menu === "copy")) {
    c.save();
    if (boxEnd) {
      const [l, t, r, b] = boundsOf(boxStart, boxEnd);
      c.fillStyle = "#49e5bc42";
      c.strokeStyle = "#157662";
      c.lineWidth = 4;
      c.fillRect(l * 64 - 32, t * 64 - 32, (r - l + 1) * 64, (b - t + 1) * 64);
      c.strokeRect(
        l * 64 - 32,
        t * 64 - 32,
        (r - l + 1) * 64,
        (b - t + 1) * 64,
      );
    } else
      for (const [x, y] of blueprint) {
        const left = (tileX(sourceTile) + x) * 64 - 30,
          top = (tileY(sourceTile) + y) * 64 - 30;
        c.fillStyle = x || y ? "#42f9bc55" : "#ffbc4977";
        c.strokeStyle = x || y ? "#12816a" : "#ffb119";
        c.lineWidth = x || y ? 4 : 8;
        c.fillRect(left, top, 60, 60);
        c.strokeRect(left, top, 60, 60);
      }
    c.restore();
  }
  if (blueprint && sel) {
    c.save();
    c.globalAlpha = 0.65;
    for (let [n, [x, y, k, d]] of blueprint.entries()) {
      c.save();
      c.translate(
        ((((sel - 1024) / 16) % 128) - 64 + x) * 64,
        (Math.floor((sel - 1024) / 2048) - 64 + y) * 64,
      );
      if (k === 1) c.rotate(d * A);
      sprite(c, k, 0, 0, 64);
      if (![1, 4, 13, 20, 22, 23].includes(k)) arrow(c, d * A, "#ffc348");
      if (M[k][4] || split(k)) arrow(c, ((d + 1) % 4) * A, "#58d9f7");
      if (conflicts.has(n)) {
        c.fillStyle = "#bd302c99";
        c.fillRect(-32, -32, 64, 64);
        c.fillStyle = "white";
        c.font = "bold 40px sans-serif";
        c.fillText("×", -12, 13);
      }
      c.restore();
    }
    c.restore();
  }
  path.forEach((i, j) => {
    let x = ((((i - 1024) / 16) % 128) - 64) * 64,
      y = (Math.floor((i - 1024) / 2048) - 64) * 64;
    c.fillStyle =
      mode === 4 ||
      !legal(i) ||
      (j > 0 && j < path.length - 1 && a[i] > 1 && a[i] !== 13)
        ? "#dd46248c"
        : "#34daac99";
    c.fillRect(x - 31, y - 31, 62, 62);
    if ((port || mode === 1) && direction(j) >= 0) {
      c.save();
      c.translate(x, y);
      arrow(c, direction(j) * A, "#fffadc");
      c.restore();
    }
  });
  c.restore();
}
let last = performance.now(),
  acc = 0,
  frame = 0,
  ui = 0;
function loop(now) {
  pendingFrame = 0;
  if (!document.hidden && !stale) {
    acc += Math.max(0, Math.min(250, now - last)) * rate;
    while (acc >= 100) {
      let tier = a[2],
        servos = a[42],
        money = a[1],
        rank = a[52],
        sites = a[8];
      step();
      if (tier !== a[2] || a[1] - money >= 250) sound("order");
      else if (a[1] > money) sound("ship");
      acc -= 100;
      if (a[0] % 10 === 0) {
        samples.push(sample());
        if (samples.length > 61) samples.shift();
      }
      if (
        !trial &&
        !a[59] &&
        a[42] >= data.tech[4][2] &&
        servos < data.tech[4][2]
      )
        say("Precision metering ready · Build → Lab");
      if (!trial && !a[9] && a[36] - a[3] === 8 && money + 6 === a[1])
        say("8 plates · Research overflow in Build → Lab");
      if (a[5] === 0 && tier === G.length) {
        if (trial) {
          say(a[6] + " pairs · best " + a[14]);
          save();
        } else if (!cityActive())
          say("New shift · ship both products in 60 seconds");
      }
      if (sites !== a[8]) {
        const unlocked = data.projects.flatMap(([, x, y], id) =>
          !a[91 + id] && a[idx(x, y) + 8] === 4 ? [data.rewards[id][0]] : [],
        );
        refreshGrid();
        say(unlocked.join(" + ") + " active · " + a[8] + " / 4");
        save();
      }
      if (rank !== a[52]) {
        save();
        sound("order");
        say("City rank " + a[52] + " · ◆ 5,000");
        if (a[52] === 1) cityPanel();
      }
      if (tier !== a[2]) {
        say(
          "Order complete · " +
            (a[2] === G.length ? "Yard master" : M[5 + a[2]][0]) +
            " unlocked",
        );
        save();
      }
    }
    if (dirty || (rate && now - frame >= (saver ? 65 : 32))) {
      render(a[0] + acc / 100);
      frame = now;
      dirty = false;
    }
    if (now - ui > 300 && (rate || until)) {
      hud();
      ui = now;
      if (until < now) until = 0;
    }
  }
  last = now;
  if (rate && !stale && !document.hidden) {
    // Sleep between draws in saver mode. Touch input bypasses the delay.
    if (saver && now === frame && !pendingFrame)
      sleepTimer = setTimeout(wake, 40);
    else wake();
  }
}
ready = true;
if (seed || branch) save();
let startup = until;
tool(0);
until = startup;
expireNotice();
wake();
let registration;
function offlineStatus() {
  const el = $("#offline");
  if (!el) return;
  el.textContent = !window.isSecureContext
    ? "Offline installation needs HTTPS or localhost."
    : !navigator.serviceWorker
      ? "Offline mode unavailable."
      : registration?.waiting
        ? "Update ready · close all Slagworks tabs and reopen."
        : registration?.active
          ? "Offline copy installed · updates apply after closing all tabs."
          : "Offline copy not yet ready.";
}
if ("serviceWorker" in navigator) {
  navigator.serviceWorker
    .register("./sw.js", { updateViaCache: "none" })
    .then((reg) => {
      registration = reg;
      function watch() {
        reg.installing?.addEventListener("statechange", offlineStatus);
        offlineStatus();
      }
      reg.addEventListener("updatefound", watch);
      watch();
      navigator.serviceWorker.addEventListener(
        "controllerchange",
        offlineStatus,
      );
    })
    .catch(() => offlineStatus());
}
