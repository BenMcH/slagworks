export async function create(data, bytes) {
  const {
    instance: { exports: e },
  } = await WebAssembly.instantiate(bytes);
  e.__wasm_call_ctors?.();
  const n = 295936 + 5 * 16384,
    p = e.blood_alloc(n * 4, 16);
  if (!p) throw Error("Allocation failed");
  const memory = new Uint32Array(e.memory.buffer, p, n),
    a = memory.subarray(0, 263168);
  memory.fill(0);
  if (data.seed) {
    a[90] = 1;
    data.wrecks.forEach(([x, y], j) => {
      memory[279552 + (y + 64) * 128 + x + 64] = 940 + j;
      a[940 + j] = j === 0 ? 180 : 360 + ((data.seed + j * 107) % 480);
    });
  }
  a.set(data.values, 64);
  a.set(data.districts.flat(), 740);
  data.machines.forEach((m, i) => {
    if (m) a.set(m.slice(1, 6), 128 + i * 10);
  });
  data.goals.forEach((g, i) => a.set(g.slice(0, 2), 512 + i * 2));
  data.contracts.forEach((g, i) => a.set(g, 600 + i * 4));
  data.projects.forEach((g, i) => a.set(g[3].flat(), 700 + i * 8));
  data.projects.forEach(([, x, y], i) => {
    a[1012 + i] = 1024 + (64 + x) * 16 + (64 + y) * 2048;
  });
  a[1016] = data.machines[5][5];
  a[1017] = data.machines[7][5];
  data.patterns.forEach((seq, i) =>
    a.set(
      [seq.length, ...Array.from(seq, (ch) => Number(ch === "B"))],
      980 + i * 5,
    ),
  );
  data.tech.forEach(([, item, cost], i) => a.set([item, cost], 760 + i * 2));
  data.trials.forEach(([, , , u, v], i) => a.set([u, v], 780 + i * 2));
  return {
    a,
    receipts: memory.subarray(295936, 361472),
    power: memory.subarray(263168, 279552),
    refreshGrid: () => e.refresh_grid(p, n),
    research: (i) => e.research(p, n, i),
    step: () => e.tick(p, n),
  };
}
