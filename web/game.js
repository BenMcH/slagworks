import { slotList, homeKey, importCopies } from "./storage/archive.js";
import { requirements, diagnose } from "./simulation/planner.js";
import {
  slots,
  difficulties,
  bindDifficulty,
  difficultyControl,
} from "./storage/slots.js";
import { skyline } from "./render/skyline.js";
import { industrialTerrain, obstacle } from "./simulation/world.js";
import { create } from "./simulation/engine.js";
import { encode, validate, decode } from "./storage/save.js";
import { atlas } from "./render/atlas.js";
import { sound, setSound, setAmbience } from "./render/sound.js";
import { sprite, belt, ground, arrow, wreck, landmark } from "./render/art.js";
const $ = (selector) => document.querySelector(selector),
  canvas = $("#yard"),
  context = canvas.getContext("2d", { alpha: false }),
  panel = $("section"),
  note = $("#note");
const gameContent = await (await fetch("content.json")).json(),
  {
    machines: machineTypes,
    items: itemNames,
    goals: productionGoals,
  } = gameContent;
const [worldHash, slotId] = location.hash.split("~");
const slotSuffix = /^[a-z0-9]+$/.test(slotId || "") ? slotId : "";
let slotName = "";
const worldSeed = Number(/^#seed-(\d{1,10})$/.exec(worldHash)?.[1]) >>> 0;
const originalData = { ...gameContent };

const reclaimedCells = new Set();
const usesIndustrialRules = () => yardState[399] >= 2;
const {
  a: yardState,
  step,
  research,
  power,
  refreshGrid,
  needsConstructionKit,
  commission,
  receipts,
  connect,
  detour,
  world: generatedWorld,
  machineCost,
  creditShortfall,
  placementStatus,
  placeMachine,
  removeMachine,
  blueprintCost,
  blueprintQuote,
  buildBlueprint,
  beginEdit,
  finishEdit,
  applyUndoBill,
  terrainBlocked,
  setTerrainBlocked,
  loadTerrain,
  loadDeposits,
} = await create(gameContent, await (await fetch("sim.wasm")).arrayBuffer(), {
  seed: worldSeed,
});
if (generatedWorld) Object.assign(gameContent, generatedWorld);
const scenario = Number(worldHash.slice(1)),
  challenge = gameContent.trials[scenario - 1];
const baseKey = worldSeed
    ? "slagSeed" + worldSeed
    : challenge
      ? "slagTrial" + scenario
      : "slag1",
  saveKey = baseKey + (slotSuffix ? "~" + slotSuffix : ""),
  backupKey =
    worldSeed || challenge || slotSuffix ? saveKey + "Backup" : "slagBackup";
const yardRadius = challenge ? challenge[1] : 62;
const isBuildableCell = (cellOffset) =>
  !terrainBlocked(cellOffset) &&
  Math.abs((((cellOffset - 1024) / 16) % 128) - 64) <= yardRadius &&
  Math.abs(Math.floor((cellOffset - 1024) / 2048) - 64) <= yardRadius;
const cellOffsetAt = (x, y) => 1024 + ((64 + y) * 128 + 64 + x) * 16,
  neighborOffsets = [16, 2048, -16, -2048],
  quarterTurn = Math.PI / 2;
let viewportWidth,
  viewportHeight,
  tileSize,
  cameraX = 0,
  cameraY = 0.5,
  activeTool = 0,
  buildType = 2,
  buildDirection = 0,
  selectedCell,
  routeCells = [],
  undoHistory = [],
  simulationSpeed = 1,
  panelMode = "",
  noticeText = "",
  noticeExpiresAt = 0,
  needsRedraw = true;
let pendingFrame = 0,
  sleepTimer = 0,
  noticeTimer = 0,
  batterySaver = false;
try {
  batterySaver = localStorage.slagSaver === "1";
} catch {}
function wake() {
  clearTimeout(sleepTimer);
  sleepTimer = 0;
  if (!pendingFrame && !document.hidden)
    pendingFrame = requestAnimationFrame(loop);
}
function invalidate() {
  needsRedraw = true;
  wake();
}
function expireNotice() {
  clearTimeout(noticeTimer);
  if (noticeExpiresAt)
    noticeTimer = setTimeout(
      () => {
        if (performance.now() < noticeExpiresAt) return expireNotice();
        noticeExpiresAt = 0;
        if (!document.hidden) hud();
      },
      Math.max(1, noticeExpiresAt - performance.now() + 5),
    );
}
function fit() {
  viewportWidth = innerWidth;
  viewportHeight = innerHeight;
  let pixelRatio = Math.min(devicePixelRatio, 2);
  canvas.width = viewportWidth * pixelRatio;
  canvas.height = viewportHeight * pixelRatio;
  canvas.style.width = viewportWidth + "px";
  canvas.style.height = viewportHeight + "px";
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
  invalidate();
}
function home() {
  cameraX = 0;
  cameraY = 0.5;
  tileSize = Math.min(79, viewportWidth / 8, (viewportHeight - 220) / 9);
  tileSize = Math.max(22, tileSize);
}
fit();
home();
onresize = fit;
function put(x, y, machineType, direction = 0) {
  yardState.set([machineType, direction], cellOffsetAt(x, y));
}
function start() {
  if (challenge) {
    yardState[1] = challenge[2];
    yardState[2] = productionGoals.length;
    yardState[13] = scenario;
    yardState.fill(1, 9, 13);
    return;
  }
  yardState[1] = 100;
  if (worldSeed) {
    yardState[399] =
      Number(sessionStorage.getItem("rules" + slotSuffix)) ||
      Math.max(
        0,
        difficulties.findIndex(
          (levelName) => levelName.toLowerCase() === slotSuffix,
        ),
      );
    sessionStorage.removeItem("rules" + slotSuffix);
    if (yardState[399]) {
      slotName = difficulties[yardState[399]] + " " + worldSeed;
      if (yardState[399] === 1) yardState[1] = 250;
      if (usesIndustrialRules()) {
        yardState[1] = 155;
        put(3, 3, 4);
        put(-3, -3, 4);
        put(2, -3, 4);
        yardState[cellOffsetAt(2, -3) + 15] = 1;
        for (let reserveSlot = 940; reserveSlot < 977; reserveSlot++)
          yardState[reserveSlot] = Math.floor(
            yardState[reserveSlot] * (yardState[399] === 3 ? 0.75 : 1.5),
          );
      }
    }
    let [x, y] = gameContent.wrecks[0];
    put(x, y, 2, gameContent.side);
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
  for (let warmupTick = 0; warmupTick < 37; warmupTick++) step();
}
function say(message) {
  noticeText = message;
  noticeExpiresAt = performance.now() + 2600;
  expireNotice();
  hud();
}
function snapshot() {
  return {
    ...encode(yardState, cameraX, cameraY, tileSize),
    cleared: [...reclaimedCells],
    seed: worldSeed,
    name: slotName,
    savedAt: Date.now(),
  };
}
function restore(savedYard) {
  validate(savedYard, gameContent, challenge ? scenario : 0);
  decode(yardState, savedYard);
  for (const cellOffset of savedYard.cleared || [])
    reclaimedCells.add(cellOffset);
  receipts.fill(0);
  if (ready) inletDirections.fill(-1);
  refreshGrid();
  slotName =
    typeof savedYard.name === "string" ? savedYard.name.slice(0, 36) : "";
  cameraX = savedYard.cx;
  cameraY = savedYard.cy;
  tileSize = savedYard.z;
}
let stale = false,
  ready = false;
// Only the final metadata field changes when a paused yard is saved twice.
const payload = (serializedSave) =>
  serializedSave.replace(/,"savedAt":\d+}$/, "}");
function save(name) {
  if (stale) return;
  try {
    if (typeof name === "string") slotName = name;
    let previous = localStorage.getItem(saveKey);
    let serializedSnapshot = JSON.stringify(snapshot());
    if (previous && payload(previous) === payload(serializedSnapshot))
      return true;
    localStorage.setItem(saveKey, serializedSnapshot);
    if (previous)
      try {
        validate(JSON.parse(previous), gameContent, challenge ? scenario : 0);
        localStorage[backupKey] = previous;
      } catch {}
    return true;
  } catch {
    if (ready) say("Storage full · export a backup from the ledger");
  }
}
try {
  let saved = localStorage.getItem(saveKey);
  if (saved !== null) restore(JSON.parse(saved));
  else if (localStorage.getItem(backupKey) !== null)
    throw Error("Missing primary");
  else {
    start();
    if (slotSuffix) {
      slotName =
        sessionStorage.getItem("fresh" + slotSuffix) ||
        slotName ||
        "New factory";
      sessionStorage.removeItem("fresh" + slotSuffix);
    }
  }
} catch {
  try {
    restore(JSON.parse(localStorage[backupKey]));
    noticeText = "Recovered previous save";
    noticeExpiresAt = performance.now() + 3000;
  } catch {
    start();
    // Keep unreadable bytes available rather than overwriting the only copy.
    try {
      const unreadableSave = localStorage.getItem(saveKey);
      if (unreadableSave !== null)
        localStorage.setItem(saveKey + ".unreadable", unreadableSave);
    } catch {}
    noticeText = "Could not read save";
    noticeExpiresAt = performance.now() + 3000;
  }
}
window.addEventListener("storage", (event) => {
  if ((event.key === saveKey || event.key === null) && !stale) {
    stale = true;
    simulationSpeed = 0;
    updateAmbience();
    let dialog = document.createElement("dialog");
    dialog.innerHTML =
      '<p>This yard is active in another tab. Close that tab and reload here to continue.</p><button class="primary">Reload yard</button>';
    document.body.append(dialog);
    dialog.oncancel = (event) => event.preventDefault();
    dialog.querySelector("button").onclick = () => location.reload();
    dialog.showModal();
  }
});
if (yardState[399] === 1) {
  gameContent.blocked.clear();
  gameContent.pits = [];
  yardState[90] = 0;
}
if (usesIndustrialRules()) {
  industrialTerrain(gameContent, yardState[399], reclaimedCells);
  machineTypes[5][4] = yardState[181] = 11;
  if (yardState[399] === 3) {
    machineTypes[8][4] = yardState[211] = 12;
    machineTypes[8][8] = "Recover spent solvent through the blue outlet.";
  }
  gameContent.tech[1][3] = "Rapid recovery";
  gameContent.tech[1][4] = "Double Reclaimer speed for waste and plastic.";
  machineTypes[19][7] = 0;
  machineTypes[19][8] =
    "Feed two slag, solvent or plastic into one scrap. Route the scrap back to a sorter or ship it.";
  machineTypes[5][8] =
    "Send plates forward and slag clockwise to a Reclaimer. Both outlets must drain.";
  machineTypes[22][8] =
    "Place inside the live grid to extend power three tiles.";
}
const depositTypes = new Map(
  (challenge ? [] : gameContent.wrecks).map(([x, y, machineType]) => [
    cellOffsetAt(x, y),
    machineType,
  ]),
);
loadTerrain(gameContent.blocked);
loadDeposits(depositTypes);

if (!challenge)
  gameContent.projects.forEach(([, x, y], id) => {
    if (!yardState[cellOffsetAt(x, y)]) put(x, y, 16, id);
  });
refreshGrid();
const reserveOffsets = new Map(
  gameContent.wrecks.map(([x, y], depositIndex) => [
    cellOffsetAt(x, y),
    940 + depositIndex,
  ]),
);
const depositBonus = (cellOffset) =>
  usesIndustrialRules() &&
  depositTypes.get(cellOffset) === 2 &&
  reserveOffsets.get(cellOffset) > 940
    ? reserveOffsets.get(cellOffset) % 4 === 1
      ? 2
      : 3
    : 0;
const bonusItem = (cellOffset, machineType = yardState[cellOffset]) =>
  machineType === 2 ? depositBonus(cellOffset) : 0;
const needsPower = (machineType) =>
  machineType === 3 ||
  (machineType >= 5 && machineType <= 11) ||
  machineType === 19;
const darkCell = (cellOffset, machineType) =>
  worldSeed &&
  yardState[399] !== 1 &&
  needsPower(machineType) &&
  !power[(cellOffset - 1024) / 16];
let audible = false;
try {
  audible = localStorage.slagSound === "1";
} catch {}
if (audible) {
  // Restore audio on a gesture so mobile browsers can start the context.
  const enableAudio = () => {
    window.removeEventListener("pointerdown", enableAudio);
    window.removeEventListener("keydown", enableAudio);
    setSound(audible);
    updateAmbience();
  };
  window.addEventListener("pointerdown", enableAudio);
  window.addEventListener("keydown", enableAudio);
}
function jump(x, y, inspectOnArrival = false) {
  tool(0);
  cameraX = clamp(Math.round(x), -62, 62);
  cameraY = clamp(Math.round(y), -62, 62);
  tileSize = clamp(viewportWidth / 9, 36, 66);
  let cellOffset = cellOffsetAt(cameraX, cameraY);
  if (inspectOnArrival && yardState[cellOffset]) inspect(cellOffset);
  else if (
    inspectOnArrival &&
    usesIndustrialRules() &&
    cellOffset === cellOffsetAt(...gameContent.bridge)
  )
    crossing(cellOffset);
}
function worlds() {
  tool(0);
  const existingWorlds = Object.keys(localStorage)
    .map((storageKey) =>
      /^slagSeed([0-9]+)(?:~(industrial|survival|relaxed))?$/.exec(storageKey),
    )
    .filter(Boolean)
    .map(([, seedDigits, level]) => [
      Number(seedDigits),
      Math.max(
        0,
        difficulties.findIndex(
          (levelName) => levelName.toLowerCase() === level,
        ),
      ),
    ])
    .reverse();
  show(
    worldSeed
      ? difficulties[yardState[399]] + " · Seed " + worldSeed
      : "Seeded runs",
    difficultyControl +
      '<input id="seed" inputmode="numeric" placeholder="Seed 1–4294967295"><div class="row"><button class="primary" id="random">Random run</button><button id="openSeed">Open seed</button></div><button class="list" data-id="0">Main yard</button>' +
      existingWorlds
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
            (id === worldSeed && yardState[399] === level ? " · current" : "") +
            "</button>",
        )
        .join(""),
  );
  const picker = bindDifficulty(yardState[399]);
  function openWorld(id, level = 0) {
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
    openWorld(
      crypto.getRandomValues(new Uint32Array(1))[0] || 1,
      +picker.value,
    );
  $("#openSeed").onclick = () =>
    openWorld(Number($("#seed").value) || NaN, +picker.value);
  panel
    .querySelectorAll("[data-id]")
    .forEach(
      (button) =>
        (button.onclick = () =>
          openWorld(
            Number(button.dataset.id),
            Number(button.dataset.level) || 0,
          )),
    );
}
function trials() {
  tool(0);
  show(
    "Challenge yards",
    '<p>Ship pairs in 60 seconds of factory time. Fixed construction budget, free retries. Every yard saves separately.</p><button class="list" id="mainyard">Main yard　›</button>' +
      gameContent.trials
        .map(
          (
            [name, yardRadius, startingCredits, firstItem, secondItem, stars],
            challengeIndex,
          ) => {
            let bestScore = 0;
            try {
              bestScore =
                challengeIndex + 1 === scenario
                  ? yardState[14]
                  : JSON.parse(
                      localStorage.getItem("slagTrial" + (challengeIndex + 1)),
                    )?.head[14] || 0;
            } catch {}
            let earnedStars = stars.filter(
              (starThreshold) => bestScore >= starThreshold,
            ).length;
            return (
              '<button class="list" data-yard="' +
              (challengeIndex + 1) +
              '"><span>' +
              name +
              "<small>" +
              itemNames[firstItem] +
              " + " +
              itemNames[secondItem] +
              " · " +
              (2 * yardRadius + 1) +
              "×" +
              (2 * yardRadius + 1) +
              " · ◆ " +
              startingCredits +
              "</small></span><b>" +
              "★".repeat(earnedStars) +
              "☆".repeat(3 - earnedStars) +
              " " +
              bestScore +
              "</b></button>"
            );
          },
        )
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
    .forEach((button) => (button.onclick = () => travel(button.dataset.yard)));
}
function trialInfo() {
  tool(0);
  show(
    challenge[0],
    "<p>" +
      challenge[6] +
      "</p><p>Ship one " +
      itemNames[challenge[3]] +
      " and one " +
      itemNames[challenge[4]] +
      " for each pair. You have ◆ " +
      challenge[2] +
      " for machines. Sales do not increase the budget.</p><b>★ " +
      challenge[5].join("　★ ") +
      "</b><p>Last minute " +
      yardState[6] +
      " · Best " +
      yardState[14] +
      '</p><div class="row"><button id="restart">Restart minute</button><button id="yards">Change yard</button></div>',
  );
  $("#restart").onclick = () => {
    yardState.fill(0, 16, 32);
    yardState[5] = 0;
    save();
    tool(0);
  };
  $("#yards").onclick = trials;
}
function survey(machineType = 2) {
  tool(0);
  show(
    "Scout deposits",
    '<div class="row" id="resources"></div><small>Nearest unused sites · distance by belt tiles before detours. Extraction runs off-grid.</small><div id="sites"></div>',
    "survey",
  );
  for (const type of [2, 14, 15]) {
    const button = document.createElement("button");
    button.textContent = itemNames[machineTypes[type][3]];
    button.classList.toggle("primary", type === machineType);
    button.onclick = () => survey(type);
    $("#resources").append(button);
  }
  const depositTier = machineTypes[machineType][7],
    depositPrice = machineCost(machineType);
  const choices = gameContent.wrecks
    .filter(
      ([x, y, depositType]) =>
        depositType === machineType &&
        !yardState[cellOffsetAt(x, y)] &&
        yardState[reserveOffsets.get(cellOffsetAt(x, y))],
    )
    .map(([x, y]) => ({
      x,
      y,
      dist:
        Math.abs(Math.round(cameraX) - x) + Math.abs(Math.round(cameraY) - y),
    }))
    .sort((leftSite, rightSite) => leftSite.dist - rightSite.dist);
  if (!choices.length)
    $("#sites").textContent = "All rich deposits occupied or spent";
  for (const { x, y, dist: distanceInTiles } of choices) {
    const cellOffset = cellOffsetAt(x, y),
      button = document.createElement("button");
    button.className = "list";
    const exits = neighborOffsets
      .map((direction, directionIndex) => directionIndex)
      .filter(
        (exitDirection) =>
          isBuildableCell(cellOffset + neighborOffsets[exitDirection]) &&
          !yardState[cellOffset + neighborOffsets[exitDirection]],
      );
    exits.sort(
      (leftDirection, rightDirection) =>
        power[(cellOffset + neighborOffsets[rightDirection] - 1024) / 16] -
          power[(cellOffset + neighborOffsets[leftDirection] - 1024) / 16] ||
        Math.abs(x + [1, 0, -1, 0][leftDirection] - cameraX) +
          Math.abs(y + [0, 1, 0, -1][leftDirection] - cameraY) -
          Math.abs(x + [1, 0, -1, 0][rightDirection] - cameraX) -
          Math.abs(y + [0, 1, 0, -1][rightDirection] - cameraY),
    );
    const info = !exits.length
      ? "Outlets occupied"
      : power[(cellOffset + neighborOffsets[exits[0]] - 1024) / 16]
        ? "Powered outlet"
        : "Off-grid outlet";
    button.innerHTML =
      "<span>" +
      yardState[reserveOffsets.get(cellOffset)] +
      " rich · " +
      distanceInTiles +
      " tiles<small>" +
      (depositBonus(cellOffset)
        ? "+ " + itemNames[depositBonus(cellOffset)] + " every 4 · "
        : "") +
      info +
      " · " +
      x +
      ", " +
      y +
      "</small></span><b>" +
      (yardState[2] < depositTier
        ? "Tier " + depositTier
        : "◆ " + depositPrice) +
      " ›</b>";
    button.onclick = () => {
      jump(x, y);
      if (yardState[2] < depositTier)
        return say(
          machineTypes[machineType][0] + " unlocks at tier " + depositTier,
        );
      buildType = machineType;
      buildDirection = exits[0] ?? 0;
      tool(2, true);
      inspect(cellOffset, true);
    };
    $("#sites").append(button);
  }
  panel.scrollTop = 0;
  hud();
}
$("#prospect").onclick = () => survey();
let updateRail;
$("#map").onclick = () => {
  if (challenge) return trials();
  tool(0);
  updateRail = atlas({
    a: yardState,
    data: gameContent,
    idx: cellOffsetAt,
    show,
    jump,
    darkCell,
  });
  if (worldSeed) {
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
  if (simulationSpeed && !document.hidden) save();
}, 10000);
onpagehide = save;
document.onvisibilitychange = () => {
  updateAmbience();
  if (document.hidden) {
    clearTimeout(sleepTimer);
    cancelAnimationFrame(pendingFrame);
    pendingFrame = 0;
    save();
  } else {
    hud();
    invalidate();
  }
  previousFrameTime = performance.now();
};
// Changes are synchronous between simulation ticks. Store only the edited cells
// and the construction bill, so an undo never rewinds research or other lines.
let pendingEdit;
function checkpoint(editedCells) {
  beginEdit();
  pendingEdit = {
    cells: editedCells
      .filter((cellOffset) => yardState[cellOffset] !== 16)
      .map((cellOffset) => [
        cellOffset,
        yardState.slice(cellOffset, cellOffset + 16),
      ]),
  };
}
function finished(soundEffect = "place") {
  inletDirections.fill(-1);
  if (worldSeed) refreshGrid();
  if (pendingEdit) {
    pendingEdit.bill = finishEdit();
    if (pendingEdit.cells.length) undoHistory.push(pendingEdit);
    if (undoHistory.length > 32) undoHistory.shift();
    pendingEdit = null;
  }
  sound(soundEffect);
  invalidate();
  save();
  tool(0);
}
$("#undo").onclick = () => {
  let lastEdit = undoHistory.at(-1);
  if (!lastEdit) return;
  if (!applyUndoBill(lastEdit.bill))
    return say("Insufficient resources to undo");
  undoHistory.pop();
  for (let [cellOffset, previousCell] of lastEdit.cells) {
    if (previousCell[0] === yardState[cellOffset]) {
      yardState[cellOffset + 1] = previousCell[1];
      yardState[cellOffset + 14] = previousCell[14];
      if (
        previousCell[0] === 12 &&
        previousCell[15] !== yardState[cellOffset + 15]
      )
        yardState[cellOffset + 10] = previousCell[10];
      yardState[cellOffset + 15] = previousCell[15];
    } else yardState.set(previousCell, cellOffset);
  }
  finished("rotate");
  say("Edit undone");
};
$("#home").onclick = () => {
  home();
  invalidate();
};
$("#speed").onclick = (event) => {
  previousFrameTime = performance.now();
  simulationSpeed = simulationSpeed === 1 ? 2 : simulationSpeed === 2 ? 0 : 1;
  updateAmbience();
  event.target.textContent = simulationSpeed ? simulationSpeed + "×" : "▶";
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
    (toolLabel, toolIndex) =>
      '<button><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="' +
      icons[toolIndex] +
      '"/></svg>' +
      toolLabel +
      "</button>",
  )
  .join("");
const buttons = [...document.querySelectorAll("nav button")];
buttons.forEach(
  (button, toolIndex) =>
    (button.onclick = () => tool(toolIndex === activeTool ? 0 : toolIndex)),
);
let repeatMachine = false,
  machineSetting = null;
function tool(toolIndex, resume = false) {
  if (!resume) {
    repeatMachine = false;
    machineSetting = null;
  }
  sourceTile = boxStart = boxEnd = 0;
  blueprint = null;
  repeatLine = false;
  refreshLine = null;
  activeTool = toolIndex;
  routeCells = [];
  selectedCell = null;
  panelMode = "";
  panel.hidden = true;
  noticeExpiresAt = 0;
  buttons.forEach((button, buttonIndex) =>
    button.classList.toggle("active", toolIndex === buttonIndex),
  );
  if (toolIndex === 2 && !resume) catalog();
  invalidate();
  hud();
}
function show(title, html, id = "") {
  $("#copyBar").hidden = true;
  note.textContent = "";
  $("#prospect").hidden = true;
  panelMode = id;
  panel.hidden = false;
  panel.scrollTop = 0;
  panel.innerHTML =
    '<div class="row"><h3>' +
    title +
    '</h3><button id="close">✕</button></div>' +
    html;
  $("#close").onclick = () => tool(0);
}
const split = (machineType) => [12, 17, 18].includes(machineType);
const goldOutlet = "#ffc348",
  blueOutlet = "#58d9f7";
function outletSpec(machineType, cellOffset = 0, config) {
  if (machineType === 12)
    return [
      { side: 0, color: goldOutlet, item: 0, label: "Any cargo" },
      { side: 1, color: blueOutlet, item: 0, label: "Any cargo" },
    ];
  if (machineType === 17)
    return [
      { side: 0, color: goldOutlet, item: 0, label: "Main cargo" },
      { side: 1, color: blueOutlet, item: 0, label: "Overflow" },
    ];
  if (machineType === 18) {
    let item = config;
    if (item === undefined) item = cellOffset ? yardState[cellOffset + 15] : 0;
    return [
      { side: 0, color: goldOutlet, item: 0, label: "Other cargo" },
      {
        side: 1,
        color: blueOutlet,
        item,
        label: item ? itemNames[item] : "Selected item",
      },
    ];
  }
  if (machineType === 13) return [];
  if (machineType === 21)
    return [{ side: 0, color: goldOutlet, item: 0, label: "Cargo" }];
  const machineDefinition = machineTypes[machineType];
  if (!machineDefinition) return [];
  const sideItem =
    machineDefinition[4] ||
    (cellOffset ? bonusItem(cellOffset, machineType) : 0);
  const outlets = [];
  if (machineDefinition[3])
    outlets.push({
      side: 0,
      color: goldOutlet,
      item: machineDefinition[3],
      label: itemNames[machineDefinition[3]],
    });
  if (sideItem)
    outlets.push({
      side: 1,
      color: blueOutlet,
      item: sideItem,
      label: itemNames[sideItem],
    });
  return outlets;
}
const outletLabel = (outlet) =>
  (outlet.item ? itemNames[outlet.item] : outlet.label) +
  (outlet.side ? " clockwise" : " forward");
const license = (machineType) =>
  usesIndustrialRules() && machineType === 19
    ? -1
    : gameContent.tech.findIndex(
        ([id]) => id === (machineType === 21 ? 20 : machineType),
      );
function lab() {
  tool(0);
  show(
    "Research lab",
    usesIndustrialRules()
      ? "<p>Route parts to LAB at (+2, −3). Research consumes its stock.</p>" +
          renderTech()
      : "<p>Spend shipped parts on new equipment. Order totals stay intact.</p>" +
          renderTech(),
  );
  function renderTech() {
    return gameContent.tech
      .map(([machineType, item, cost, title, description], technologyIndex) => {
        let available = usesIndustrialRules()
          ? yardState[406 + item]
          : yardState[32 + item] -
            (item === 4 ? yardState[3] : item === 7 ? yardState[7] : 0);
        return (
          '<button data-tech="' +
          technologyIndex +
          '" class="list" ' +
          (yardState[technologyIndex === 4 ? 59 : 9 + technologyIndex] ||
          cost > available
            ? "disabled"
            : "") +
          "><span>" +
          title +
          "<small>" +
          description +
          "</small><b>" +
          (yardState[technologyIndex === 4 ? 59 : 9 + technologyIndex]
            ? "Researched"
            : itemNames[item] + " · " + available + " / " + cost) +
          "</b></span></button>"
        );
      })
      .join("");
  }
  panel.querySelectorAll("[data-tech]").forEach(
    (button) =>
      (button.onclick = () => {
        let technologyIndex = +button.dataset.tech;
        if (research(technologyIndex)) {
          finished("order");
          say(gameContent.tech[technologyIndex][3] + " unlocked");
        }
      }),
  );
}
const recipe = (machineType, cellOffset = 0, config) => {
  if (machineType === 19 && usesIndustrialRules())
    return (
      (yardState[93] ? 1 : 2) + " waste or plastic → Scrap forward"
    );
  if (machineType === 19)
    return (yardState[93] ? 1 : 2) + " Plastic → Scrap forward";
  if (machineType === 22) return "Wind → power · radius 3";
  if (machineType === 23) return "Plastic → power · radius 6";
  if (machineType === 20) return "Cargo from any side → Freight";
  if (machineType === 21) return "Freight → Cargo forward";
  if (machineType === 17)
    return "Any cargo → Main forward + overflow clockwise";
  if (machineType === 18) {
    let item = config;
    if (item === undefined) item = cellOffset ? yardState[cellOffset + 15] : 0;
    return (
      "Other cargo → forward · " +
      (item ? itemNames[item] : "selected item") +
      " → clockwise"
    );
  }
  if (machineType === 13)
    return "Two independent straight lanes · any cargo";
  if (machineType === 12) return "Any cargo → forward + clockwise";
  if (machineType === 4) return "Any cargo from any side → credits";
  let [, firstInput, secondInput] = machineTypes[machineType];
  const inputs = [firstInput, secondInput]
      .filter(Boolean)
      .map((itemId) => itemNames[itemId])
      .join(" + "),
    outputs = outletSpec(machineType, cellOffset, config)
      .map(outletLabel)
      .join(" + ");
  return inputs
    ? inputs + " → " + (outputs || "no item output")
    : outputs || "no item output";
};
function catalog() {
  show(
    "Workshop",
    '<div class="row workshopTools"><button id="lab">Research lab</button>' +
      (!challenge && yardState[2]
        ? '<button id="area">Copy area</button><button id="library">Blueprints</button>'
        : "") +
      "</div>" +
      gameContent.workshop
        .map(([label, machineIds]) => {
          const rows = machineIds
            .slice()
            .sort(
              (x, y) =>
                Number(machineTypes[x][7] > yardState[2]) -
                Number(machineTypes[y][7] > yardState[2]),
            )
            .map((machineType) => {
              const machineDefinition = machineTypes[machineType],
                price = machineCost(machineType);
              return machineType < 2 ||
                (usesIndustrialRules() && machineType === 4) ||
                (yardState[399] === 1 && machineType >= 22) ||
                (!worldSeed && machineType >= 22) ||
                machineType === 13 ||
                machineType === 16 ||
                (challenge && [14, 15, 20, 21].includes(machineType)) ||
                (license(machineType) >= 0 &&
                  !yardState[9 + license(machineType)])
                ? ""
                : '<button class="list" data-k="' +
                    machineType +
                    '" ' +
                    (machineDefinition[7] > yardState[2] ||
                    creditShortfall(machineType) > 0
                      ? "disabled"
                      : "") +
                    '><canvas width="88" height="88" style="width:44px;height:44px"></canvas><span>' +
                    machineDefinition[0] +
                    "<small>" +
                    recipe(machineType) +
                    "</small></span><b>" +
                    (machineDefinition[7] > yardState[2]
                      ? "Tier " + machineDefinition[7]
                      : price
                        ? "◆ " + price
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
  panel.querySelectorAll("[data-k]").forEach((button) => {
    let machineType = +button.dataset.k;
    sprite(button.firstChild.getContext("2d"), machineType, 44, 44, 86);
    button.onclick = () => {
      buildType = machineType;
      panel.hidden = true;
      panelMode = "";
      buildDirection = 0;
      hud();
    };
  });
}

let blueprint = null,
  repeatLine = false,
  refreshLine = null;
let conflicts = new Set();
const libraryKey = "slagworks.lines.v1";
function validLine(line) {
  if (!Array.isArray(line) || !line.length || line.length > 15625) return false;
  const occupiedCoordinates = new Set();
  for (const tile of line) {
    if (
      !Array.isArray(tile) ||
      tile.length !== 5 ||
      !tile.every(Number.isSafeInteger)
    )
      return false;
    const [x, y, machineType, direction, configuration] = tile,
      coordinateKey = x + "," + y;
    if (
      occupiedCoordinates.has(coordinateKey) ||
      Math.abs(x) > 124 ||
      Math.abs(y) > 124 ||
      !machineTypes[machineType] ||
      machineType === 16 ||
      direction < 0 ||
      direction > 3 ||
      configuration < 0 ||
      configuration > 4294967295
    )
      return false;
    if (machineType === 12 && configuration >= gameContent.patterns.length)
      return false;
    if (
      (machineType === 18 &&
        (!configuration || configuration >= itemNames.length)) ||
      ([20, 21].includes(machineType) && configuration > 3)
    )
      return false;
    occupiedCoordinates.add(coordinateKey);
  }
  return occupiedCoordinates.has("0,0");
}
function lines() {
  return checkedLines(JSON.parse(localStorage.getItem(libraryKey) || "[]"));
}
function checkedLines(entries) {
  if (
    !Array.isArray(entries) ||
    !entries.every(
      (blueprintEntry) =>
        typeof blueprintEntry.name === "string" &&
        validLine(blueprintEntry.tiles),
    )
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
function nameLine(anchorCell) {
  show(
    "Save blueprint",
    '<p>Available in every yard on this device.</p><input id="lineName" maxlength="32" placeholder="Line name" aria-label="Line name"><div class="row"><button id="backLine">Back</button><button class="primary" id="storeLine">Save blueprint</button></div>',
    "naming",
  );
  const input = $("#lineName");
  input.value =
    machineTypes[blueprint[0][2]][0] + " · " + blueprint.length + " tiles";
  input.select();
  function back() {
    if (anchorCell) return stamp(anchorCell);
    panel.hidden = true;
    panelMode = "copy";
    hud();
  }
  $("#backLine").onclick = back;
  $("#storeLine").onclick = () => {
    const name = input.value.trim();
    if (!name) return input.focus();
    if (
      editLines((entries) => {
        if (entries.some((blueprintEntry) => blueprintEntry.name === name)) {
          say("Choose a unique name");
          input.select();
          return false;
        }
        entries.unshift({ name, tiles: blueprint });
        return true;
      })
    ) {
      back();
      if (!anchorCell) return say("Blueprint saved");
      $("#saveLine").textContent = "✓ Saved";
      $("#saveLine").disabled = true;
    }
  };
  input.onkeydown = (event) => {
    if (event.key === "Enter") $("#storeLine").click();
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
    let reason = "";
    const cost = blueprintCost(tiles);
    const preview = document.createElement("canvas");
    preview.width = preview.height = 144;
    preview.style.cssText =
      "width:64px;height:64px;background:#12292b;border-radius:8px";
    const previewContext = preview.getContext("2d"),
      tileColumns = tiles.map((tile) => tile[0]),
      tileRows = tiles.map((tile) => tile[1]),
      left = Math.min(...tileColumns),
      top = Math.min(...tileRows),
      layoutWidth = Math.max(...tileColumns) - left + 1,
      layoutHeight = Math.max(...tileRows) - top + 1,
      previewScale = 132 / Math.max(layoutWidth, layoutHeight);
    for (const [x, y, machineType, , config] of tiles) {
      if (machineType === 12 && config && !yardState[59])
        reason = "Research precision metering";
      else if (!worldSeed && machineType >= 22) reason = "Seeded yards only";
      else if (!reason && machineTypes[machineType][7] > yardState[2])
        reason = "Tier " + machineTypes[machineType][7] + " required";
      else if (
        !reason &&
        license(machineType) >= 0 &&
        !yardState[9 + license(machineType)]
      )
        reason = "Research " + machineTypes[machineType][0];
      previewContext.fillStyle =
        x === 0 && y === 0
          ? "#ffb457"
          : machineType === 1
            ? "#759495"
            : "#73dac5";
      previewContext.fillRect(
        72 + (x - left - layoutWidth / 2) * previewScale,
        72 + (y - top - layoutHeight / 2) * previewScale,
        previewScale * 0.9,
        previewScale * 0.9,
      );
    }
    const row = document.createElement("div");
    row.className = "row";
    row.innerHTML =
      '<button class="list loadLine"><span style="overflow-wrap:anywhere"></span></button><button aria-label="Delete blueprint">×</button>';
    const loadButton = row.firstChild,
      label = loadButton.firstChild,
      deleteButton = row.lastChild;
    loadButton.prepend(preview);
    label.textContent = name;
    const detail = document.createElement("small");
    detail.textContent =
      reason || layoutWidth + " × " + layoutHeight + " · ◆ " + cost;
    label.append(detail);
    loadButton.disabled = !!reason;
    loadButton.onclick = () => {
      tool(0);
      blueprint = tiles;
      panel.hidden = true;
      panelMode = "copy";
      hud();
    };
    deleteButton.onclick = () => {
      deleteButton.textContent = "Delete?";
      deleteButton.onclick = () => {
        if (
          editLines((entries) => {
            const libraryIndex = entries.findIndex(
              (entry) =>
                entry.name === name &&
                JSON.stringify(entry.tiles) === JSON.stringify(tiles),
            );
            if (libraryIndex < 0) return false;
            entries.splice(libraryIndex, 1);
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
  panelMode = "area";
  hud();
}
$("#redraw").onclick = beginArea;
$("#quickSave").onclick = () => nameLine(null);
const tileX = (cellOffset) => (((cellOffset - 1024) / 16) % 128) - 64;
const tileY = (cellOffset) => Math.floor((cellOffset - 1024) / 2048) - 64;
function boundsOf(startCell, endCell) {
  return [
    Math.min(tileX(startCell), tileX(endCell)),
    Math.min(tileY(startCell), tileY(endCell)),
    Math.max(tileX(startCell), tileX(endCell)),
    Math.max(tileY(startCell), tileY(endCell)),
  ];
}
function selectArea(start, end) {
  const [left, top, right, bottom] = boundsOf(start, end),
    group = [];
  for (let y = top; y <= bottom; y++)
    for (let x = left; x <= right; x++) {
      const candidateCell = cellOffsetAt(x, y);
      if (
        yardState[candidateCell] &&
        yardState[candidateCell] !== 16 &&
        !(usesIndustrialRules() && yardState[candidateCell] === 4)
      )
        group.push(candidateCell);
    }
  if (!group.length) {
    say("No equipment here · drag again");
    return;
  }
  const distance = (candidateCell) =>
    Math.abs(tileX(candidateCell) - tileX(start)) +
    Math.abs(tileY(candidateCell) - tileY(start));
  group.sort(
    (firstCell, secondCell) => distance(firstCell) - distance(secondCell),
  );
  selectTiles(group[0], group);
}
function copyLine(cellOffset) {
  let group = new Set([cellOffset]);
  const outputs = (sourceOffset, direction) =>
    yardState[sourceOffset] &&
    ![4, 20].includes(yardState[sourceOffset]) &&
    (yardState[sourceOffset + 1] === direction ||
      ((split(yardState[sourceOffset]) ||
        machineTypes[yardState[sourceOffset]][4]) &&
        (yardState[sourceOffset + 1] + 1) % 4 === direction));
  for (let connectedCell of group)
    neighborOffsets.forEach((delta, direction) => {
      if (
        yardState[connectedCell + delta] &&
        yardState[connectedCell + delta] !== 16 &&
        !(usesIndustrialRules() && yardState[connectedCell + delta] === 4) &&
        (outputs(connectedCell, direction) ||
          outputs(connectedCell + delta, (direction + 2) % 4))
      )
        group.add(connectedCell + delta);
    });
  selectTiles(cellOffset, group);
}
function selectTiles(cellOffset, group) {
  sourceTile = cellOffset;
  noticeExpiresAt = 0;
  blueprint = [...group].map((sourceCell) => [
    (((sourceCell - 1024) / 16) % 128) - (((cellOffset - 1024) / 16) % 128),
    Math.floor((sourceCell - cellOffset + ((cellOffset - 1024) % 2048)) / 2048),
    yardState[sourceCell],
    yardState[sourceCell + 1],
    yardState[sourceCell + 15],
  ]);
  panel.hidden = true;
  panelMode = "copy";
  selectedCell = null;
  invalidate();
  hud();
}
function stamp(cellOffset) {
  sourceTile = 0;
  selectedCell = cellOffset;
  invalidate();
  show(
    "Duplicate " + blueprint.length + " tiles",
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
    const quote = blueprintQuote(cellOffset, blueprint);
    conflicts = quote.conflicts;
    price.textContent =
      "◆ " +
      quote.cost +
      " · " +
      quote.plateCost +
      " plates · " +
      quote.robotsSpent +
      " robots";
    stock.textContent =
      "Available " +
      quote.platesAvailable +
      " plates · " +
      quote.robotsAvailable +
      " robots";
    build.disabled = !quote.canBuild;
    build.textContent = quote.blocked
      ? quote.conflictCount + " blocked"
      : quote.creditShortfall
        ? "Need ◆ " + quote.creditShortfall
        : quote.plateShortfall
          ? "Need " + quote.plateShortfall + " plates"
          : "Build line";
  };
  refreshLine();
  $("#saveLine").onclick = () => nameLine(cellOffset);
  $("#turnLine").onclick = () => {
    blueprint = blueprint.map(([x, y, machineType, direction, channel]) => [
      -y,
      x,
      machineType,
      (direction + 1) % 4,
      channel,
    ]);
    sound("rotate");
    stamp(cellOffset);
  };
  $("#stamp").onclick = () => {
    checkpoint(blueprint.map(([x, y]) => cellOffset + x * 16 + y * 2048));
    if (!buildBlueprint(cellOffset, blueprint)) {
      pendingEdit = null;
      return;
    }
    const repeatedBlueprint = repeatLine && blueprint;
    finished("copy");
    if (repeatedBlueprint) {
      blueprint = repeatedBlueprint;
      repeatLine = true;
      panelMode = "copy";
      hud();
    }
  };
}
function inspect(cellOffset, ghost = false) {
  let machineType = ghost ? buildType : yardState[cellOffset],
    machineDefinition = machineTypes[machineType],
    price = machineCost(machineType),
    setting = ghost
      ? (machineSetting ?? (machineType === 18 ? 3 : 0))
      : yardState[cellOffset + 15],
    outlets = outletSpec(machineType, cellOffset, setting),
    outletsMarkup = outlets.length
      ? '<div class="outlets">' +
        outlets
          .map(
            (outlet) =>
              '<span class="outlet"><b style="color:' +
              outlet.color +
              '">' +
              (outlet.side ? "↱" : "➜") +
              "</b>" +
              (outlet.item
                ? '<canvas width="60" height="60" data-item="' +
                  outlet.item +
                  '"></canvas>'
                : "") +
              "<span>" +
              (outlet.item ? itemNames[outlet.item] : outlet.label) +
              "<small>" +
              (outlet.side ? "clockwise" : "forward") +
              "</small></span></span>",
          )
          .join("") +
        "</div>"
      : "";
  selectedCell = cellOffset;
  invalidate();
  if (usesIndustrialRules() && machineType === 4) {
    show(
      yardState[cellOffset + 15] ? "Research lab" : "Shipping port",
      yardState[cellOffset + 15]
        ? '<p>Route research materials here from any side. These parts stay out of shipping totals.</p><button id="lab">Research stock ›</button>'
        : "<p>Fixed port · Ship goods from any side for credits and orders. Recycle waste first.</p>",
    );
    if ($("#lab")) $("#lab").onclick = lab;
    return;
  }
  if (machineType === 16) {
    const id = yardState[cellOffset + 1],
      [reward, benefit] = gameContent.rewards[id];
    let [name, , , stages, about] =
      gameContent.projects[yardState[cellOffset + 1]];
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
      const stage = yardState[cellOffset + 8],
        [item, quantity] =
          stage < 4 ? stages[stage] : gameContent.districts[id];
      planRate = stage === 4 ? quantity * (yardState[52] + 1) : 10;
      planner(item);
    };
    panel.scrollTop = 0;
    hud();
    return;
  }
  show(
    machineDefinition[0] + " " + (ghost ? "· ◆ " + price : ""),
    "<p>" +
      (machineType === 1
        ? "Conveyor"
        : recipe(machineType, cellOffset, setting)) +
      "</p>" +
      outletsMarkup +
      "<small>" +
      (machineType === 19 && yardState[93]
        ? "Full recovery · feed scrap back to a sorter."
        : machineType === 12 && yardState[59]
          ? '<span id="lanes"></span>'
          : machineDefinition[8]) +
      '</small><p id="state"></p><div class="row">' +
      (![4, 13, 20, 22, 23].includes(machineType)
        ? '<button id="turn">↻ Rotate</button>'
        : "") +
      (ghost
        ? '<button id="repeatMachine">Repeat</button><button class="primary" id="place">Build here</button>'
        : '<button id="sell">Remove +' + price + "</button>") +
      "</div>",
    ghost ? "preview" : "inspect",
  );
  panel.querySelectorAll(".outlet canvas").forEach((canvas) =>
    sprite(canvas.getContext("2d"), -Number(canvas.dataset.item), 30, 30, 46),
  );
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
  if (machineType === 12 && yardState[59] && !challenge) {
    const scheduleControls = document.createElement("div");
    scheduleControls.innerHTML =
      '<div class="ratios"></div><small id="schedule"></small>';
    panel.insertBefore(scheduleControls, $("#state"));
    gameContent.patterns.forEach((outletSequence, patternIndex) => {
      const button = document.createElement("button");
      button.dataset.ratio = patternIndex;
      const amber = outletSequence.split("A").length - 1;
      button.textContent = patternIndex
        ? amber + ":" + (outletSequence.length - amber)
        : "Flex";
      button.setAttribute("aria-pressed", String(setting === patternIndex));
      button.onclick = () => {
        if (patternIndex === setting) return;
        if (!ghost) {
          checkpoint([cellOffset]);
          yardState[cellOffset + 15] = patternIndex;
          yardState[cellOffset + 10] = 0;
          finished("rotate");
          inspect(cellOffset);
          return;
        }
        setting = machineSetting = patternIndex;
        for (const control of scheduleControls.querySelectorAll("button"))
          control.setAttribute(
            "aria-pressed",
            String(+control.dataset.ratio === patternIndex),
          );
        invalidate();
        hud();
      };
      scheduleControls.firstChild.append(button);
    });
  }
  if ([18, 20, 21].includes(machineType)) {
    let field = document.createElement("label");
    let options =
      machineType === 18 ? itemNames : ["Line A", "Line B", "Line C", "Line D"];
    field.innerHTML =
      (machineType === 18 ? "Blue outlet " : "Freight route ") +
      "<select>" +
      options
        .map((itemName, itemId) =>
          itemName
            ? '<option value="' + itemId + '">' + itemName + "</option>"
            : "",
        )
        .join("") +
      "</select>";
    let select = field.querySelector("select");
    select.value = setting;
    select.onchange = () => {
      setting = +select.value;
      if (ghost) machineSetting = setting;
      if (!ghost) {
        checkpoint([cellOffset]);
        yardState[cellOffset + 15] = setting;
        finished("rotate");
      } else inspect(cellOffset, true);
    };
    panel.insertBefore(field, $("#state"));
  }
  if (
    !ghost &&
    [1, 12, 13, 17, 18].includes(machineType) &&
    (yardState[cellOffset + 2] || yardState[cellOffset + 11])
  ) {
    let clear = document.createElement("button");
    clear.textContent = "Clear cargo";
    clear.onclick = () => {
      yardState[cellOffset + 2] =
        yardState[cellOffset + 4] =
        yardState[cellOffset + 7] =
        yardState[cellOffset + 11] =
        yardState[cellOffset + 12] =
          0;
      finished("remove");
    };
    panel.append(clear);
  }
  if (!challenge && !ghost && yardState[2] > 0) {
    let copyButton = document.createElement("button");
    copyButton.textContent = "Copy line";
    copyButton.onclick = () => copyLine(cellOffset);
    panel.querySelectorAll(".row")[1].append(copyButton);
  }
  if (
    !challenge &&
    !ghost &&
    yardState[39] &&
    ![1, 4, 12, 13, 17, 18, 20, 21, 22, 23].includes(machineType)
  ) {
    let boost = document.createElement("button");
    boost.id = "retrofit";
    boost.disabled =
      yardState[cellOffset + 14] || yardState[39] - yardState[7] < 3;
    boost.textContent = yardState[cellOffset + 14]
      ? "Twin drive installed"
      : "Double speed · 3 motors (" +
        (yardState[39] - yardState[7]) +
        " available)";
    boost.onclick = () => {
      checkpoint([cellOffset]);
      yardState[cellOffset + 14] = 1;
      yardState[7] += 3;
      finished("order");
    };
    panel.append(boost);
  }
  if (
    worldSeed &&
    !ghost &&
    reserveOffsets.has(cellOffset) &&
    depositTypes.get(cellOffset) === machineType
  ) {
    const scout = document.createElement("button");
    scout.className = "list";
    scout.textContent =
      "Find next " + itemNames[machineDefinition[3]] + " deposit ›";
    scout.onclick = () => survey(machineType);
    panel.append(scout);
  }
  if (worldSeed && yardState[399] !== 1 && !ghost && needsPower(machineType)) {
    const windButton = document.createElement("button");
    windButton.id = "wind";
    windButton.className = "list";
    windButton.textContent =
      "Extend grid · Wind tower ◆ " + machineCost(22) + " ›";
    windButton.onclick = () => {
      buildType = 22;
      buildDirection = 0;
      tool(2, true);
      const towerCell = [-2048, -16, 16, 2048, -2064, -2032, 2032, 2064]
        .map((neighborDelta) => cellOffset + neighborDelta)
        .find(
          (neighborOffset) =>
            isBuildableCell(neighborOffset) &&
            !yardState[neighborOffset] &&
            !depositTypes.has(neighborOffset),
        );
      if (towerCell) inspect(towerCell, true);
    };
    panel.append(windButton);
  }
  if ($("#turn"))
    $("#turn").onclick = () => {
      if (ghost) {
        buildDirection = (buildDirection + 1) % 4;
        invalidate();
        hud();
      } else rotate(cellOffset);
    };
  if (ghost)
    $("#place").onclick = () => {
      checkpoint([cellOffset]);
      if (!placeMachine(cellOffset, machineType, buildDirection, setting)) {
        pendingEdit = null;
        return;
      }
      const again = repeatMachine;
      finished();
      if (again) {
        repeatMachine = true;
        machineSetting = setting;
        tool(2, true);
      }
    };
  else $("#sell").onclick = () => remove([cellOffset]);
  hud();
}
function rotate(cellOffset) {
  if (
    yardState[cellOffset] &&
    ![4, 13, 16, 20].includes(yardState[cellOffset])
  ) {
    checkpoint([cellOffset]);
    yardState[cellOffset + 1] = (yardState[cellOffset + 1] + 1) % 4;
    finished("rotate");
  }
}
function remove(selectedCells) {
  checkpoint(selectedCells);
  for (let cellOffset of selectedCells) removeMachine(cellOffset);
  finished("remove");
}
function sample() {
  return [...yardState.slice(32, 48), ...yardState.slice(920, 936)];
}
let planRate = 10,
  refreshPlan;
function planner(
  target = challenge ? challenge[3] : productionGoals[yardState[2]]?.[0] || 8,
) {
  tool(0);
  show(
    "Chain planner",
    '<div class="row"><select id="planItem" aria-label="Product">' +
      itemNames
        .slice(0, usesIndustrialRules() ? (yardState[399] === 3 ? 13 : 12) : 11)
        .map((itemName, itemId) =>
          itemId
            ? '<option value="' + itemId + '">' + itemName + "</option>"
            : "",
        )
        .join("") +
      '</select><select id="planRate" aria-label="Target per minute">' +
      [...new Set([5, 10, 20, 30, 60, planRate])]
        .sort((firstRate, secondRate) => firstRate - secondRate)
        .map(
          (targetRate) =>
            '<option value="' +
            targetRate +
            '">' +
            targetRate +
            " / min</option>",
        )
        .join("") +
      '</select></div><small id="constraint"></small><small id="surplus"></small><div id="planRows"></div><small>Standard recipes · all yard output, including salvage. Rates use the last 60s or time since opening. Tap a row to inspect or build.</small>',
    "plan",
  );
  const product = $("#planItem"),
    ratePicker = $("#planRate");
  product.value = target;
  ratePicker.value = planRate;
  product.onchange = ratePicker.onchange = () => {
    planRate = +ratePicker.value;
    planner(+product.value);
  };
  const chain = requirements(machineTypes, target, planRate);
  const plannerRows = $("#planRows");
  const surplus = chain
    .filter((chainRow) => machineTypes[chainRow.k][4])
    .map(({ item, k: machineType, need: requiredRate }) => {
      const other =
        machineTypes[machineType][3] === item
          ? machineTypes[machineType][4]
          : machineTypes[machineType][3];
      const extra =
        requiredRate -
        (chain.find((chainRow) => chainRow.item === other)?.need || 0);
      return extra > 0
        ? "Route " + extra + " spare " + itemNames[other] + " / min"
        : "";
    })
    .filter(Boolean);
  $("#surplus").textContent = surplus.join(" · ");
  panel.scrollTop = 0;
  const buttons = chain.map(({ item, k: machineType }) => {
    const button = document.createElement("button");
    button.className = "list";
    button.dataset.item = item;
    button.innerHTML =
      '<canvas width="76" height="76" style="width:38px;height:38px"></canvas><span>' +
      itemNames[item] +
      "<small></small></span><b></b>";
    sprite(button.firstChild.getContext("2d"), machineType, 38, 38, 74);
    plannerRows.append(button);
    return button;
  });
  let lastPlannerInterval = -1;
  refreshPlan = () => {
    if (lastPlannerInterval === Math.floor(yardState[0] / 5)) return;
    lastPlannerInterval = Math.floor(yardState[0] / 5);
    const rows = diagnose(
      yardState,
      machineTypes,
      chain,
      darkCell,
      reserveOffsets,
      needsConstructionKit,
    );
    let limit = "",
      worst = 1;
    rows.forEach(
      (
        {
          item,
          k: machineType,
          index: problemCell,
          priority,
          missing,
          blocked,
          count,
          capacity,
          need: requiredRate,
          construction,
        },
        rowIndex,
      ) => {
        const button = buttons[rowIndex],
          machineDefinition = machineTypes[machineType],
          actual =
            samples.length > 1
              ? ((samples.at(-1)[16 + item] - samples[0][16 + item]) * 60) /
                (samples.length - 1)
              : null;
        const issue =
          priority === 4
            ? "No power"
            : blocked
              ? itemNames[blocked] + " blocked"
              : construction
                ? "Construction · deliver 1 plate or robot"
                : priority === 2
                  ? "Depleted"
                  : missing
                    ? "Needs " + itemNames[missing]
                    : count
                      ? "Running"
                      : machineDefinition[7] > yardState[2]
                        ? "Tier " + machineDefinition[7]
                        : "Build";
        const status = count
          ? machineTypes[yardState[problemCell]][0] + " · " + issue
          : issue +
            " " +
            machineDefinition[0] +
            " ×" +
            Math.ceil((requiredRate * yardState[132 + 10 * machineType]) / 600);
        const score =
          priority >= 3 && (actual ?? 0) < requiredRate
            ? -priority
            : Math.min(capacity, actual ?? Infinity) / requiredRate;
        if (score < worst || (score === worst && !count)) {
          limit = itemNames[item] + " · " + status;
          worst = score;
        }
        const extra = Math.ceil(
          ((requiredRate - capacity) * yardState[132 + 10 * machineType]) / 600,
        );
        button.querySelector("small").textContent =
          status +
          (count && extra > 0 && priority < 2 && !construction
            ? " · add " + extra + " " + machineDefinition[0]
            : "");
        button.lastChild.textContent =
          (actual === null ? "–" : Math.round(actual)) + " / " + requiredRate;
        button.lastChild.style.color = score < 1 ? "#ffbd79" : "var(--mint)";
        button.onclick = () => {
          if (count) {
            jump(
              (((problemCell - 1024) / 16) % 128) - 64,
              Math.floor((problemCell - 1024) / 2048) - 64,
              true,
            );
            const back = document.createElement("button");
            back.className = "list";
            back.textContent = "‹ " + itemNames[target] + " plan";
            back.onclick = () => planner(target);
            panel.append(back);
          } else {
            tool(2);
            const entry = panel.querySelector('[data-k="' + machineType + '"]');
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
  let rows = itemNames.map((name, itemId) => {
    if (
      !itemId ||
      (itemId >= 11 && !usesIndustrialRules()) ||
      (itemId === 12 && yardState[399] !== 3)
    )
      return "";
    let series = [];
    for (let end = samples.length - 1; end > 0; end -= 5) {
      let start = Math.max(0, end - 5);
      series.unshift(samples[end][16 + itemId] - samples[start][16 + itemId]);
    }
    let peakOutput = Math.max(1, ...series);
    let outputBars = series
      .map(
        (outputCount) =>
          '<i style="height:' +
          Math.max(2, (outputCount / peakOutput) * 17) +
          "px;opacity:" +
          (outputCount ? 1 : 0.15) +
          '"></i>',
      )
      .join("");
    return (
      '<div class="flow"><span>' +
      name +
      '</span><span class="bars">' +
      outputBars +
      "</span><em>" +
      (yardState[920 + itemId] - samples[0][16 + itemId]) +
      "</em><b>" +
      (yardState[32 + itemId] - samples[0][itemId]) +
      "</b><span>" +
      yardState[32 + itemId] +
      "</span></div>"
    );
  });
  $("#ledger").innerHTML =
    '<div class="flow"><small>Material</small><small>Output</small><small>Made</small><small>Sent</small><small>Total</small></div>' +
    rows.join("");
}
let samples = [sample()];
function updateAmbience() {
  if (!audible) return setAmbience(false, false);
  // Compare the last five simulation seconds to smooth gaps between batches.
  const latest = samples.at(-1),
    earlier = samples.at(-6) ?? samples[0],
    busy = itemNames.some(
      (_, item) => item > 0 && latest[16 + item] > earlier[16 + item],
    );
  setAmbience(Boolean(simulationSpeed && !document.hidden), busy);
}
function chooseSlot() {
  tool(0);
  slots({
    storage: localStorage,
    key: saveKey,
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
  const entries = file.yards.map((savedYard) => ({
    s: savedYard,
    base: homeKey(savedYard, originalData),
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
        seen = new Set(merged.map((entry) => JSON.stringify(entry.tiles))),
        names = new Set(merged.map((entry) => entry.name));
      for (const entry of library) {
        const signature = JSON.stringify(entry.tiles);
        if (seen.has(signature)) continue;
        let name = entry.name.slice(0, 32) || "Blueprint",
          copyNumber = 2;
        const originalName = name;
        while (names.has(name))
          name = originalName.slice(0, 24) + " " + copyNumber++;
        merged.push({ name, tiles: entry.tiles });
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
  $("#download").onclick = () => downloadFile(snapshot(), saveKey);
  $("#downloadAll").onclick = () => {
    try {
      const yards = slotList(localStorage, originalData)
        .filter((row) => row.key !== saveKey)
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
    const previousSave = validate(
      JSON.parse(localStorage.getItem(backupKey)),
      gameContent,
      challenge ? scenario : 0,
    );
    recover.onclick = () => reviewArchive({ yards: [previousSave] });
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
      let savedYard = validate(parsed, gameContent, challenge ? scenario : 0);
      show(
        "Restore this yard?",
        "<p>" +
          savedYard.cells.length +
          " tiles · ◆ " +
          savedYard.head[1] +
          " · " +
          savedYard.head[40] +
          ' robots shipped</p><p>Keep both layouts or replace this slot.</p><div class="row"><button class="primary" id="copyFile">Import copy</button><button id="restore">Replace current save</button></div>',
      );
      $("#copyFile").onclick = () => reviewArchive({ yards: [savedYard] });
      $("#restore").onclick = () => {
        if (stale) return;
        try {
          localStorage.setItem(backupKey, JSON.stringify(snapshot()));
          localStorage.setItem(saveKey, JSON.stringify(savedYard));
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
    powerMode.setAttribute("aria-pressed", String(batterySaver));
    powerMode.textContent = "Battery saver " + (batterySaver ? "on" : "off");
  }
  labelSaver();
  powerMode.onclick = () => {
    batterySaver = !batterySaver;
    try {
      localStorage.slagSaver = batterySaver ? "1" : "0";
    } catch {}
    labelSaver();
    invalidate();
  };
  let audio = $("#audio");
  const label = () => {
    audio.setAttribute("aria-pressed", String(audible));
    audio.textContent = "Sound " + (audible ? "on" : "off");
  };
  label();
  audio.onclick = () => {
    audible = !audible;
    try {
      localStorage.slagSound = audible ? "1" : "0";
    } catch {}
    setSound(audible);
    updateAmbience();
    sound("tap");
    label();
  };
  $("#diagnose").onclick = () => $("#map").click();
  hud();
};
$("#goal").onclick = () => (cityActive() ? cityPanel() : orders());
function shiftHint(currentGoal) {
  const plateQuota = yardState[399] === 3 ? 3 : 2;
  return (
    "Shift " +
    (1 + yardState[403]) +
    "/2 · " +
    Math.ceil((300 - yardState[400]) / 10) +
    "s · " +
    itemNames[currentGoal[0]] +
    " " +
    (yardState[404] ? yardState[32 + currentGoal[0]] - yardState[401] : 0) +
    "/" +
    2 * plateQuota +
    " · Plates " +
    (yardState[404] ? yardState[36] - yardState[402] : 0) +
    "/" +
    plateQuota
  );
}
function orders() {
  if (challenge) return trialInfo();
  tool(0);
  show(
    "Research orders",
    '<button class="primary" id="lab">Research lab ›</button> <button id="yards">Challenges ›</button><button class="list" id="runs">Seeded runs ›</button>' +
      (usesIndustrialRules()
        ? "<p>Ship at NW or SE. Feed research to the NE lab. Drain press slag into a Reclaimer. Extend towers from powered ground. After plates, meet both targets for two consecutive 30-second shifts and fill the order total. Tap obstacles to clear them. Restore the east rail bridge on the map for another port.</p>"
        : "<p>Ship to any depot to unlock the next machine. Earlier shipments count.</p>") +
      productionGoals
        .map(
          ([itemId, orderQuantity, goalName], goalIndex) =>
            '<div class="list"><span>' +
            goalName +
            "<small>" +
            itemNames[itemId] +
            " · " +
            Math.min(yardState[itemId + 32], orderQuantity) +
            " / " +
            orderQuantity +
            "</small></span><b>" +
            (goalIndex < yardState[2]
              ? "✓"
              : goalIndex === productionGoals.length - 1
                ? "Yard master"
                : machineTypes[6 + goalIndex][0]) +
            "</b></div>",
        )
        .join(""),
  );
  $("#lab").onclick = lab;
  $("#runs").onclick = worlds;
  $("#yards").onclick = trials;
}
const cityActive = () =>
  yardState[8] === 4 && yardState[2] === productionGoals.length;
function cityPanel() {
  tool(0);
  show(
    yardState[52]
      ? "City online · rank " + yardState[52]
      : "City commissioning",
    skyline(yardState, gameContent, cellOffsetAt) +
      '<p>Supply all four in one minute for ◆ 5,000.</p><small>Last minute · current / target · tap to travel</small><div id="cityRows"></div><div class="row"><button id="orders">Research</button><button id="newYard">Seeded runs</button></div>',
    "city",
  );
  $("#newYard").onclick = worlds;
  $("#orders").onclick = orders;
  hud();
}
function districtRows() {
  let cityRows = $("#cityRows");
  if (!cityRows.children.length)
    gameContent.projects.forEach(([name, x, y], districtIndex) => {
      let button = document.createElement("button");
      button.className = "list";
      button.innerHTML =
        "<span>" +
        name +
        "<small>" +
        itemNames[gameContent.districts[districtIndex][0]] +
        "</small></span><b></b>";
      button.onclick = () => jump(x, y, true);
      cityRows.append(button);
    });
  gameContent.districts.forEach(([, baseQuota], districtIndex) => {
    const delivered = yardState[48 + districtIndex],
      target = baseQuota * (yardState[52] + 1),
      button = cityRows.children[districtIndex];
    button.lastChild.textContent =
      yardState[55 + districtIndex] + " · " + delivered + " / " + target;
    button.style.setProperty(
      "--filled",
      Math.min(100, (delivered * 100) / target) + "%",
    );
    button.style.setProperty(
      "--pace",
      delivered >= target
        ? "#76edc1"
        : delivered * 600 < target * yardState[54]
          ? "#ffb973"
          : "#c0e6df",
    );
  });
}
function contract() {
  if (cityActive()) {
    let fulfilledDistricts = gameContent.districts.filter(
      ([, baseQuota], districtIndex) =>
        yardState[48 + districtIndex] >= baseQuota * (yardState[52] + 1),
    ).length;
    return (
      "City rank " +
      yardState[52] +
      " · " +
      fulfilledDistricts +
      "/4 supplied · " +
      Math.ceil((600 - yardState[54]) / 10) +
      "s<small>Tap for district quotas · best output ×" +
      yardState[53] +
      "</small>"
    );
  }

  if (challenge) {
    let [name, , , firstItem, secondItem, stars] = challenge;
    return (
      name +
      " · " +
      Math.ceil((600 - yardState[5]) / 10) +
      "s　<b>★ " +
      yardState[14] +
      "</b><small>" +
      itemNames[firstItem] +
      " " +
      yardState[16 + firstItem] +
      " + " +
      itemNames[secondItem] +
      " " +
      yardState[16 + secondItem] +
      "　·　Next " +
      (stars.find((starThreshold) => starThreshold > yardState[14]) || "✓") +
      "</small>"
    );
  }
  let [firstItem, firstQuota, secondItem, secondQuota] =
      gameContent.contracts[yardState[6] % 3],
    scale = 1 + Math.floor(yardState[6] / 3);
  return (
    "Shift " +
    (yardState[6] + 1) +
    " · " +
    Math.ceil((600 - yardState[5]) / 10) +
    "s left · ◆ 500<small>" +
    itemNames[firstItem] +
    " " +
    yardState[16 + firstItem] +
    "/" +
    firstQuota * scale +
    "　" +
    itemNames[secondItem] +
    " " +
    yardState[16 + secondItem] +
    "/" +
    secondQuota * scale +
    " · retries free</small>"
  );
}
function starterPlasticRouted() {
  let cellOffset = cellOffsetAt(-1, 0),
    visited = new Set();
  while (!visited.has(cellOffset)) {
    const machineType = yardState[cellOffset];
    if (machineType === 4) return true;
    if (machineType !== 1) return false;
    visited.add(cellOffset);
    cellOffset += neighborOffsets[yardState[cellOffset + 1]];
  }
  return false;
}
function hud() {
  if (panelMode === "copy" && !panel.hidden) refreshLine?.();
  const tier = yardState[2],
    currentGoal = productionGoals[tier],
    starterOffset = cellOffsetAt(0, 0),
    starterBlocked =
      !worldSeed &&
      yardState[starterOffset] === 3 &&
      yardState[starterOffset + 1] === 1 &&
      !yardState[32 + 3] &&
      !starterPlasticRouted();
  $("#cash").textContent =
    "◆ " +
    (yardState[1] > 99999
      ? (yardState[1] / 1000).toFixed(1) + "k"
      : yardState[1]);
  $("#undo").disabled = !undoHistory.length;
  $("#goal").innerHTML = currentGoal
    ? "<b>0" +
      (tier + 1) +
      "</b>　Ship " +
      currentGoal[1] +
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
      ][currentGoal[0]] +
      '<span style="float:right">' +
      yardState[32 + currentGoal[0]] +
      " / " +
      currentGoal[1] +
      '　›</span><meter min="0" max="' +
      currentGoal[1] +
      '" value="' +
      yardState[32 + currentGoal[0]] +
      '"></meter><small>' +
      (usesIndustrialRules()
        ? tier
          ? shiftHint(currentGoal)
          : "Press → port · Blue slag outlet → Reclaimer → port"
        : starterBlocked
          ? "Plastic blocked · connect the blue outlet to the left depot"
          : tier
            ? gameContent.hints[tier]
            : worldSeed
              ? "Build Sorter → Press → Depot. Drain plastic too."
              : "Unlocks Granulator, Divider & Copy line") +
      "</small>"
    : contract();
  $("#copyBar").hidden = !(sourceTile && panelMode === "copy" && panel.hidden);
  note.textContent =
    panelMode === "area" || (sourceTile && panelMode === "copy")
      ? performance.now() < noticeExpiresAt
        ? noticeText
        : sourceTile
          ? blueprint.length +
            (blueprint.length === 1 ? " tile" : " tiles") +
            " · Tap to place gold anchor · Drag to reselect"
          : "Drag around equipment · Two fingers to pan"
      : blueprint && panelMode !== "naming"
        ? "Tap a new anchor · Move cancels"
        : performance.now() < noticeExpiresAt
          ? noticeText
          : !panel.hidden
            ? ""
            : [
                worldSeed
                  ? difficulties[yardState[399]] +
                    " · Seed " +
                    worldSeed +
                    (usesIndustrialRules()
                      ? " · ⚡ " +
                        yardState[420] +
                        "/" +
                        yardState[421] +
                        (yardState[420] > yardState[421] ? " · Overload" : "")
                      : " · Tap the order to switch runs")
                  : "" +
                    (starterBlocked
                      ? "Drag the blue arrow ← to the depot"
                      : ""),
                yardState[2] >= 2
                  ? "Drag straight across a belt for an overpass · End on it to merge · Trace back to cancel"
                  : "End on a belt to merge · Trace back to cancel · Overpasses unlock after pellets",
                repeatMachine
                  ? "Repeat " + machineTypes[buildType][0] + " · Move to finish"
                  : "Place " +
                    machineTypes[buildType][0] +
                    " on a tile or belt",
                "Tap a machine or belt to turn it",
                "Drag to reclaim · full refund",
              ][activeTool];
  const prospect = $("#prospect");
  prospect.hidden = !(
    panelMode !== "area" &&
    worldSeed &&
    yardState[399] !== 1 &&
    activeTool === 0 &&
    !blueprint &&
    panel.hidden &&
    performance.now() >= noticeExpiresAt &&
    yardState[940] <= 90 &&
    yardState[cellOffsetAt(...gameContent.wrecks[0])] === 2 &&
    !gameContent.wrecks.some(
      ([x, y, machineType], depositIndex) =>
        depositIndex &&
        machineType === 2 &&
        yardState[cellOffsetAt(x, y)] === 2 &&
        yardState[940 + depositIndex],
    )
  );
  if (!prospect.hidden) {
    note.textContent = "";
    prospect.textContent =
      (yardState[940]
        ? yardState[940] + " rich scrap left"
        : usesIndustrialRules()
          ? "Starter heap depleted"
          : "Starter heap at ⅛ speed") + " · Scout deposits ›";
  }
  if (panelMode === "preview") {
    const shortfall = creditShortfall(buildType);
    $("#place").disabled = shortfall > 0;
    $("#place").textContent =
      shortfall > 0 ? "Need ◆ " + shortfall : "Build here";
    let outputs = outletSpec(
        buildType,
        selectedCell,
        buildType === 18 ? (machineSetting ?? 3) : undefined,
      ),
      targets = [4, 20, 22, 23].includes(buildType)
        ? []
        : outputs.map((outlet) => (buildDirection + outlet.side) % 4);
    let incoming = neighborOffsets.flatMap((neighborDelta, side) => {
      let neighborOffset = selectedCell + neighborDelta,
        machineType = yardState[neighborOffset],
        travel = (side + 2) % 4;
      if (!machineType || [4, 16, 20, 22, 23].includes(machineType)) return [];
      let primary = yardState[neighborOffset + 1] === travel,
        secondary =
          (split(machineType) ||
            machineTypes[machineType][4] ||
            bonusItem(neighborOffset, machineType)) &&
          (yardState[neighborOffset + 1] + 1) % 4 === travel;
      if (!primary && !secondary && machineType !== 13) return [];
      let item =
        machineType === 13
          ? yardState[neighborOffset + (travel % 2 ? 11 : 2)]
          : (secondary
              ? machineTypes[machineType][4] ||
                bonusItem(neighborOffset, machineType)
              : machineTypes[machineType][3]) ||
            yardState[neighborOffset + 2];
      return [
        "→↓←↑"[side] +
          " " +
          (itemNames[item] || "belt") +
          (item &&
          !(buildType === 19 && item >= 11) &&
          machineTypes[buildType][1] !== item &&
          machineTypes[buildType][2] !== item &&
          ![4, 12, 17, 18, 20].includes(buildType)
            ? " ×"
            : ""),
      ];
    });
    let details = outputs.map((outlet) => {
      let direction = (buildDirection + outlet.side) % 4,
        machineType = yardState[selectedCell + neighborOffsets[direction]],
        output = outlet.item;
      return (
        "→↓←↑"[direction] +
        " " +
        (output ? itemNames[output] : outlet.label) +
        " · " +
        (!machineType
          ? "open"
          : (machineType === 19 && output >= 11) ||
              machineType === 1 ||
              [4, 12, 13, 17, 18, 20].includes(machineType) ||
              !output ||
              machineTypes[machineType].slice(1, 3).includes(output)
            ? machineTypes[machineType][0]
            : "incompatible")
      );
    });
    $("#state").textContent =
      (yardState[selectedCell] ? "Replace belt · " : "") +
      (incoming.length ? "In " + incoming.join(" / ") + " · " : "") +
      (details.length
        ? "Out " + details.join(" / ")
        : "Accepts from every side");
  }
  if (panelMode === "inspect")
    $("#state").textContent = yardState[selectedCell + 7]
      ? "Blocked · " +
        itemNames[
          yardState[
            selectedCell +
              (yardState[selectedCell + 7] === 2
                ? yardState[selectedCell] === 13
                  ? 11
                  : 3
                : 2)
          ]
        ]
      : yardState[selectedCell] === 1 ||
          split(yardState[selectedCell]) ||
          yardState[selectedCell] === 13
        ? itemNames[yardState[selectedCell + 2]] || "Empty"
        : yardState[selectedCell] === 4
          ? yardState[selectedCell + 8] + " shipped"
          : yardState[selectedCell + 8] +
            " made · " +
            (
              600 /
              Math.ceil(
                yardState[132 + 10 * yardState[selectedCell]] /
                  (1 + yardState[selectedCell + 14]),
              )
            ).toFixed(1) +
            "/min capacity " +
            [1, 2]
              .filter(
                (inputSlot) => machineTypes[yardState[selectedCell]][inputSlot],
              )
              .map(
                (inputSlot) =>
                  itemNames[machineTypes[yardState[selectedCell]][inputSlot]] +
                  " ×" +
                  yardState[selectedCell + 4 + inputSlot],
              )
              .join(" ");
  if ((panelMode === "inspect" || panelMode === "preview") && $("#schedule")) {
    const preview = panelMode === "preview",
      outletSequence =
        gameContent.patterns[
          preview ? machineSetting || 0 : yardState[selectedCell + 15]
        ],
      phase = preview ? 0 : yardState[selectedCell + 10],
      direction = preview ? buildDirection : yardState[selectedCell + 1];
    const arrows = "→↓←↑";
    const destinations = [direction, (direction + 1) % 4].map(
      (side, outletIndex) => {
        let neighborOffset = selectedCell + neighborOffsets[side],
          heading = side;
        const seen = new Set();
        while (
          yardState[neighborOffset] === 1 ||
          yardState[neighborOffset] === 13
        ) {
          if (seen.has(neighborOffset)) return "Loop";
          seen.add(neighborOffset);
          if (yardState[neighborOffset] === 1)
            heading = yardState[neighborOffset + 1];
          neighborOffset += neighborOffsets[heading];
        }
        return neighborOffset === selectedCell
          ? "Loop"
          : machineTypes[yardState[neighborOffset]]?.[0] || "Open";
      },
    );
    $("#lanes").innerHTML = destinations
      .map(
        (name, patternIndex) =>
          '<b style="color:' +
          (patternIndex ? "#58d9f7" : "#ffc348") +
          '">' +
          arrows[(direction + patternIndex) % 4] +
          " " +
          name +
          "</b>",
      )
      .join("　/　");
    $("#schedule").innerHTML = outletSequence
      ? Array.from(
          outletSequence,
          (outlet, outletIndex) =>
            '<b style="color:' +
            (outlet === "A" ? "#ffc348" : "#58d9f7") +
            '">' +
            (outletIndex === phase ? "[" : " ") +
            arrows[(direction + Number(outlet === "B")) % 4] +
            (outletIndex === phase ? "]" : " ") +
            "</b>",
        ).join("") +
        (!preview && yardState[selectedCell + 7]
          ? " Waiting for "
          : " Next · ") +
        destinations[Number(outletSequence[phase] === "B")]
      : "Alternates · skips blocked outlets";
  }
  if (panelMode === "inspect" && [20, 21].includes(yardState[selectedCell])) {
    let carOffset = 800 + 24 * yardState[selectedCell + 15];
    $("#state").textContent =
      ["Loading", "In transit", "Unloading", "Returning"][
        yardState[carOffset + 1]
      ] +
      " · " +
      (yardState[carOffset] - yardState[carOffset + 3]) +
      " / 8 · " +
      Array.from(
        yardState.slice(
          carOffset + 4 + yardState[carOffset + 3],
          carOffset + 4 + yardState[carOffset],
        ),
      )
        .map((itemId) => itemNames[itemId])
        .join(", ");
  }
  if (worldSeed && (panelMode === "preview" || panelMode === "inspect")) {
    let machineType =
        panelMode === "preview" ? buildType : yardState[selectedCell],
      status = $("#state");
    if (
      needsConstructionKit(machineType) &&
      (panelMode === "preview" || yardState[selectedCell + 10])
    )
      status.textContent =
        panelMode === "preview" && yardState[40] > yardState[4]
          ? "Auto-build · spends 1 shipped robot"
          : "Construction · deliver 1 plate or robot here by belt";
    if (
      usesIndustrialRules() &&
      machineType >= 22 &&
      !power[(selectedCell - 1024) / 16]
    )
      status.textContent = "Outside grid · connect a tower first";
    else if (machineType === 22)
      status.textContent = usesIndustrialRules()
        ? yardState[399] === 3
          ? "Relay only · Feed gasifiers for capacity"
          : "Connected · +3 capacity"
        : "Wind · continuous power";
    if (
      machineType === 23 &&
      (!usesIndustrialRules() || power[(selectedCell - 1024) / 16])
    )
      status.textContent =
        panelMode === "preview"
          ? "Feed plastic from any side"
          : (yardState[selectedCell + 4]
              ? "Running · " + Math.ceil(yardState[selectedCell + 4] / 10) + "s"
              : "Needs plastic") +
            " · " +
            yardState[selectedCell + 5] +
            " in reserve";
    if ($("#wind")) $("#wind").hidden = !darkCell(selectedCell, machineType);
    if (needsPower(machineType))
      status.textContent =
        (darkCell(selectedCell, machineType)
          ? "⚡ No power · build a wind tower. "
          : usesIndustrialRules() && yardState[420] > yardState[421]
            ? "⚡ Overloaded · add capacity. "
            : "⚡ Powered · ") + status.textContent;
    if (usesIndustrialRules() && machineType >= 22)
      status.textContent += " · Grid " + yardState[420] + "/" + yardState[421];
    if (
      yardState[399] !== 1 &&
      [2, 14, 15].includes(machineType) &&
      reserveOffsets.has(selectedCell)
    ) {
      let remainingUnits = yardState[reserveOffsets.get(selectedCell)];
      if (bonusItem(selectedCell, machineType))
        status.textContent =
          "Every fourth scrap also outputs " +
          itemNames[bonusItem(selectedCell, machineType)] +
          " clockwise";
      status.textContent =
        (remainingUnits
          ? remainingUnits + " rich units left · "
          : usesIndustrialRules()
            ? "Depleted · "
            : "Tailings · ⅛ speed · ") +
        (remainingUnits ? status.textContent : "expand at another site");
    }
  }
  if (panelMode === "inspect") {
    const machineType = yardState[selectedCell];
    if (yardState[91] && [20, 21].includes(machineType))
      $("#state").textContent += " · Express freight";
    if (yardState[92] && [5, 7].includes(machineType))
      $("#state").textContent += " · Hot rolling";
    if (yardState[94] && needsPower(machineType))
      $("#state").textContent += " · 8 per input";
  }
  if (panelMode === "site") {
    let stages = gameContent.projects[yardState[selectedCell + 1]][3],
      stage = yardState[selectedCell + 8];
    const id = yardState[selectedCell + 1],
      current = stage < 4 ? stages[stage] : gameContent.districts[id];
    $("#reward").textContent =
      (stage === 4 ? "Active · " : "Unlock · ") + gameContent.rewards[id][0];
    $("#planSite").textContent =
      "Plan " +
      itemNames[current[0]] +
      (stage === 4
        ? " · " + current[1] * (yardState[52] + 1) + "/min"
        : " supply") +
      " ›";
    $("#requirements").innerHTML =
      "<small>Deliver directly by belt · ◆ 250 per stage</small>" +
      stages
        .map(
          ([id, requiredCount], stageIndex) =>
            '<div class="row">' +
            itemNames[id] +
            "<b>" +
            (stageIndex < stage
              ? "✓"
              : (stageIndex === stage ? yardState[selectedCell + 5] : 0) +
                " / " +
                requiredCount) +
            "</b></div>",
        )
        .join("");
  }
  if (panelMode === "city") districtRows();
  if (panelMode === "site" && yardState[selectedCell + 8] === 4) {
    let id = yardState[selectedCell + 1],
      [item, baseQuota] = gameContent.districts[id];
    $("#requirements").innerHTML =
      "<p>Restored" +
      (worldSeed ? " · supplies power within six tiles" : "") +
      "</p><b>" +
      itemNames[item] +
      " · " +
      yardState[48 + id] +
      " / " +
      baseQuota * (yardState[52] + 1) +
      " per minute</b><small>" +
      (cityActive()
        ? "Deliver directly here."
        : "Restore all four sites and finish robot research to start.") +
      "</small>";
  }
  if (panelMode === "plan") refreshPlan();
  if (panelMode === "stats") ledger();
  if (panelMode === "atlas") updateRail?.();
}
const activePointers = new Map(),
  clamp = (x, minimum, maximum) => Math.max(minimum, Math.min(maximum, x));
function cellAtPointer(x, y) {
  let tileXCoordinate = Math.round(
      cameraX + (x - viewportWidth / 2) / tileSize,
    ),
    tileYCoordinate = Math.round(cameraY + (y - viewportHeight / 2) / tileSize);
  return Math.abs(tileXCoordinate) <= yardRadius &&
    Math.abs(tileYCoordinate) <= yardRadius
    ? cellOffsetAt(tileXCoordinate, tileYCoordinate)
    : 0;
}
let drawnRoute = [];
function extend(cellOffset) {
  if (activeTool !== 1) return trace(cellOffset);
  if (drawnRoute.at(-1) === cellOffset) return;
  routeCells = drawnRoute;
  trace(cellOffset);
  routeCells = detour(drawnRoute, isBuildableCell);
}
function trace(cellOffset) {
  if (!cellOffset) return;
  if (!routeCells.length) {
    routeCells.push(cellOffset);
    return;
  }
  let lastCell = routeCells.at(-1);
  while (lastCell !== cellOffset) {
    let dx = ((cellOffset - 1024) % 2048) - ((lastCell - 1024) % 2048);
    lastCell += dx
      ? Math.sign(dx) * 16
      : Math.sign(cellOffset - lastCell) * 2048;
    let previousIndex = routeCells.indexOf(lastCell);
    if (previousIndex >= 0) routeCells.length = previousIndex + 1;
    else routeCells.push(lastCell);
  }
}
function routeDirection(pathIndex) {
  return neighborOffsets.indexOf(
    routeCells[pathIndex + 1] - routeCells[pathIndex],
  );
}
function route() {
  if (!routeCells.every(isBuildableCell))
    return say("Stay inside the marked yard");
  let changes = [];
  for (let pathIndex = 0; pathIndex < routeCells.length; pathIndex++) {
    let cellOffset = routeCells[pathIndex],
      direction = routeDirection(pathIndex);
    if (
      yardState[cellOffset] === 13 &&
      pathIndex &&
      routeDirection(pathIndex - 1) === direction
    )
      continue;
    if (
      yardState[cellOffset] === 1 &&
      pathIndex &&
      direction >= 0 &&
      routeDirection(pathIndex - 1) === direction &&
      direction % 2 !== yardState[cellOffset + 1] % 2
    ) {
      if (yardState[2] < 2) return say("Overpasses unlock after pellets");
      changes.push([cellOffset, direction, 13]);
      continue;
    }
    if (yardState[cellOffset] > 1) {
      if (pathIndex === routeCells.length - 1 && pathIndex > 0) {
        let source = routeCells[0],
          machineDefinition = machineTypes[yardState[source]],
          target = machineTypes[yardState[cellOffset]],
          output =
            machineDefinition &&
            (yardState[source + 1] === routeDirection(0)
              ? machineDefinition[3]
              : machineDefinition[4] || bonusItem(source));
        if (
          output &&
          ![4, 12, 13, 16, 17, 18, 20].includes(yardState[cellOffset]) &&
          !(yardState[cellOffset] === 19 && output >= 11) &&
          !(
            yardState[cellOffset] >= 5 &&
            yardState[cellOffset] <= 11 &&
            yardState[cellOffset + 10] &&
            [4, 8].includes(output)
          ) &&
          !target.slice(1, 3).includes(output)
        )
          return say(target[0] + " cannot take " + itemNames[output]);
      }
      if (pathIndex && pathIndex < routeCells.length - 1)
        return say("Route around the machine");
      if (
        (!pathIndex &&
          direction >= 0 &&
          !(
            direction === yardState[cellOffset + 1] ||
            ((machineTypes[yardState[cellOffset]][4] ||
              bonusItem(cellOffset) ||
              split(yardState[cellOffset])) &&
              direction === (yardState[cellOffset + 1] + 1) % 4)
          )) ||
        (!pathIndex && [4, 16, 20, 22, 23].includes(yardState[cellOffset]))
      )
        return say("Start at a colored outlet");
      continue;
    }
    if (direction === -1)
      direction = pathIndex ? routeDirection(pathIndex - 1) : buildDirection;
    if (
      pathIndex &&
      pathIndex === routeCells.length - 1 &&
      yardState[cellOffset] === 1
    )
      continue;
    changes.push([cellOffset, direction]);
  }
  if (changes.length) {
    checkpoint(changes.map(([cellOffset]) => cellOffset));
    for (let [cellOffset, direction, machineType = 1] of changes) {
      if (machineType === 13) {
        let previousDirection = yardState[cellOffset + 1];
        if (previousDirection % 2) {
          yardState[cellOffset + 11] = yardState[cellOffset + 2];
          yardState[cellOffset + 12] = yardState[cellOffset + 4];
          yardState[cellOffset + 13] = previousDirection;
          yardState[cellOffset + 2] = 0;
          yardState[cellOffset + 4] = 0;
        } else yardState[cellOffset + 9] = previousDirection;
      }
      yardState.set([machineType, direction], cellOffset);
    }
    finished("belt");
  }
}
function handle(x, y) {
  if (activeTool || panelMode === "area" || blueprint || !panel.hidden)
    return null;
  const cellOffset = cellAtPointer(x, y),
    machineType = yardState[cellOffset];
  if (!cellOffset || machineType < 2 || [4, 13, 16, 20].includes(machineType))
    return null;
  let pointerX = cameraX + (x - viewportWidth / 2) / tileSize,
    pointerY = cameraY + (y - viewportHeight / 2) / tileSize;
  const direction = yardState[cellOffset + 1];
  for (let side of machineTypes[machineType][4] ||
  bonusItem(cellOffset, machineType) ||
  split(machineType)
    ? [direction, (direction + 1) % 4]
    : [direction]) {
    if (
      Math.hypot(
        pointerX - Math.round(pointerX) - 0.42 * Math.cos(side * quarterTurn),
        pointerY - Math.round(pointerY) - 0.42 * Math.sin(side * quarterTurn),
      ) < 0.29
    )
      return [cellOffset, side];
  }
  return null;
}
let gestureStart, dragStarted, multiTouch, activeOutlet, lastRouteTarget;
function drawConnection(cellOffset) {
  if (cellOffset === lastRouteTarget) return;
  lastRouteTarget = cellOffset;
  routeCells = connect(
    activeOutlet[0],
    activeOutlet[1],
    cellOffset,
    isBuildableCell,
  );
}

canvas.onpointerdown = (event) => {
  canvas.setPointerCapture(event.pointerId);
  let touchPoint = [event.clientX, event.clientY];
  activePointers.set(event.pointerId, touchPoint);
  multiTouch = activePointers.size > 1;
  boxStart = boxEnd = 0;
  drawnRoute = [];
  routeCells = [];
  invalidate();
  if (!multiTouch) {
    gestureStart = touchPoint;
    dragStarted = false;
    activeOutlet = handle(...touchPoint);
    if (panelMode === "area" || (sourceTile && panelMode === "copy"))
      boxStart = cellAtPointer(...touchPoint);
    lastRouteTarget = 0;
    if (activeTool === 1 || activeTool === 4)
      extend(cellAtPointer(...touchPoint));
  }
};
canvas.onpointermove = (event) => {
  let previousPoint = activePointers.get(event.pointerId);
  if (!previousPoint) return;
  let currentPoint = [event.clientX, event.clientY],
    other = [...activePointers.values()].find(
      (touchPoint) => touchPoint !== previousPoint,
    );
  activePointers.set(event.pointerId, currentPoint);
  invalidate();
  if (other) {
    let touchDistance = (point) =>
      Math.hypot(point[0] - other[0], point[1] - other[1]);
    let newTileSize = clamp(
      (tileSize * touchDistance(currentPoint)) /
        Math.max(1, touchDistance(previousPoint)),
      19,
      110,
    );
    cameraX +=
      (previousPoint[0] + other[0] - viewportWidth) / (2 * tileSize) -
      (currentPoint[0] + other[0] - viewportWidth) / (2 * newTileSize);
    cameraY +=
      (previousPoint[1] + other[1] - viewportHeight) / (2 * tileSize) -
      (currentPoint[1] + other[1] - viewportHeight) / (2 * newTileSize);
    tileSize = newTileSize;
  } else if (!multiTouch) {
    dragStarted ||=
      Math.hypot(
        currentPoint[0] - gestureStart[0],
        currentPoint[1] - gestureStart[1],
      ) > 6;
    if (boxStart) {
      if (dragStarted) boxEnd = cellAtPointer(...currentPoint);
    } else if (activeOutlet) drawConnection(cellAtPointer(...currentPoint));
    else if (activeTool === 1 || activeTool === 4)
      extend(cellAtPointer(...currentPoint));
    else {
      cameraX -= (currentPoint[0] - previousPoint[0]) / tileSize;
      cameraY -= (currentPoint[1] - previousPoint[1]) / tileSize;
    }
  }
  cameraX = clamp(cameraX, -yardRadius, yardRadius);
  cameraY = clamp(cameraY, -yardRadius, yardRadius);
};
canvas.onpointercancel = (event) => {
  activePointers.delete(event.pointerId);
  multiTouch = true;
  boxStart = boxEnd = 0;
  routeCells = [];
  invalidate();
};
canvas.onpointerup = (event) => {
  activePointers.delete(event.pointerId);
  if (multiTouch) return;
  let cellOffset = cellAtPointer(event.clientX, event.clientY);
  invalidate();
  if (boxStart) {
    const start = boxStart;
    boxStart = boxEnd = 0;
    if (dragStarted || panelMode === "area") {
      if (cellOffset) selectArea(start, cellOffset);
      return;
    }
  }
  if (activeOutlet && dragStarted) {
    drawConnection(cellOffset);
    if (routeCells.length) route();
    else say("No clear route from this outlet");
    activeOutlet = null;
    routeCells = [];
    return;
  }
  if (activeTool === 1 || activeTool === 4) {
    extend(cellOffset);
    if (activeTool === 1) {
      if (cellOffset && (!dragStarted || routeCells.length > 1)) route();
    } else if (routeCells.length) remove(routeCells);
    routeCells = [];
    return;
  }
  if (dragStarted || !cellOffset) return;
  if (
    usesIndustrialRules() &&
    activeTool === 0 &&
    !blueprint &&
    terrainBlocked(cellOffset)
  )
    return crossing(cellOffset);
  if (blueprint) stamp(cellOffset);
  else if (activeTool === 3) rotate(cellOffset);
  else if (activeTool === 2) {
    if (panelMode === "shop") return;
    const flags = placementStatus(cellOffset, buildType);
    if (flags) {
      if (flags & 1)
        return say(
          usesIndustrialRules()
            ? "Move → tap terrain to clear it"
            : "Flooded ground",
        );
      if (flags & (2 | 4)) return say("Place salvagers on gold scrap heaps");
      if (flags & 8) return say("Find a matching wreck on the yard map");
      if (flags & (16 | 32 | 64)) return say("Choose an empty tile");
    }
    if (yardState[cellOffset]) buildDirection = yardState[cellOffset + 1];
    inspect(cellOffset, true);
  } else if (yardState[cellOffset]) inspect(cellOffset);
  else if (depositTypes.has(cellOffset)) {
    let machineType = depositTypes.get(cellOffset),
      tier = machineTypes[machineType][7],
      price = machineCost(machineType);
    if (yardState[2] < tier || creditShortfall(machineType) > 0)
      say(machineTypes[machineType][0] + " · Tier " + tier + " · ◆ " + price);
    else {
      buildType = machineType;
      buildDirection = 0;
      inspect(cellOffset, true);
    }
  } else tool(0);
};
function crossing(cellOffset) {
  const isRailBridge = cellOffset === cellOffsetAt(...gameContent.bridge);
  const type = obstacle(worldSeed, cellOffset);
  const [plates, motors, bots] = isRailBridge
    ? [20, 8, 2]
    : type === 1
      ? [4, 0, 0]
      : type === 2
        ? [0, 0, 1]
        : [2, 1, 0];
  show(
    isRailBridge
      ? "Restore east rail bridge"
      : type === 1
        ? "Clear ruins"
        : type === 2
          ? "Decontaminate"
          : "Build crossing",
    "<p>" +
      (isRailBridge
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
    yardState[36] - yardState[3] < plates ||
    yardState[39] - yardState[7] < motors ||
    yardState[40] - yardState[4] < bots;
  $("#bridge").onclick = () => {
    yardState[3] += plates;
    yardState[7] += motors;
    yardState[4] += bots;
    if (isRailBridge) {
      yardState[422] = 1;
      put(...gameContent.bridge, 4);
    }
    reclaimedCells.add(cellOffset);
    gameContent.blocked.delete(cellOffset);
    setTerrainBlocked(cellOffset, false);
    gameContent.pits = gameContent.pits.filter(
      ([x, y]) => cellOffsetAt(x, y) !== cellOffset,
    );
    previousTerrainKey = null;
    tool(0);
    save();
  };
}
canvas.onwheel = (event) => {
  event.preventDefault();
  tileSize = clamp(tileSize * Math.exp(-event.deltaY * 0.002), 19, 110);
  invalidate();
};
// Cosmetic transients never write into the simulation.
let impactTimes = new Map(),
  lastCounts = new Map();
function outputBadge(itemId, direction, color) {
  const angle = direction * quarterTurn,
    scale = Math.max(1, 60 / tileSize),
    center = Math.max(17, 960 / tileSize);
  context.save();
  context.translate(Math.cos(angle) * center, Math.sin(angle) * center);
  context.scale(scale, scale);
  context.fillStyle = "#102326ee";
  context.beginPath();
  context.arc(0, 0, 9.5, 0, Math.PI * 2);
  context.fill();
  context.strokeStyle = color;
  context.lineWidth = 2.4;
  context.stroke();
  sprite(context, -itemId, 0, 0, 30);
  context.restore();
}
function impact(cellOffset, animationTime, machineType) {
  let count = yardState[cellOffset + 8],
    previous = lastCounts.get(cellOffset);
  if (previous !== undefined && count > previous)
    impactTimes.set(cellOffset, animationTime);
  lastCounts.set(cellOffset, count);
  const pulseAge = animationTime - (impactTimes.get(cellOffset) ?? -100);
  if (pulseAge < 0 || pulseAge > 6) return;
  let animationProgress = pulseAge / 6;
  context.save();
  context.globalAlpha = 1 - animationProgress;
  if (machineType === 4) {
    context.fillStyle = "#19443e";
    context.beginPath();
    context.roundRect(-17, -45 - animationProgress * 23, 34, 20, 6);
    context.fill();
    context.fillStyle = "#97ffd7";
    context.font = "bold 16px sans-serif";
    context.fillText("+1", -10, -30 - animationProgress * 23);
  } else {
    for (let particleIndex = 0; particleIndex < 5; particleIndex++) {
      let particleAngle = particleIndex * 1.257,
        particleRadius = 23 + animationProgress * 18;
      context.fillStyle = particleIndex % 2 ? "#ffce4e" : "#fff6c4";
      context.fillRect(
        Math.cos(particleAngle) * particleRadius,
        Math.sin(particleAngle) * particleRadius - animationProgress * 9,
        4,
        4,
      );
    }
  }
  context.restore();
}
const inletDirections = new Int8Array(16384).fill(-1);
const beltTiles = new Int32Array(16384),
  dx = [1, 0, -1, 0],
  dy = [0, 1, 0, -1];
let terrainX = 0,
  terrainY = 0;
let terrain = document.createElement("canvas"),
  previousTerrainKey = "";
function render(animationTime) {
  let firstColumn = Math.floor(cameraX - viewportWidth / 2 / tileSize),
    lastColumn = Math.ceil(cameraX + viewportWidth / 2 / tileSize),
    firstRow = Math.floor(cameraY - viewportHeight / 2 / tileSize),
    lastRow = Math.ceil(cameraY + viewportHeight / 2 / tileSize);
  // A small apron absorbs ordinary finger motion without repainting the ground.
  const padding = 96,
    pixelRatio = context.getTransform().a;
  let terrainCacheKey = [
    tileSize,
    viewportWidth,
    viewportHeight,
    pixelRatio,
  ].join();
  if (
    terrainCacheKey !== previousTerrainKey ||
    Math.abs(cameraX - terrainX) * tileSize > padding ||
    Math.abs(cameraY - terrainY) * tileSize > padding
  ) {
    terrainX = cameraX;
    terrainY = cameraY;
    const paddingTiles = Math.ceil(padding / tileSize);
    previousTerrainKey = terrainCacheKey;
    const terrainWidth = canvas.width + Math.ceil(2 * padding * pixelRatio),
      terrainHeight = canvas.height + Math.ceil(2 * padding * pixelRatio);
    if (terrain.width !== terrainWidth) terrain.width = terrainWidth;
    if (terrain.height !== terrainHeight) terrain.height = terrainHeight;
    let terrainContext = terrain.getContext("2d");
    terrainContext.setTransform(context.getTransform());
    terrainContext.fillStyle = "#9a987f";
    terrainContext.fillRect(
      0,
      0,
      viewportWidth + 2 * padding,
      viewportHeight + 2 * padding,
    );
    terrainContext.translate(padding, padding);
    terrainContext.translate(
      viewportWidth / 2 - cameraX * tileSize,
      viewportHeight / 2 - cameraY * tileSize,
    );
    terrainContext.scale(tileSize / 64, tileSize / 64);
    for (
      let x = firstColumn - paddingTiles;
      x <= lastColumn + paddingTiles;
      x++
    )
      for (let y = firstRow - paddingTiles; y <= lastRow + paddingTiles; y++)
        if (Math.abs(x) <= yardRadius && Math.abs(y) <= yardRadius) {
          ground(
            terrainContext,
            x * 64,
            y * 64,
            cellOffsetAt(x, y) + worldSeed,
          );
          if (gameContent.blocked?.has(cellOffsetAt(x, y))) {
            if (
              usesIndustrialRules() &&
              cellOffsetAt(x, y) === cellOffsetAt(...gameContent.bridge)
            ) {
              terrainContext.fillStyle = "#463937";
              terrainContext.fillRect(x * 64 - 32, y * 64 - 32, 64, 64);
              terrainContext.fillStyle = "#ffbc49";
              terrainContext.font = "bold 20px system-ui";
              terrainContext.fillText("RAIL", x * 64 - 24, y * 64 + 6);
              continue;
            }
            const type = usesIndustrialRules()
              ? obstacle(worldSeed, cellOffsetAt(x, y))
              : 0;
            if (type === 1 || type === 2) {
              terrainContext.fillStyle = type === 1 ? "#877669" : "#687b46";
              terrainContext.fillRect(x * 64 - 32, y * 64 - 32, 65, 65);
              terrainContext.fillStyle = type === 1 ? "#b8a18b" : "#d3ed65";
              if (type === 1) {
                for (const [dx, dy] of [
                  [-21, 7],
                  [3, 7],
                  [-10, -9],
                ])
                  terrainContext.fillRect(x * 64 + dx, y * 64 + dy, 21, 13);
              } else {
                terrainContext.font = "bold 32px system-ui";
                terrainContext.fillText("⚠", x * 64 - 16, y * 64 + 11);
              }
              continue;
            }
            terrainContext.fillStyle = "#48767b";
            terrainContext.fillRect(x * 64 - 32, y * 64 - 32, 65, 65);
            terrainContext.fillStyle = "#8fb6ae";
            terrainContext.fillRect(x * 64 - 19, y * 64 - 8, 21, 3);
            terrainContext.fillRect(x * 64 + 3, y * 64 + 9, 12, 2);
          }
        }
  }
  context.drawImage(
    terrain,
    (padding + (cameraX - terrainX) * tileSize) * pixelRatio,
    (padding + (cameraY - terrainY) * tileSize) * pixelRatio,
    canvas.width,
    canvas.height,
    0,
    0,
    viewportWidth,
    viewportHeight,
  );
  context.save();
  context.translate(
    viewportWidth / 2 - cameraX * tileSize,
    viewportHeight / 2 - cameraY * tileSize,
  );
  context.scale(tileSize / 64, tileSize / 64);
  let machines = [],
    beltCount = 0;
  for (let x = Math.max(-62, firstColumn); x <= Math.min(62, lastColumn); x++)
    for (let y = Math.max(-62, firstRow); y <= Math.min(62, lastRow); y++) {
      let cellOffset = cellOffsetAt(x, y),
        machineType =
          selectedCell === cellOffset && panelMode === "preview"
            ? 0
            : yardState[cellOffset],
        direction = yardState[cellOffset + 1];
      if (
        worldSeed &&
        yardState[399] !== 1 &&
        isBuildableCell(cellOffset) &&
        (activeTool === 2 ||
          (panelMode === "inspect" && yardState[selectedCell] >= 22))
      ) {
        let target =
            panelMode === "preview" ? buildType : yardState[selectedCell],
          coverageRadius = target === 22 ? 3 : target === 23 ? 6 : 0;
        let covered =
          selectedCell &&
          (!usesIndustrialRules() || power[(selectedCell - 1024) / 16]) &&
          coverageRadius &&
          Math.abs(x - ((((selectedCell - 1024) / 16) % 128) - 64)) <=
            coverageRadius &&
          Math.abs(y - (Math.floor((selectedCell - 1024) / 2048) - 64)) <=
            coverageRadius;
        context.fillStyle = covered
          ? "#17a68377"
          : power[(cellOffset - 1024) / 16]
            ? "#40d59a35"
            : "#5a434324";
        context.fillRect(x * 64 - 31, y * 64 - 31, 62, 62);
      }
      if (!machineType && depositTypes.has(cellOffset)) {
        context.save();
        context.translate(x * 64, y * 64);
        if (depositTypes.get(cellOffset) === 2) {
          context.fillStyle = "#ffbe46";
          context.beginPath();
          context.arc(0, 0, 25, 0, 7);
          context.fill();
          sprite(context, -1, 0, 0, 108);
        } else wreck(context, depositTypes.get(cellOffset));
        context.restore();
      }
      if (machineType === 16) {
        context.save();
        context.translate(x * 64, y * 64);
        landmark(context, direction, yardState[cellOffset + 8]);
        let siteRequirement =
          gameContent.projects[direction][3][yardState[cellOffset + 8]] ||
          (cityActive() ? gameContent.districts[direction] : null);
        if (siteRequirement) sprite(context, -siteRequirement[0], 0, -38, 72);
        context.restore();
        continue;
      }
      if (machineType === 13) {
        context.save();
        context.translate(x * 64, y * 64);
        for (let [cargoSlot, progress, incomingDirection] of [
          [11, 12, 13],
          [2, 4, 9],
        ]) {
          let angle =
            (yardState[cellOffset + cargoSlot]
              ? yardState[cellOffset + incomingDirection]
              : cargoSlot === 11
                ? 1
                : 0) * quarterTurn;
          belt(context, angle, angle, (animationTime / 5) % 1);
          if (yardState[cellOffset + cargoSlot]) {
            let cargoPosition =
              Math.min(
                1,
                (yardState[cellOffset + progress] + (animationTime % 1)) / 5,
              ) *
                58 -
              29;
            sprite(
              context,
              -yardState[cellOffset + cargoSlot],
              cargoPosition * Math.cos(angle),
              cargoPosition * Math.sin(angle),
              82,
            );
          }
        }
        context.restore();
        continue;
      }
      if (machineType === 1) {
        const tile = (cellOffset - 1024) / 16;
        let from = inletDirections[tile];
        if (from < 0) {
          from = neighborOffsets.findIndex((delta, neighborDirection) => {
            let neighborOffset = cellOffset - delta;
            return (
              yardState[neighborOffset] &&
              yardState[neighborOffset] !== 4 &&
              yardState[neighborOffset] !== 16 &&
              yardState[neighborOffset] !== 20 &&
              (yardState[neighborOffset + 1] === neighborDirection ||
                ((machineTypes[yardState[neighborOffset]][4] ||
                  split(yardState[neighborOffset])) &&
                  (yardState[neighborOffset + 1] + 1) % 4 ===
                    neighborDirection))
            );
          });
          inletDirections[tile] = from = from < 0 ? direction : from;
        }
        belt(
          context,
          direction * quarterTurn,
          from * quarterTurn,
          yardState[cellOffset + 7] ? 0 : (animationTime / 5) % 1,
          x * 64,
          y * 64,
        );
        if (yardState[cellOffset + 2]) beltTiles[beltCount++] = cellOffset;
      } else if (
        machineType ||
        (selectedCell === cellOffset && panelMode === "preview")
      )
        machines.push([
          cellOffset,
          x,
          y,
          machineType || buildType,
          machineType ? direction : buildDirection,
        ]);
      if (cellOffset === selectedCell) {
        context.strokeStyle = "#137c65";
        context.lineWidth = 5;
        context.strokeRect(x * 64 - 32, y * 64 - 32, 64, 64);
      }
    }
  for (let [cellOffset, x, y, machineType, direction] of machines) {
    context.save();
    context.translate(x * 64, y * 64);
    if (selectedCell === cellOffset && panelMode === "preview")
      context.globalAlpha = 0.8;
    const moving =
      machineType === 22 || (machineType === 23 && yardState[cellOffset + 4]);
    const duration =
      yardState[132 + 10 * machineType] *
      (worldSeed &&
      depositTypes.get(cellOffset) === machineType &&
      !yardState[reserveOffsets.get(cellOffset)]
        ? 8
        : 1);
    const cycle =
      yardState[cellOffset + 4] &&
      !darkCell(cellOffset, machineType) &&
      !split(machineType) &&
      duration
        ? Math.floor(
            (16 *
              (yardState[cellOffset + 4] +
                (animationTime % 1) * (1 + yardState[cellOffset + 14]))) /
              duration,
          ) % 16
        : 0;
    sprite(
      context,
      machineType,
      0,
      0,
      64,
      moving ? Math.floor(animationTime * 2) % 16 : cycle,
    );
    if (
      usesIndustrialRules() &&
      (machineType === 4 ||
        (needsConstructionKit(machineType) && yardState[cellOffset + 10]))
    ) {
      context.fillStyle = "#183033";
      context.fillRect(-30, -15, 60, 30);
      context.fillStyle = "#ffbc49";
      context.font = "bold 19px system-ui";
      context.textAlign = "center";
      context.fillText(
        machineType === 4
          ? yardState[cellOffset + 15]
            ? "LAB"
            : "PORT"
          : "KIT",
        0,
        7,
      );
    }
    if (tileSize >= 28 && machineType !== 12)
      impact(cellOffset, animationTime, machineType);
    if ((machineType !== 4 && machineType < 20) || machineType === 21)
      arrow(context, direction * quarterTurn, "#ffc348");
    if (
      machineTypes[machineType][4] ||
      bonusItem(cellOffset, machineType) ||
      split(machineType)
    )
      arrow(context, ((direction + 1) % 4) * quarterTurn, "#58d9f7");
    if (selectedCell === cellOffset && machineType) {
      const previewing = panelMode === "preview";
      for (const outlet of outletSpec(
        machineType,
        cellOffset,
        machineType === 18
          ? previewing
            ? (machineSetting ?? 3)
            : yardState[cellOffset + 15]
          : undefined,
      ))
        if (outlet.item)
          outputBadge(
            outlet.item,
            (direction + outlet.side) % 4,
            outlet.color,
          );
    }
    if (
      machineType !== 4 &&
      !split(machineType) &&
      yardState[cellOffset + 4] &&
      tileSize > 29
    ) {
      context.fillStyle = "#142829";
      context.fillRect(-18, 19, 36, 5);
      context.fillStyle = "#8effc9";
      context.fillRect(
        -17,
        20,
        34 * Math.min(1, yardState[cellOffset + 4] / duration),
        3,
      );
    }
    if (
      darkCell(cellOffset, machineType) ||
      (machineType === 23 && !yardState[cellOffset + 4]) ||
      (worldSeed &&
        [2, 14, 15].includes(machineType) &&
        !yardState[reserveOffsets.get(cellOffset)])
    ) {
      context.fillStyle = "#422934";
      context.fillRect(-16, -17, 32, 30);
      context.fillStyle = "#ffd055";
      context.font = "bold 23px sans-serif";
      context.fillText(
        machineType === 23
          ? "P"
          : needsPower(machineType)
            ? "ϟ"
            : usesIndustrialRules()
              ? "×"
              : "⅛",
        -9,
        6,
      );
    }
    if (yardState[cellOffset + 14]) {
      context.fillStyle = "#fff199";
      context.font = "bold 22px sans-serif";
      context.fillText("»", -26, -12);
    }
    if (machineType === 20 || machineType === 21) {
      context.fillStyle = "#fff5dc";
      context.font = "bold 17px sans-serif";
      context.fillText("ABCD"[yardState[cellOffset + 15]], -7, 16);
      let carOffset = 800 + yardState[cellOffset + 15] * 24;
      for (
        let cargoIndex = 0;
        cargoIndex < yardState[carOffset] - yardState[carOffset + 3];
        cargoIndex++
      ) {
        context.fillStyle = "#ffba40";
        context.fillRect(cargoIndex * 5 - 20, -22, 4, 5);
      }
    }
    if (machineType === 12 && tileSize >= 28) {
      const preview = cellOffset === selectedCell && panelMode === "preview";
      const outletSequence =
        gameContent.patterns[
          preview ? machineSetting || 0 : yardState[cellOffset + 15]
        ];
      if (outletSequence) {
        context.fillStyle = "#12272b";
        context.fillRect(
          -5 * outletSequence.length - 2,
          -24,
          10 * outletSequence.length + 4,
          11,
        );
        for (
          let patternStep = 0;
          patternStep < outletSequence.length;
          patternStep++
        ) {
          context.fillStyle =
            outletSequence[patternStep] === "A" ? "#ffc348" : "#58d9f7";
          context.fillRect(
            patternStep * 10 - 5 * outletSequence.length + 1,
            -22,
            8,
            patternStep === (preview ? 0 : yardState[cellOffset + 10]) ? 8 : 4,
          );
        }
      }
    }
    if (
      split(machineType) &&
      yardState[cellOffset + 2] &&
      (tileSize < 28 || yardState[cellOffset + 4] >= 2)
    )
      sprite(context, -yardState[cellOffset + 2], 0, 0, 64);
    if (yardState[cellOffset + 7]) {
      context.fillStyle = "#b53a26";
      context.beginPath();
      context.arc(22, -24, 13 + Math.sin(animationTime) * 1.5, 0, 7);
      context.fill();
      context.fillStyle = "white";
      context.font = "bold 20px sans-serif";
      context.fillText("!", 19, -17);
    }
    context.restore();
  }
  for (let beltIndex = 0; beltIndex < beltCount; beltIndex++) {
    const cellOffset = beltTiles[beltIndex],
      tile = (cellOffset - 1024) / 16,
      x = (tile % 128) - 64,
      y = (tile >> 7) - 64,
      direction = yardState[cellOffset + 1];
    const beltProgress = Math.min(
        1,
        (yardState[cellOffset + 4] + (animationTime % 1)) / 5,
      ),
      from = yardState[cellOffset + 9],
      outgoingDirection = direction;
    // Quadratic turns share the incoming and outgoing belt tangents.
    const source =
      yardState[cellOffset - neighborOffsets[yardState[cellOffset + 9]]];
    const reach = source > 1 && source !== 13 && tileSize >= 28 ? 48 : 32;
    const incoming = -reach * (1 - beltProgress) * (1 - beltProgress),
      outgoing =
        (yardState[cellOffset + 7] ? 22 : 32) * beltProgress * beltProgress;
    sprite(
      context,
      -yardState[cellOffset + 2],
      x * 64 + incoming * dx[from] + outgoing * dx[outgoingDirection],
      y * 64 + incoming * dy[from] + outgoing * dy[outgoingDirection],
      82,
    );
    if (yardState[cellOffset + 7]) {
      context.fillStyle = "#d0492f";
      context.fillRect(x * 64 - 6, y * 64 - 5, 4, 11);
      context.fillRect(x * 64 + 2, y * 64 - 5, 4, 11);
    }
  }
  // Draw after both neighbors so placement order never hides a transfer.
  if (tileSize >= 28)
    for (const [cellOffset, x, y, machineType] of machines) {
      if (!yardState[cellOffset]) continue;
      const receiptOffset = (cellOffset - 1024) / 4;
      for (let direction = 0; direction < 4; direction++) {
        const receipt = receipts[receiptOffset + direction];
        if (!receipt) continue;
        const transferAge = animationTime - (receipt >>> 4);
        const duration = split(machineType) ? 2 : 2.5;
        if (transferAge < 0 || transferAge >= duration) continue;
        const source = yardState[cellOffset - neighborOffsets[direction]];
        if (!source) continue;
        const transferProgress = transferAge / duration,
          transferDistance =
            (source === 1 || source === 13 ? 32 : 52) * (1 - transferProgress) +
            transferProgress * 6;
        const transferX =
            x * 64 - transferDistance * Math.cos(direction * quarterTurn),
          transferY =
            y * 64 - transferDistance * Math.sin(direction * quarterTurn);
        context.save();
        context.globalAlpha = split(machineType)
          ? 1
          : 1 - transferProgress * transferProgress;
        context.fillStyle = "#15252366";
        context.beginPath();
        context.ellipse(transferX, transferY + 7, 11, 6, 0, 0, 7);
        context.fill();
        sprite(
          context,
          -(receipt & 15),
          transferX,
          transferY - 7 * Math.sin(Math.PI * transferProgress),
          84 - 20 * transferProgress,
        );
        context.restore();
      }
    }
  if (
    !worldSeed &&
    yardState[cellOffsetAt(0, 0)] === 3 &&
    yardState[cellOffsetAt(0, 0) + 1] === 1 &&
    !yardState[cellOffsetAt(-1, 0)] &&
    !routeCells.length &&
    yardState[2] === 0
  ) {
    context.strokeStyle = "#187e88";
    context.lineWidth = 4;
    context.setLineDash([8, 7]);
    context.lineDashOffset = animationTime * 3;
    context.beginPath();
    context.moveTo(-39, 0);
    context.lineTo(-155, 0);
    context.stroke();
    context.setLineDash([]);
    context.fillStyle = "#187e88";
    context.font = "bold 32px sans-serif";
    context.fillText("◀", -160, 11);
  }
  if (boxEnd || (sourceTile && panelMode === "copy")) {
    context.save();
    if (boxEnd) {
      const [leftEdge, topEdge, rightEdge, bottomEdge] = boundsOf(
        boxStart,
        boxEnd,
      );
      context.fillStyle = "#49e5bc42";
      context.strokeStyle = "#157662";
      context.lineWidth = 4;
      context.fillRect(
        leftEdge * 64 - 32,
        topEdge * 64 - 32,
        (rightEdge - leftEdge + 1) * 64,
        (bottomEdge - topEdge + 1) * 64,
      );
      context.strokeRect(
        leftEdge * 64 - 32,
        topEdge * 64 - 32,
        (rightEdge - leftEdge + 1) * 64,
        (bottomEdge - topEdge + 1) * 64,
      );
    } else
      for (const [x, y] of blueprint) {
        const left = (tileX(sourceTile) + x) * 64 - 30,
          top = (tileY(sourceTile) + y) * 64 - 30;
        context.fillStyle = x || y ? "#42f9bc55" : "#ffbc4977";
        context.strokeStyle = x || y ? "#12816a" : "#ffb119";
        context.lineWidth = x || y ? 4 : 8;
        context.fillRect(left, top, 60, 60);
        context.strokeRect(left, top, 60, 60);
      }
    context.restore();
  }
  if (blueprint && selectedCell) {
    context.save();
    context.globalAlpha = 0.65;
    for (let [
      previewIndex,
      [x, y, machineType, direction],
    ] of blueprint.entries()) {
      context.save();
      context.translate(
        ((((selectedCell - 1024) / 16) % 128) - 64 + x) * 64,
        (Math.floor((selectedCell - 1024) / 2048) - 64 + y) * 64,
      );
      if (machineType === 1) context.rotate(direction * quarterTurn);
      sprite(context, machineType, 0, 0, 64);
      if (![1, 4, 13, 20, 22, 23].includes(machineType))
        arrow(context, direction * quarterTurn, "#ffc348");
      if (machineTypes[machineType][4] || split(machineType))
        arrow(context, ((direction + 1) % 4) * quarterTurn, "#58d9f7");
      if (conflicts.has(previewIndex)) {
        context.fillStyle = "#bd302c99";
        context.fillRect(-32, -32, 64, 64);
        context.fillStyle = "white";
        context.font = "bold 40px sans-serif";
        context.fillText("×", -12, 13);
      }
      context.restore();
    }
    context.restore();
  }
  routeCells.forEach((cellOffset, pathIndex) => {
    let x = ((((cellOffset - 1024) / 16) % 128) - 64) * 64,
      y = (Math.floor((cellOffset - 1024) / 2048) - 64) * 64;
    context.fillStyle =
      activeTool === 4 ||
      !isBuildableCell(cellOffset) ||
      (pathIndex > 0 &&
        pathIndex < routeCells.length - 1 &&
        yardState[cellOffset] > 1 &&
        yardState[cellOffset] !== 13)
        ? "#dd46248c"
        : "#34daac99";
    context.fillRect(x - 31, y - 31, 62, 62);
    if ((activeOutlet || activeTool === 1) && routeDirection(pathIndex) >= 0) {
      context.save();
      context.translate(x, y);
      arrow(context, routeDirection(pathIndex) * quarterTurn, "#fffadc");
      context.restore();
    }
  });
  context.restore();
}
let previousFrameTime = performance.now(),
  accumulatedMs = 0,
  frame = 0,
  lastHudUpdate = 0;
function loop(frameTime) {
  pendingFrame = 0;
  if (!document.hidden && !stale) {
    accumulatedMs +=
      Math.max(0, Math.min(250, frameTime - previousFrameTime)) *
      simulationSpeed;
    while (accumulatedMs >= 100) {
      let tier = yardState[2],
        servos = yardState[42],
        money = yardState[1],
        previousRank = yardState[52],
        sites = yardState[8];
      step();
      if (tier !== yardState[2]) sound("order");
      accumulatedMs -= 100;
      if (yardState[0] % 10 === 0) {
        samples.push(sample());
        if (samples.length > 61) samples.shift();
        updateAmbience();
      }
      if (
        !challenge &&
        !yardState[59] &&
        yardState[42] >= gameContent.tech[4][2] &&
        servos < gameContent.tech[4][2]
      )
        say("Precision metering ready · Build → Lab");
      if (
        !challenge &&
        !yardState[9] &&
        yardState[36] - yardState[3] === 8 &&
        money + 6 === yardState[1]
      )
        say("8 plates · Research overflow in Build → Lab");
      if (yardState[5] === 0 && tier === productionGoals.length) {
        if (challenge) {
          say(yardState[6] + " pairs · best " + yardState[14]);
          save();
        } else if (!cityActive())
          say("New shift · ship both products in 60 seconds");
      }
      if (sites !== yardState[8]) {
        const unlocked = gameContent.projects.flatMap(([, x, y], id) =>
          !yardState[91 + id] && yardState[cellOffsetAt(x, y) + 8] === 4
            ? [gameContent.rewards[id][0]]
            : [],
        );
        refreshGrid();
        say(unlocked.join(" + ") + " active · " + yardState[8] + " / 4");
        save();
      }
      if (previousRank !== yardState[52]) {
        save();
        sound("order");
        say("City rank " + yardState[52] + " · ◆ 5,000");
        if (yardState[52] === 1) cityPanel();
      }
      if (tier !== yardState[2]) {
        say(
          "Order complete · " +
            (yardState[2] === productionGoals.length
              ? "Yard master"
              : machineTypes[5 + yardState[2]][0]) +
            " unlocked",
        );
        save();
      }
    }
    if (
      needsRedraw ||
      (simulationSpeed && frameTime - frame >= (batterySaver ? 65 : 32))
    ) {
      render(yardState[0] + accumulatedMs / 100);
      frame = frameTime;
      needsRedraw = false;
    }
    if (
      frameTime - lastHudUpdate > 300 &&
      (simulationSpeed || noticeExpiresAt)
    ) {
      hud();
      lastHudUpdate = frameTime;
      if (noticeExpiresAt < frameTime) noticeExpiresAt = 0;
    }
  }
  previousFrameTime = frameTime;
  if (simulationSpeed && !stale && !document.hidden) {
    // Sleep between draws in saver mode. Touch input bypasses the delay.
    if (batterySaver && frameTime === frame && !pendingFrame)
      sleepTimer = setTimeout(wake, 40);
    else wake();
  }
}
ready = true;
if (worldSeed || slotSuffix) save();
let startup = noticeExpiresAt;
tool(0);
noticeExpiresAt = startup;
expireNotice();
wake();
let registration,
  updateRequested = false,
  updateTimer = 0;
function offlineStatus() {
  const offlineLabel = $("#offline");
  if (!offlineLabel) return;
  offlineLabel.textContent = !window.isSecureContext
    ? "Offline installation needs HTTPS or localhost."
    : !navigator.serviceWorker
      ? "Offline mode unavailable."
      : registration?.waiting
        ? "Update ready · tap Refresh at the bottom or reopen the app."
        : registration?.active
          ? "Offline copy installed · updates notify you here."
          : "Offline copy not yet ready.";
}
function updateStatus() {
  const button = $("#update"),
    waiting = Boolean(registration?.waiting) && !updateRequested;
  if (button) button.hidden = !waiting;
  offlineStatus();
}
$("#update").onclick = () => {
  const waiting = registration?.waiting;
  if (!waiting || updateRequested) return;
  if (!save()) return;
  updateRequested = true;
  $("#update").hidden = true;
  waiting.postMessage({ type: "SLAGWORKS_SKIP_WAITING" });
  clearTimeout(updateTimer);
  updateTimer = setTimeout(() => {
    if (!updateRequested) return;
    updateRequested = false;
    updateStatus();
    say("Update could not activate · try closing other Slagworks tabs");
  }, 5000);
};
function checkForUpdate() {
  if (
    !registration ||
    document.hidden ||
    updateRequested ||
    navigator.onLine === false
  )
    return;
  registration.update().catch(() => {});
}
if ("serviceWorker" in navigator) {
  navigator.serviceWorker
    .register("./sw.js", { updateViaCache: "none" })
    .then((workerRegistration) => {
      registration = workerRegistration;
      function watchWorker(worker) {
        worker?.addEventListener("statechange", updateStatus);
      }
      function watch() {
        watchWorker(workerRegistration.installing);
        watchWorker(workerRegistration.waiting);
        updateStatus();
      }
      workerRegistration.addEventListener("updatefound", watch);
      watch();
      navigator.serviceWorker.addEventListener(
        "controllerchange",
        () => {
          if (updateRequested) {
            clearTimeout(updateTimer);
            updateRequested = false;
            location.reload();
            return;
          }
          updateStatus();
        },
      );
    })
    .catch(() => offlineStatus());
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) checkForUpdate();
  });
  window.addEventListener("online", checkForUpdate);
  setInterval(checkForUpdate, 15 * 60 * 1000);
}
