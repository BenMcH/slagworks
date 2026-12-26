// V1 layout is part of the save format. Keep random draws independent of rendering.
export function generate(data, seed) {
  let state = seed;
  function roll(limit) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state / 4294967296) * limit);
  }
  const pits = [],
    blocked = new Set(),
    wrecks = [];
  // Leave continuous roads between blocks so no pocket is inaccessible.
  for (let x = -60; x <= 50; x += 10)
    for (let y = -60; y <= 50; y += 10) {
      let width = 2 + roll(6),
        height = 2 + roll(6),
        pitLeft = x + 1 + roll(9 - width),
        pitTop = y + 1 + roll(9 - height);
      for (let pitX = pitLeft; pitX < pitLeft + width; pitX++)
        for (let pitY = pitTop; pitY < pitTop + height; pitY++) {
          if (Math.max(Math.abs(pitX), Math.abs(pitY)) <= 3) continue;
          blocked.add(1024 + (64 + pitY) * 2048 + (64 + pitX) * 16);
          pits.push([pitX, pitY]);
        }
    }
  let side = roll(4);
  wrecks.push([[-2, 0, 2, 0][side], [0, -2, 0, 2][side], 2]);
  let placed = [...wrecks];
  function pick(minimumDistance, maximumDistance) {
    for (let attempt = 0; attempt < 5000; attempt++) {
      let x = roll(maximumDistance * 2 + 1) - maximumDistance,
        y = roll(maximumDistance * 2 + 1) - maximumDistance;
      if (
        Math.max(Math.abs(x), Math.abs(y)) < minimumDistance ||
        placed.some(
          ([siteX, siteY]) =>
            Math.max(Math.abs(x - siteX), Math.abs(y - siteY)) < 4,
        )
      )
        continue;
      let center = 1024 + (64 + y) * 2048 + (64 + x) * 16;
      if (
        [0, 16, -16, 2048, -2048].some((neighborDelta) =>
          blocked.has(center + neighborDelta),
        )
      )
        continue;
      placed.push([x, y]);
      return [x, y];
    }
    throw Error("No available site");
  }
  const projects = data.projects.map(
    ([name, , , stages, description], projectIndex) => [
      name,
      ...pick(8 + projectIndex * 6, 16 + projectIndex * 9),
      stages,
      description,
    ],
  );
  for (let depositIndex = 0; depositIndex < 36; depositIndex++)
    wrecks.push([
      ...pick(depositIndex < 4 ? 4 : 7, depositIndex < 4 ? 9 : 55),
      depositIndex % 4 === 1 ? 14 : depositIndex % 4 === 3 ? 15 : 2,
    ]);
  return { seed, projects, wrecks, pits, blocked, side };
}

// Apply the rules after loading the slot, leaving the Classic generator unchanged.
export function industrialTerrain(data, level, cleared) {
  const cellOffsetAt = (x, y) => 1024 + (64 + y) * 2048 + (64 + x) * 16;
  if (level === 3) {
    // Flood two rail cuts, keeping the starter area and site entrances accessible.
    for (const x of [-12, 12])
      for (let y = -62; y <= 62; y++) {
        if (
          y % 20 === 0 ||
          data.blocked.has(cellOffsetAt(x, y)) ||
          [
            ...data.wrecks,
            ...data.projects.map((project) => project.slice(1)),
          ].some(
            ([siteX, siteY]) => Math.abs(x - siteX) + Math.abs(y - siteY) <= 1,
          )
        )
          continue;
        data.blocked.add(cellOffsetAt(x, y));
        data.pits.push([x, y]);
      }
  }
  const sites = [
    ...data.wrecks,
    ...data.projects.map((project) => project.slice(1)),
  ];
  const y =
    Array.from(
      { length: 119 },
      (_, candidateIndex) =>
        (candidateIndex % 2 ? 1 : -1) * Math.ceil(candidateIndex / 2),
    ).find(
      (y) =>
        !sites.some(
          ([x, siteY]) => Math.abs(x - 12) + Math.abs(y - siteY) <= 1,
        ) &&
        !data.blocked.has(cellOffsetAt(13, y)) &&
        !data.blocked.has(cellOffsetAt(11, y)),
    ) ?? 0;
  data.bridge = [12, y];
  const bridgeOffset = cellOffsetAt(...data.bridge);
  if (!data.blocked.has(bridgeOffset)) {
    data.blocked.add(bridgeOffset);
    data.pits.push(data.bridge);
  }
  for (const cellOffset of cleared) data.blocked.delete(cellOffset);
  data.pits = data.pits.filter(([x, y]) => !cleared.has(cellOffsetAt(x, y)));
}
export function obstacle(seed, cellOffset) {
  const x = (((cellOffset - 1024) / 16) % 128) - 64,
    y = Math.floor((cellOffset - 1024) / 2048) - 64;
  if (Math.abs(x) === 12) return 0;
  return (Math.floor((x + 64) / 10) + 3 * Math.floor((y + 64) / 10) + seed) % 5;
}
