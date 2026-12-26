// Snapshot the dynamic memory regions. Definitions come from the current build.
export function encode(a, cx, cy, z) {
  const cells = [];
  for (let i = 1024; i < a.length; i += 16)
    if (a[i]) cells.push([i, ...a.slice(i, i + 16)]);
  return {
    version: 1,
    ...(a[399] ? { rules: Array.from(a.slice(399, 432)) } : {}),
    reserves: Array.from(a.slice(940, 977)),
    cells,
    made: Array.from(a.slice(920, 936)),
    cars: Array.from(a.slice(800, 896)),
    head: Array.from(a.slice(0, 64)),
    cx,
    cy,
    z,
  };
}
const ints = (v) =>
  Array.isArray(v) &&
  v.every((n) => Number.isInteger(n) && n >= 0 && n <= 4294967295);
export function validate(s, data, scenario = 0) {
  const bad = () => {
    throw Error("Invalid or incompatible yard");
  };
  const { head, cells, cars, cx, cy, z } = s;
  if ((s.seed ?? 0) !== (data.seed ?? 0)) bad();
  if (
    s.rules &&
    (!s.seed ||
      !ints(s.rules) ||
      s.rules.length !== 33 ||
      s.rules[0] < 1 ||
      s.rules[0] > 3 ||
      s.rules[1] >= 300)
  )
    bad();
  if (s.version !== undefined && s.version !== 1) bad();
  if (
    !ints(head) ||
    head.length !== 64 ||
    head[13] !== scenario ||
    head[2] > data.goals.length ||
    head[3] > head[36] ||
    head[7] > head[39] ||
    head[4] > head[40]
  )
    bad();
  if (
    ![cx, cy, z].every(Number.isFinite) ||
    Math.abs(cx) > 62 ||
    Math.abs(cy) > 62 ||
    z < 10 ||
    z > 120
  )
    bad();
  if (!Array.isArray(cells) || cells.length > 15625) bad();
  let used = new Set(),
    bound = data.trials[scenario - 1]?.[1] ?? 62;
  if (
    s.cleared !== undefined &&
    (!ints(s.cleared) ||
      s.cleared.length > 15625 ||
      (s.cleared.length && !(s.rules?.[0] >= 2)))
  )
    bad();
  const cleared = new Set(s.cleared);
  for (let record of cells) {
    if (
      s.rules?.[0] !== 1 &&
      !cleared.has(record[0]) &&
      data.blocked?.has(record[0])
    )
      bad();
    if (!ints(record) || record.length < 11 || record.length > 17) bad();
    const [
      i,
      k,
      d,
      output,
      side,
      progress,
      ,
      ,
      block,
      count,
      incoming,
      ,
      vertical,
      clock,
      vd,
      boost,
      config,
    ] = record;
    const x = (((i - 1024) / 16) % 128) - 64,
      y = Math.floor((i - 1024) / 2048) - 64;
    if (
      used.has(i) ||
      i % 16 ||
      Math.abs(x) > bound ||
      Math.abs(y) > bound ||
      !data.machines[k] ||
      d > 3
    )
      bad();
    if (
      output >= data.items.length ||
      side >= data.items.length ||
      vertical >= data.items.length ||
      progress > 1000 ||
      clock > 5 ||
      block > 2 ||
      incoming > 3 ||
      vd > 3 ||
      boost > 1
    )
      bad();
    if (
      k === 16 &&
      (scenario ||
        data.projects[d]?.[1] !== x ||
        data.projects[d]?.[2] !== y ||
        count > 4)
    )
      bad();
    if ((k === 20 || k === 21) && !(config < 4)) bad();
    if (k === 18 && !(config > 0 && config < data.items.length)) bad();
    if (k === 12) {
      const seq = data.patterns[config ?? 0];
      if (
        seq === undefined ||
        (seq && (!head[59] || scenario)) ||
        (record[11] ?? 0) >= (seq.length || 2)
      )
        bad();
    }
    used.add(i);
  }
  if (s.reserves && (!ints(s.reserves) || s.reserves.length !== 37)) bad();
  if (s.made && (!ints(s.made) || s.made.length !== 16)) bad();
  if (cars) {
    if (!ints(cars) || cars.length !== 96) bad();
    for (let i = 0; i < 96; i += 24) {
      let [size, mode, time, head] = cars.slice(i, i + 4);
      if (
        size > 8 ||
        head > size ||
        mode > 3 ||
        time > 40 ||
        ((mode === 1 || mode === 3) && !time) ||
        (mode === 2 && head === size) ||
        cars
          .slice(i + 4, i + 4 + size)
          .some((n) => !n || n >= data.items.length)
      )
        bad();
    }
  }
  return s;
}
export function decode(a, s) {
  a.fill(0, 800, 896);
  a.fill(0, 1024);
  a.set(s.head);
  a.fill(0, 399, 432);
  if (s.rules) a.set(s.rules, 399);
  if (s.reserves) a.set(s.reserves, 940);
  if (s.made) a.set(s.made, 920);
  if (s.cars) a.set(s.cars, 800);
  for (let [i, ...v] of s.cells) a.set(v, i);
}
