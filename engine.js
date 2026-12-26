export async function create(data, bytes) {
  const {
    instance: { exports: e },
  } = await WebAssembly.instantiate(bytes);
  e.__wasm_call_ctors?.();
  const n = 1024 + 128 * 128 * 16,
    p = e.blood_alloc(n * 4, 16);
  if (!p) throw Error("Allocation failed");
  const a = new Uint32Array(e.memory.buffer, p, n);
  a.fill(0);
  a.set(data.values, 64);
  data.machines.forEach((m, i) => {
    if (m) a.set(m.slice(1, 6), 128 + i * 10);
  });
  data.goals.forEach((g, i) => a.set(g.slice(0, 2), 512 + i * 2));
  data.contracts.forEach((g, i) => a.set(g, 600 + i * 4));
  data.projects.forEach((g, i) => a.set(g[3].flat(), 700 + i * 8));
  data.tech.forEach(([, item, cost], i) => a.set([item, cost], 760 + i * 2));
  data.trials.forEach(([, , , u, v], i) => a.set([u, v], 780 + i * 2));
  return { a, research: (i) => e.research(p, n, i), step: () => e.tick(p, n) };
}
