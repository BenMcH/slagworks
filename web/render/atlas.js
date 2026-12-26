import { skyline } from "./skyline.js";
// All positions are yard coordinates, with the first sorter at the origin.
export function atlas({
  a: yardState,
  data,
  idx: cellOffsetAt,
  show,
  jump,
  darkCell,
}) {
  const { projects, wrecks, machines, items } = data;
  let places = projects.map(([name, x, y, stages], id) => {
    let cellOffset = cellOffsetAt(x, y),
      stage = yardState[cellOffset + 8],
      siteRequirement = stages[stage];
    return [
      name,
      x,
      y,
      data.rewards[id][0] +
        " · " +
        (siteRequirement
          ? items[siteRequirement[0]] +
            " " +
            yardState[cellOffset + 5] +
            "/" +
            siteRequirement[1]
          : "Active"),
      stage + " / 4",
    ];
  });
  let jammed = [],
    idle = [],
    rail = Array.from({ length: 4 }, () => []);
  for (let cellOffset = 1024; cellOffset < yardState.length; cellOffset += 16) {
    let machineType = yardState[cellOffset];
    if (!machineType || [1, 4, 13, 16].includes(machineType)) continue;
    if (machineType === 20 || machineType === 21)
      rail[yardState[cellOffset + 15]][machineType - 20] = [
        (((cellOffset - 1024) / 16) % 128) - 64,
        Math.floor((cellOffset - 1024) / 2048) - 64,
      ];
    let [, firstInput, secondInput] = machines[machineType],
      missing = !yardState[cellOffset + 5]
        ? firstInput
        : !yardState[cellOffset + 6]
          ? secondInput
          : 0;
    if (
      !yardState[cellOffset + 7] &&
      !missing &&
      !darkCell(cellOffset, machineType)
    )
      continue;
    let x = (((cellOffset - 1024) / 16) % 128) - 64,
      y = Math.floor((cellOffset - 1024) / 2048) - 64;
    let item = yardState[cellOffset + 7]
      ? yardState[cellOffset + (yardState[cellOffset + 7] === 2 ? 3 : 2)]
      : missing;
    (yardState[cellOffset + 7] ? jammed : idle).push([
      machines[machineType][0],
      x,
      y,
      yardState[399] >= 2 &&
      machineType >= 5 &&
      machineType <= 11 &&
      yardState[cellOffset + 10]
        ? "Construction · deliver plate"
        : darkCell(cellOffset, machineType)
          ? "No power"
          : (yardState[cellOffset + 7] ? "Blocked · " : "Needs ") + items[item],
      x + ", " + y,
    ]);
  }
  let deposits = data.seed
    ? wrecks.map(([x, y, machineType], depositIndex) => [
        machines[machineType][0],
        x,
        y,
        yardState[399] === 1
          ? "Unlimited"
          : yardState[940 + depositIndex]
            ? yardState[940 + depositIndex] + " rich units"
            : yardState[399] >= 2
              ? "Depleted"
              : "Tailings",
        x + ", " + y,
      ])
    : [];
  let facilities =
    yardState[399] >= 2
      ? [
          ["Research lab", 2, -3, "Dedicated stock", "LAB"],
          ["Northwest port", -3, -3, "Shipping", "PORT"],
          ["Southeast port", 3, 3, "Shipping", "PORT"],
          [
            "East rail bridge",
            ...data.bridge,
            yardState[422] ? "Remote export port" : "Restore freight access",
            yardState[422] ? "PORT" : "Repair",
          ],
        ]
      : [];
  let destinations = [
    ...places,
    ...facilities,
    ...jammed,
    ...idle,
    ...deposits,
  ];
  let rows = destinations
    .map(
      ([name, x, y, info, badge], cellOffset) =>
        (cellOffset === 4 ? "<h4>Line checks</h4>" : "") +
        '<button class="list" data-dest="' +
        cellOffset +
        '"><span>' +
        name +
        "<small>" +
        info +
        "</small></span><b>" +
        badge +
        " ›</b></button>",
    )
    .join("");
  show(
    "Yard map · " + yardState[8] + "/4 restored",
    skyline(yardState, data, cellOffsetAt) +
      '<canvas id="overview" width="640" height="350"></canvas><small>Tap to travel · gold works sites · orange wire · green circuits</small><div id="rail"></div><h4>Restoration projects</h4>' +
      rows,
    "atlas",
  );
  let map = document.querySelector("#overview"),
    context = map.getContext("2d");
  context.fillStyle = "#142427";
  context.fillRect(0, 0, 640, 350);
  let span = 36;
  for (let cellOffset = 1024; cellOffset < yardState.length; cellOffset += 16)
    if (yardState[cellOffset])
      span = Math.max(
        span,
        Math.abs((((cellOffset - 1024) / 16) % 128) - 64) + 4,
        Math.abs(Math.floor((cellOffset - 1024) / 2048) - 64) + 4,
      );
  let scale = 175 / span;
  context.translate(320, 175);
  context.scale(scale, scale);
  context.fillStyle = "#304345";
  context.fillRect(-62, -62, 125, 125);
  for (let x = -60; x <= 60; x += 5)
    for (let y = -60; y <= 60; y += 5) {
      context.fillStyle = "#65746d";
      context.fillRect(x, y, 0.35, 0.35);
    }
  context.fillStyle = "#48767b";
  for (let [x, y] of data.pits || []) context.fillRect(x - 0.5, y - 0.5, 1, 1);
  for (let [x, y, machineType] of wrecks) {
    context.fillStyle =
      machineType === 2
        ? "#ffbe46"
        : machineType === 14
          ? "#f28643"
          : "#76e7bc";
    context.beginPath();
    context.arc(x, y, 1.45, 0, Math.PI * 2);
    context.fill();
  }
  for (let cellOffset = 1024; cellOffset < yardState.length; cellOffset += 16)
    if (yardState[cellOffset]) {
      let x = (((cellOffset - 1024) / 16) % 128) - 64,
        y = Math.floor((cellOffset - 1024) / 2048) - 64;
      context.fillStyle =
        yardState[cellOffset] === 16
          ? "#ffbc49"
          : yardState[cellOffset + 7]
            ? "#ff715c"
            : yardState[cellOffset] === 1
              ? "#829594"
              : "#fff5dc";
      let size =
        yardState[cellOffset] === 16
          ? 3
          : yardState[cellOffset] === 1
            ? 1
            : 1.3;
      context.fillRect(x - size / 2, y - size / 2, size, size);
    }
  map.onclick = (event) => {
    let mapBounds = map.getBoundingClientRect();
    jump(
      (((event.clientX - mapBounds.left) / mapBounds.width) * 640 - 320) /
        scale,
      (((event.clientY - mapBounds.top) / mapBounds.height) * 350 - 175) /
        scale,
    );
  };
  document.querySelectorAll("[data-dest]").forEach(
    (button) =>
      (button.onclick = () => {
        let [, x, y] = destinations[button.dataset.dest];
        jump(x, y, true);
      }),
  );

  if (!rail.some((line) => line.length)) return;
  let background = document.createElement("canvas");
  background.width = 640;
  background.height = 350;
  background.getContext("2d").drawImage(map, 0, 0);
  return () => {
    context.save();
    context.resetTransform();
    context.drawImage(background, 0, 0);
    context.restore();
    document.querySelector("#rail").innerHTML = rail
      .map(([loadingDock, terminal], lineIndex) => {
        if (!loadingDock && !terminal) return "";
        let carOffset = 800 + lineIndex * 24,
          carMode = yardState[carOffset + 1],
          ticksRemaining = yardState[carOffset + 2];
        if (loadingDock && terminal) {
          let tripProgress = [
            0,
            1 - ticksRemaining / (yardState[carOffset + 12] || 30),
            1,
            ticksRemaining / (yardState[carOffset + 12] || 15),
          ][carMode];
          context.save();
          context.strokeStyle = "#ffedab";
          context.setLineDash([1, 1]);
          context.lineWidth = 0.55;
          context.beginPath();
          context.moveTo(...loadingDock);
          context.lineTo(...terminal);
          context.stroke();
          context.translate(
            loadingDock[0] + (terminal[0] - loadingDock[0]) * tripProgress,
            loadingDock[1] + (terminal[1] - loadingDock[1]) * tripProgress,
          );
          context.rotate(
            Math.atan2(
              terminal[1] - loadingDock[1],
              terminal[0] - loadingDock[0],
            ),
          );
          context.fillStyle = "#ff963d";
          context.fillRect(-2, -1, 4, 2);
          context.fillStyle = "#ffeeb0";
          context.fillRect(0.5, -0.8, 1, 1.6);
          context.restore();
        }
        return (
          "<small>Line " +
          "ABCD"[lineIndex] +
          " · " +
          (!loadingDock
            ? "Needs dock"
            : !terminal
              ? "Needs terminal"
              : ["Loading", "In transit", "Unloading", "Returning"][carMode]) +
          " · " +
          (yardState[carOffset] - yardState[carOffset + 3]) +
          " / 8</small>"
        );
      })
      .join("");
  };
}
