import { slotList } from "./archive.js";
export const difficulties = ["Classic", "Relaxed", "Industrial", "Survival"];
const descriptions = [
  "Original rules. Portable depots, local power and slow tailings.",
  "Open terrain, unlimited deposits and power. Ship at your own pace.",
  "Fixed ports and lab, finite seams, connected power and slag recycling. Sustain deliveries for two shifts. Advanced shops need a plate on site.",
  "Scarce seams, fuel-dependent expansion, solvent and slag. Higher targets. Deliver a plate to every processing shop after the press.",
];
export const difficultyControl =
  '<label class="row">Difficulty <select id="difficulty">' +
  difficulties
    .map(
      (levelName, levelIndex) =>
        '<option value="' + levelIndex + '">' + levelName + "</option>",
    )
    .join("") +
  '</select></label><small id="ruleHelp"></small>';
export function bindDifficulty(level) {
  const picker = document.querySelector("#difficulty");
  picker.value = String(level);
  picker.onchange = () =>
    (document.querySelector("#ruleHelp").textContent =
      descriptions[picker.value]);
  picker.onchange();
  return picker;
}
function thumbnail(canvas, savedYard) {
  const thumbnailContext = canvas.getContext("2d");
  const cells = savedYard.cells
    .filter(([, machineType]) => machineType !== 16)
    .map(([levelIndex, machineType]) => [
      ((levelIndex - 1024) / 16) % 128,
      Math.floor((levelIndex - 1024) / 2048),
      machineType,
    ]);
  let left = 128,
    right = 0,
    top = 128,
    bottom = 0;
  for (const [x, y] of cells) {
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  const size = 110 / Math.max(6, right - left + 1, bottom - top + 1);
  thumbnailContext.translate(60, 60);
  for (const [x, y, machineType] of cells) {
    thumbnailContext.fillStyle =
      machineType === 1
        ? "#889996"
        : machineType === 4
          ? "#ef8243"
          : machineType === 2
            ? "#ffbc49"
            : "#72ddbd";
    thumbnailContext.fillRect(
      (x - (left + right + 1) / 2) * size,
      (y - (top + bottom + 1) / 2) * size,
      size * 0.92,
      size * 0.92,
    );
  }
}
export function slots({ storage, key, show, save, snapshot, say, data }) {
  const $ = (selector) => document.querySelector(selector);
  function navigate(world, id) {
    if (!save()) return;
    window.history.replaceState(
      null,
      "",
      location.pathname + location.search + "#" + world + (id ? "~" + id : ""),
    );
    location.reload();
  }
  function list() {
    save();
    show(
      "Save slots",
      '<small id="activeName"></small><div class="row"><button id="branch" class="primary">Save a copy</button><button id="fresh">Fresh start</button><button id="rename">Rename</button></div><div id="slots"></div><small>Stored in this browser. Export a file from Production → Saves before moving devices.</small>',
    );
    const rows = slotList(storage, data);
    for (let row of rows) {
      const { s: savedYard, id, world } = row,
        active = row.key === key;
      let title = savedYard.seed
        ? difficulties[savedYard.rules?.[0] || 0] + " · Seed " + savedYard.seed
        : data.trials[savedYard.head[13] - 1]?.[0] || "Main yard";
      let label = savedYard.name || title;
      if (active) $("#activeName").textContent = "Playing · " + label;
      const card = document.createElement("div");
      card.className = "slotCard";
      card.innerHTML =
        '<button class="list"><canvas width="120" height="120"></canvas><span><div></div><small></small><small></small></span><b></b></button>';
      card.querySelector("div").textContent = label;
      const lines = card.querySelectorAll("small");
      lines[0].textContent =
        title +
        " · " +
        (savedYard.head[13]
          ? "Best " + savedYard.head[14]
          : "Tier " + savedYard.head[2]) +
        " · ◆ " +
        savedYard.head[1];
      lines[1].textContent = row.recovery
        ? "Recovery copy available"
        : savedYard.savedAt
          ? new Date(savedYard.savedAt).toLocaleString()
          : "Earlier save";
      card.querySelector("b").textContent = active ? "✓" : "›";
      thumbnail(card.querySelector("canvas"), savedYard);
      card.firstChild.onclick = () =>
        active ? $("#close").click() : navigate(world, id);
      if (id && !active) {
        let deleteButton = document.createElement("button");
        deleteButton.textContent = "×";
        deleteButton.setAttribute("aria-label", "Delete " + label);
        deleteButton.onclick = () => {
          show(
            "Delete this copy?",
            '<p id="deleting"></p><div class="row"><button id="back">Keep it</button><button id="confirmDelete">Delete permanently</button></div>',
          );
          $("#deleting").textContent =
            label +
            " and its recovery snapshot will be removed from this browser.";
          $("#back").onclick = list;
          $("#confirmDelete").onclick = () => {
            storage.removeItem(row.key);
            storage.removeItem(row.key + "Backup");
            list();
          };
        };
        card.append(deleteButton);
      }
      $("#slots").append(card);
    }
    for (let action of ["branch", "fresh", "rename"])
      $("#" + action).onclick = () => {
        let savedYard = snapshot();
        show(
          action === "fresh"
            ? "Fresh start"
            : action === "branch"
              ? "Branch this factory"
              : "Rename this slot",
          '<input id="slotName" maxlength="36" aria-label="Save name" placeholder="Factory name"><p id="explain"></p><div class="row"><button id="back">Back</button><button class="primary" id="commitSlot">Save</button></div>',
        );
        $("#slotName").value =
          action === "rename"
            ? savedYard.name || ""
            : action === "fresh"
              ? "New factory"
              : (savedYard.name || "Factory") + " copy";
        $("#explain").textContent =
          action === "fresh"
            ? "Start over in a new slot. This factory will stay intact."
            : action === "branch"
              ? "Continue in a separate copy. The original stays at this point."
              : "Your layout and progress stay the same.";
        let picker;
        if (action === "fresh") {
          $("#commitSlot").textContent = "Start";
          $("#slotName").insertAdjacentHTML(
            "afterend",
            difficultyControl +
              '<details id="advanced"><summary>Advanced</summary><label>Map seed<input id="seed" inputmode="numeric" placeholder="Random"></label><small>Use 1–4294967295 to replay a map.</small></details>',
          );
          picker = bindDifficulty(savedYard.rules?.[0] || 0);
          $("#seed").value = savedYard.seed || "";
          const update = () => {
            const restartCurrentLayout =
              !savedYard.seed &&
              picker.value === "0" &&
              !$("#seed").value.trim();
            $("#seed").placeholder =
              !savedYard.seed && picker.value === "0"
                ? "Current layout"
                : "Random map";
            $("#explain").textContent =
              (restartCurrentLayout
                ? savedYard.head[13]
                  ? "Replay this challenge"
                  : "Restart the main yard"
                : $("#seed").value.trim()
                  ? "Seed " + $("#seed").value.trim()
                  : "Random map") + " · New slot, current factory kept.";
          };
          picker.addEventListener("change", update);
          $("#seed").oninput = update;
          update();
        }
        $("#back").onclick = list;
        $("#commitSlot").onclick = () => {
          let name = $("#slotName").value.trim();
          if (!name) return say("Enter a name");
          if (action === "rename") {
            if (save(name)) list();
            return;
          }
          if (!save()) return;
          let id = crypto.getRandomValues(new Uint32Array(2)).join(""),
            world = location.hash.slice(1).split("~")[0];
          try {
            if (action === "branch")
              storage.setItem(
                key.split("~")[0] + "~" + id,
                JSON.stringify({ ...snapshot(), name }),
              );
            else {
              const seedInput = $("#seed").value.trim();
              if (
                seedInput &&
                (!/^\d{1,10}$/.test(seedInput) ||
                  Number(seedInput) < 1 ||
                  Number(seedInput) > 4294967295)
              ) {
                $("#advanced").open = true;
                $("#explain").textContent =
                  "Enter a seed from 1 to 4294967295.";
                $("#seed").focus();
                return;
              }
              if (seedInput || savedYard.seed || picker.value !== "0")
                world =
                  "seed-" +
                  (Number(seedInput) ||
                    crypto.getRandomValues(new Uint32Array(1))[0] ||
                    1);
              sessionStorage.setItem("fresh" + id, name);
              sessionStorage.setItem("rules" + id, picker.value);
            }
          } catch {
            return say("Not enough browser storage for this copy");
          }
          navigate(world, id);
        };
      };
  }
  list();
}
