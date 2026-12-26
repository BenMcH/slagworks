// The original slot keeps its historic key. Branches have independent recovery
// snapshots. Never put a user-entered label in the address or use it as HTML.
export function slotList(storage) {
  return Object.keys(storage)
    .filter((k) => /^slag(1|Seed\d+|Trial\d+)(~[a-z0-9]+)?$/.test(k))
    .flatMap((key) => {
      try {
        const s = JSON.parse(storage[key]);
        const world = s.seed ? "seed-" + s.seed : String(s.head[13] || "");
        return [{ key, s, world, id: key.split("~")[1] }];
      } catch {
        return [];
      }
    })
    .sort((x, y) => (y.s.savedAt || 0) - (x.s.savedAt || 0));
}
function thumbnail(canvas, s) {
  const ctx = canvas.getContext("2d");
  const cells = s.cells
    .filter(([, k]) => k !== 16)
    .map(([i, k]) => [
      ((i - 1024) / 16) % 128,
      Math.floor((i - 1024) / 2048),
      k,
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
  ctx.translate(60, 60);
  for (const [x, y, k] of cells) {
    ctx.fillStyle =
      k === 1
        ? "#889996"
        : k === 4
          ? "#ef8243"
          : k === 2
            ? "#ffbc49"
            : "#72ddbd";
    ctx.fillRect(
      (x - (left + right + 1) / 2) * size,
      (y - (top + bottom + 1) / 2) * size,
      size * 0.92,
      size * 0.92,
    );
  }
}
export function slots({ storage, key, show, save, snapshot, say, data }) {
  const $ = (s) => document.querySelector(s);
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
    const rows = slotList(storage);
    for (let row of rows) {
      const { s, id, world } = row,
        active = row.key === key;
      let title = s.seed
        ? "Seed " + s.seed
        : data.trials[s.head[13] - 1]?.[0] || "Main yard";
      let label = s.name || title;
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
        (s.head[13] ? "Best " + s.head[14] : "Tier " + s.head[2]) +
        " · ◆ " +
        s.head[1];
      lines[1].textContent = s.savedAt
        ? new Date(s.savedAt).toLocaleString()
        : "Earlier save";
      card.querySelector("b").textContent = active ? "✓" : "›";
      thumbnail(card.querySelector("canvas"), s);
      card.firstChild.onclick = () =>
        active ? $("#close").click() : navigate(world, id);
      if (id && !active) {
        let del = document.createElement("button");
        del.textContent = "×";
        del.setAttribute("aria-label", "Delete " + label);
        del.onclick = () => {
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
        card.append(del);
      }
      $("#slots").append(card);
    }
    for (let action of ["branch", "fresh", "rename"])
      $("#" + action).onclick = () => {
        let s = snapshot();
        show(
          action === "fresh"
            ? "New game on this map"
            : action === "branch"
              ? "Branch this factory"
              : "Rename this slot",
          '<input id="slotName" maxlength="36" aria-label="Save name" placeholder="Factory name"><p id="explain"></p><div class="row"><button id="back">Back</button><button class="primary" id="commitSlot">Save</button></div>',
        );
        $("#slotName").value =
          action === "rename"
            ? s.name || ""
            : action === "fresh"
              ? "New factory"
              : (s.name || "Factory") + " copy";
        $("#explain").textContent =
          action === "fresh"
            ? "Start over in a new slot. This factory will stay intact."
            : action === "branch"
              ? "Continue in a separate copy. The original stays at this point."
              : "Your layout and progress stay the same.";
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
            else sessionStorage.setItem("fresh" + id, name);
          } catch {
            return say("Not enough browser storage for this copy");
          }
          navigate(world, id);
        };
      };
  }
  list();
}
