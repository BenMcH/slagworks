// First recipe for each item is the standard route. Paired outputs share cycles.
export function requirements(M, target, rate) {
  const rows = new Map(),
    cycles = new Map();
  function need(item, n) {
    if (!item || !n) return;
    const k = M.findIndex((m) => m && (m[3] === item || m[4] === item));
    if (k < 0) return;
    const row = rows.get(item) || { item, k, need: 0 };
    row.need += n;
    rows.set(item, row);
    const extra = row.need - (cycles.get(k) || 0);
    if (extra <= 0) return;
    cycles.set(k, row.need);
    need(M[k][1], extra);
    need(M[k][2], extra);
  }
  need(target, rate);
  return [...rows.values()];
}
export function diagnose(a, M, rows, dark, seams) {
  const byItem = new Map(
    rows.map((r) => [r.item, { ...r, capacity: 0, count: 0, priority: -1 }]),
  );
  for (let i = 1024; i < a.length; i += 16) {
    const k = a[i],
      m = M[k];
    if (!m) continue;
    for (let slot = 3; slot <= 4; slot++) {
      const row = byItem.get(m[slot]);
      if (!row) continue;
      const power = dark(i, k),
        spent = seams.has(i) && !a[seams.get(i)] && [2, 14, 15].includes(k);
      const blocked = a[i + 7],
        missing =
          m[1] && a[i + 5] < (k === 19 && !a[93] ? 2 : 1)
            ? m[1]
            : m[2] && !a[i + 6]
              ? m[2]
              : 0;
      row.count++;
      if (
        !power &&
        !(a[399] >= 2 && (spent || (k >= 5 && k <= 11 && a[i + 10])))
      )
        row.capacity +=
          600 /
          Math.ceil(
            ((a[132 + 10 * k] || m[5]) * (spent ? 8 : 1)) / (1 + a[i + 14]),
          );
      const priority = power ? 4 : blocked ? 3 : spent ? 2 : missing ? 1 : 0;
      if (priority > row.priority)
        Object.assign(row, {
          priority,
          index: i,
          missing,
          blocked: blocked ? a[i + 1 + blocked] : 0,
        });
    }
  }
  return [...byItem.values()];
}
