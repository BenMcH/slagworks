import { skyline } from "./skyline.js";
// All positions are yard coordinates, with the first sorter at the origin.
export function atlas({ a, data, idx, show, jump, darkCell }) {
  const { projects, wrecks, machines, items } = data;
  let places = projects.map(([name, x, y, stages], id) => {
    let i = idx(x, y),
      stage = a[i + 8],
      req = stages[stage];
    return [
      name,
      x,
      y,
      data.rewards[id][0] +
        " · " +
        (req ? items[req[0]] + " " + a[i + 5] + "/" + req[1] : "Active"),
      stage + " / 4",
    ];
  });
  let jammed = [],
    idle = [],
    rail = Array.from({ length: 4 }, () => []);
  for (let i = 1024; i < a.length; i += 16) {
    let k = a[i];
    if (!k || [1, 4, 13, 16].includes(k)) continue;
    if (k === 20 || k === 21)
      rail[a[i + 15]][k - 20] = [
        (((i - 1024) / 16) % 128) - 64,
        Math.floor((i - 1024) / 2048) - 64,
      ];
    let [, u, v] = machines[k],
      missing = !a[i + 5] ? u : !a[i + 6] ? v : 0;
    if (!a[i + 7] && !missing && !darkCell(i, k)) continue;
    let x = (((i - 1024) / 16) % 128) - 64,
      y = Math.floor((i - 1024) / 2048) - 64;
    let item = a[i + 7] ? a[i + (a[i + 7] === 2 ? 3 : 2)] : missing;
    (a[i + 7] ? jammed : idle).push([
      machines[k][0],
      x,
      y,
      a[399] >= 2 && k >= 5 && k <= 11 && a[i + 10]
        ? "Construction · deliver plate"
        : darkCell(i, k)
          ? "No power"
          : (a[i + 7] ? "Blocked · " : "Needs ") + items[item],
      x + ", " + y,
    ]);
  }
  let deposits = data.seed
    ? wrecks.map(([x, y, k], j) => [
        machines[k][0],
        x,
        y,
        a[399] === 1
          ? "Unlimited"
          : a[940 + j]
            ? a[940 + j] + " rich units"
            : a[399] >= 2
              ? "Depleted"
              : "Tailings",
        x + ", " + y,
      ])
    : [];
  let facilities =
    a[399] >= 2
      ? [
          ["Research lab", 2, -3, "Dedicated stock", "LAB"],
          ["Northwest port", -3, -3, "Shipping", "PORT"],
          ["Southeast port", 3, 3, "Shipping", "PORT"],
          [
            "East rail bridge",
            ...data.bridge,
            a[422] ? "Remote export port" : "Restore freight access",
            a[422] ? "PORT" : "Repair",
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
      ([name, x, y, info, badge], i) =>
        (i === 4 ? "<h4>Line checks</h4>" : "") +
        '<button class="list" data-dest="' +
        i +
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
    "Yard map · " + a[8] + "/4 restored",
    skyline(a, data, idx) +
      '<canvas id="overview" width="640" height="350"></canvas><small>Tap to travel · gold works sites · orange wire · green circuits</small><div id="rail"></div><h4>Restoration projects</h4>' +
      rows,
    "atlas",
  );
  let map = document.querySelector("#overview"),
    c = map.getContext("2d");
  c.fillStyle = "#142427";
  c.fillRect(0, 0, 640, 350);
  let span = 36;
  for (let i = 1024; i < a.length; i += 16)
    if (a[i])
      span = Math.max(
        span,
        Math.abs((((i - 1024) / 16) % 128) - 64) + 4,
        Math.abs(Math.floor((i - 1024) / 2048) - 64) + 4,
      );
  let scale = 175 / span;
  c.translate(320, 175);
  c.scale(scale, scale);
  c.fillStyle = "#304345";
  c.fillRect(-62, -62, 125, 125);
  for (let x = -60; x <= 60; x += 5)
    for (let y = -60; y <= 60; y += 5) {
      c.fillStyle = "#65746d";
      c.fillRect(x, y, 0.35, 0.35);
    }
  c.fillStyle = "#48767b";
  for (let [x, y] of data.pits || []) c.fillRect(x - 0.5, y - 0.5, 1, 1);
  for (let [x, y, k] of wrecks) {
    c.fillStyle = k === 2 ? "#ffbe46" : k === 14 ? "#f28643" : "#76e7bc";
    c.beginPath();
    c.arc(x, y, 1.45, 0, Math.PI * 2);
    c.fill();
  }
  for (let i = 1024; i < a.length; i += 16)
    if (a[i]) {
      let x = (((i - 1024) / 16) % 128) - 64,
        y = Math.floor((i - 1024) / 2048) - 64;
      c.fillStyle =
        a[i] === 16
          ? "#ffbc49"
          : a[i + 7]
            ? "#ff715c"
            : a[i] === 1
              ? "#829594"
              : "#fff5dc";
      let size = a[i] === 16 ? 3 : a[i] === 1 ? 1 : 1.3;
      c.fillRect(x - size / 2, y - size / 2, size, size);
    }
  map.onclick = (e) => {
    let b = map.getBoundingClientRect();
    jump(
      (((e.clientX - b.left) / b.width) * 640 - 320) / scale,
      (((e.clientY - b.top) / b.height) * 350 - 175) / scale,
    );
  };
  document.querySelectorAll("[data-dest]").forEach(
    (b) =>
      (b.onclick = () => {
        let [, x, y] = destinations[b.dataset.dest];
        jump(x, y, true);
      }),
  );

  if (!rail.some((line) => line.length)) return;
  let background = document.createElement("canvas");
  background.width = 640;
  background.height = 350;
  background.getContext("2d").drawImage(map, 0, 0);
  return () => {
    c.save();
    c.resetTransform();
    c.drawImage(background, 0, 0);
    c.restore();
    document.querySelector("#rail").innerHTML = rail
      .map(([from, to], n) => {
        if (!from && !to) return "";
        let base = 800 + n * 24,
          mode = a[base + 1],
          time = a[base + 2];
        if (from && to) {
          let t = [
            0,
            1 - time / (a[base + 12] || 30),
            1,
            time / (a[base + 12] || 15),
          ][mode];
          c.save();
          c.strokeStyle = "#ffedab";
          c.setLineDash([1, 1]);
          c.lineWidth = 0.55;
          c.beginPath();
          c.moveTo(...from);
          c.lineTo(...to);
          c.stroke();
          c.translate(
            from[0] + (to[0] - from[0]) * t,
            from[1] + (to[1] - from[1]) * t,
          );
          c.rotate(Math.atan2(to[1] - from[1], to[0] - from[0]));
          c.fillStyle = "#ff963d";
          c.fillRect(-2, -1, 4, 2);
          c.fillStyle = "#ffeeb0";
          c.fillRect(0.5, -0.8, 1, 1.6);
          c.restore();
        }
        return (
          "<small>Line " +
          "ABCD"[n] +
          " · " +
          (!from
            ? "Needs dock"
            : !to
              ? "Needs terminal"
              : ["Loading", "In transit", "Unloading", "Returning"][mode]) +
          " · " +
          (a[base] - a[base + 3]) +
          " / 8</small>"
        );
      })
      .join("");
  };
}
