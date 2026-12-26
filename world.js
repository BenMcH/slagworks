// V1 layout is part of the save format. Keep random draws independent of rendering.
export function generate(data, seed) {
  let state = seed;
  function roll(n) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state / 4294967296) * n);
  }
  const pits = [],
    blocked = new Set(),
    wrecks = [];
  // Leave continuous roads between blocks so no pocket is inaccessible.
  for (let x = -60; x <= 50; x += 10)
    for (let y = -60; y <= 50; y += 10) {
      let w = 2 + roll(6),
        h = 2 + roll(6),
        u = x + 1 + roll(9 - w),
        v = y + 1 + roll(9 - h);
      for (let i = u; i < u + w; i++)
        for (let j = v; j < v + h; j++) {
          if (Math.max(Math.abs(i), Math.abs(j)) <= 3) continue;
          blocked.add(1024 + (64 + j) * 2048 + (64 + i) * 16);
          pits.push([i, j]);
        }
    }
  let side = roll(4);
  wrecks.push([[-2, 0, 2, 0][side], [0, -2, 0, 2][side], 2]);
  let placed = [...wrecks];
  function pick(min, max) {
    for (let n = 0; n < 5000; n++) {
      let x = roll(max * 2 + 1) - max,
        y = roll(max * 2 + 1) - max;
      if (
        Math.max(Math.abs(x), Math.abs(y)) < min ||
        placed.some(([u, v]) => Math.max(Math.abs(x - u), Math.abs(y - v)) < 4)
      )
        continue;
      let center = 1024 + (64 + y) * 2048 + (64 + x) * 16;
      if ([0, 16, -16, 2048, -2048].some((d) => blocked.has(center + d)))
        continue;
      placed.push([x, y]);
      return [x, y];
    }
    throw Error("No available site");
  }
  const projects = data.projects.map(([name, , , stages, desc], j) => [
    name,
    ...pick(8 + j * 6, 16 + j * 9),
    stages,
    desc,
  ]);
  for (let n = 0; n < 36; n++)
    wrecks.push([
      ...pick(n < 4 ? 4 : 7, n < 4 ? 9 : 55),
      n % 4 === 1 ? 14 : n % 4 === 3 ? 15 : 2,
    ]);
  return { seed, projects, wrecks, pits, blocked, side };
}

// Apply the rules after loading the slot, leaving the Classic generator unchanged.
export function industrialTerrain(data, level, cleared) {
  const idx = (x, y) => 1024 + (64 + y) * 2048 + (64 + x) * 16;
  if (level === 3) {
    // Flood two rail cuts, keeping the starter area and site entrances accessible.
    for (const x of [-12, 12])
      for (let y = -62; y <= 62; y++) {
        if (
          y % 20 === 0 ||
          data.blocked.has(idx(x, y)) ||
          [...data.wrecks, ...data.projects.map((p) => p.slice(1))].some(
            ([u, v]) => Math.abs(x - u) + Math.abs(y - v) <= 1,
          )
        )
          continue;
        data.blocked.add(idx(x, y));
        data.pits.push([x, y]);
      }
  }
  const sites = [...data.wrecks, ...data.projects.map((p) => p.slice(1))];
  const y =
    Array.from(
      { length: 119 },
      (_, n) => (n % 2 ? 1 : -1) * Math.ceil(n / 2),
    ).find(
      (y) =>
        !sites.some(([x, v]) => Math.abs(x - 12) + Math.abs(y - v) <= 1) &&
        !data.blocked.has(idx(13, y)) &&
        !data.blocked.has(idx(11, y)),
    ) ?? 0;
  data.bridge = [12, y];
  const rail = idx(...data.bridge);
  if (!data.blocked.has(rail)) {
    data.blocked.add(rail);
    data.pits.push(data.bridge);
  }
  for (const i of cleared) data.blocked.delete(i);
  data.pits = data.pits.filter(([x, y]) => !cleared.has(idx(x, y)));
}
export function obstacle(seed, i) {
  const x = (((i - 1024) / 16) % 128) - 64,
    y = Math.floor((i - 1024) / 2048) - 64;
  if (Math.abs(x) === 12) return 0;
  return (Math.floor((x + 64) / 10) + 3 * Math.floor((y + 64) / 10) + seed) % 5;
}
