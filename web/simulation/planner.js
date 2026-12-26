// First recipe for each item is the standard route. Paired outputs share cycles.
export function requirements(machineDefinitions, target, rate) {
  const rows = new Map(),
    cycles = new Map();
  function need(item, quantity) {
    if (!item || !quantity) return;
    const machineType = machineDefinitions.findIndex(
      (machineDefinition) =>
        machineDefinition &&
        (machineDefinition[3] === item || machineDefinition[4] === item),
    );
    if (machineType < 0) return;
    const row = rows.get(item) || { item, k: machineType, need: 0 };
    row.need += quantity;
    rows.set(item, row);
    const extra = row.need - (cycles.get(machineType) || 0);
    if (extra <= 0) return;
    cycles.set(machineType, row.need);
    need(machineDefinitions[machineType][1], extra);
    need(machineDefinitions[machineType][2], extra);
  }
  need(target, rate);
  return [...rows.values()];
}
export function diagnose(
  yardState,
  machineDefinitions,
  rows,
  dark,
  seams,
  needsConstructionKit = () => false,
) {
  const byItem = new Map(
    rows.map((requirement) => [
      requirement.item,
      {
        ...requirement,
        capacity: 0,
        count: 0,
        priority: -1,
        construction: false,
      },
    ]),
  );
  for (let cellOffset = 1024; cellOffset < yardState.length; cellOffset += 16) {
    const machineType = yardState[cellOffset],
      machineDefinition = machineDefinitions[machineType];
    if (!machineDefinition) continue;
    for (let slot = 3; slot <= 4; slot++) {
      const row = byItem.get(machineDefinition[slot]);
      if (!row) continue;
      const power = dark(cellOffset, machineType),
        spent =
          seams.has(cellOffset) &&
          !yardState[seams.get(cellOffset)] &&
          [2, 14, 15].includes(machineType),
        construction =
          needsConstructionKit(machineType) && yardState[cellOffset + 10] > 0;
      const blocked = yardState[cellOffset + 7],
        missing = construction
          ? 0
          : machineDefinition[1] &&
              yardState[cellOffset + 5] <
                (machineType === 19 && !yardState[93] ? 2 : 1)
            ? machineDefinition[1]
            : machineDefinition[2] && !yardState[cellOffset + 6]
              ? machineDefinition[2]
              : 0;
      row.count++;
      if (!power && !construction && !(yardState[399] >= 2 && spent))
        row.capacity +=
          600 /
          Math.ceil(
            ((yardState[132 + 10 * machineType] || machineDefinition[5]) *
              (spent ? 8 : 1)) /
              (1 + yardState[cellOffset + 14]),
          );
      const priority = power
        ? 4
        : blocked
          ? 3
          : construction
            ? 3
            : spent
              ? 2
              : missing
                ? 1
                : 0;
      if (priority > row.priority)
        Object.assign(row, {
          priority,
          index: cellOffset,
          missing,
          blocked: blocked ? yardState[cellOffset + 1 + blocked] : 0,
          construction: Boolean(construction),
        });
    }
  }
  return [...byItem.values()];
}
