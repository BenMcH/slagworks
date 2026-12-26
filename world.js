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
