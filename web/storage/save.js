// Snapshot the dynamic memory regions. Definitions come from the current build.
export function encode(yardState, cameraX, cameraY, tileSize) {
  const cells = [];
  for (let cellOffset = 1024; cellOffset < yardState.length; cellOffset += 16)
    if (yardState[cellOffset])
      cells.push([cellOffset, ...yardState.slice(cellOffset, cellOffset + 16)]);
  return {
    version: 1,
    ...(yardState[399] ? { rules: Array.from(yardState.slice(399, 432)) } : {}),
    reserves: Array.from(yardState.slice(940, 977)),
    cells,
    made: Array.from(yardState.slice(920, 936)),
    cars: Array.from(yardState.slice(800, 896)),
    head: Array.from(yardState.slice(0, 64)),
    cx: cameraX,
    cy: cameraY,
    z: tileSize,
  };
}
const unsignedWords = (values) =>
  Array.isArray(values) &&
  values.every(
    (word) => Number.isInteger(word) && word >= 0 && word <= 4294967295,
  );
export function validate(savedYard, data, scenario = 0) {
  const rejectSave = () => {
    throw Error("Invalid or incompatible yard");
  };
  const {
    head,
    cells,
    cars,
    cx: cameraX,
    cy: cameraY,
    z: tileSize,
  } = savedYard;
  if ((savedYard.seed ?? 0) !== (data.seed ?? 0)) rejectSave();
  if (
    savedYard.rules &&
    (!savedYard.seed ||
      !unsignedWords(savedYard.rules) ||
      savedYard.rules.length !== 33 ||
      savedYard.rules[0] < 1 ||
      savedYard.rules[0] > 3 ||
      savedYard.rules[1] >= 300)
  )
    rejectSave();
  if (savedYard.version !== undefined && savedYard.version !== 1) rejectSave();
  if (
    !unsignedWords(head) ||
    head.length !== 64 ||
    head[13] !== scenario ||
    head[2] > data.goals.length ||
    head[3] > head[36] ||
    head[7] > head[39] ||
    head[4] > head[40]
  )
    rejectSave();
  if (
    ![cameraX, cameraY, tileSize].every(Number.isFinite) ||
    Math.abs(cameraX) > 62 ||
    Math.abs(cameraY) > 62 ||
    tileSize < 10 ||
    tileSize > 120
  )
    rejectSave();
  if (!Array.isArray(cells) || cells.length > 15625) rejectSave();
  let occupiedCells = new Set(),
    bound = data.trials[scenario - 1]?.[1] ?? 62;
  if (
    savedYard.cleared !== undefined &&
    (!unsignedWords(savedYard.cleared) ||
      savedYard.cleared.length > 15625 ||
      (savedYard.cleared.length && !(savedYard.rules?.[0] >= 2)))
  )
    rejectSave();
  const cleared = new Set(savedYard.cleared);
  for (let record of cells) {
    if (
      savedYard.rules?.[0] !== 1 &&
      !cleared.has(record[0]) &&
      data.blocked?.has(record[0])
    )
      rejectSave();
    if (!unsignedWords(record) || record.length < 11 || record.length > 17)
      rejectSave();
    const [
      cellOffset,
      machineType,
      direction,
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
      verticalDirection,
      boost,
      config,
    ] = record;
    const x = (((cellOffset - 1024) / 16) % 128) - 64,
      y = Math.floor((cellOffset - 1024) / 2048) - 64;
    if (
      occupiedCells.has(cellOffset) ||
      cellOffset % 16 ||
      Math.abs(x) > bound ||
      Math.abs(y) > bound ||
      !data.machines[machineType] ||
      direction > 3
    )
      rejectSave();
    if (
      output >= data.items.length ||
      side >= data.items.length ||
      vertical >= data.items.length ||
      progress > 1000 ||
      clock > 5 ||
      block > 2 ||
      incoming > 3 ||
      verticalDirection > 3 ||
      boost > 1
    )
      rejectSave();
    if (
      machineType === 16 &&
      (scenario ||
        data.projects[direction]?.[1] !== x ||
        data.projects[direction]?.[2] !== y ||
        count > 4)
    )
      rejectSave();
    if ((machineType === 20 || machineType === 21) && !(config < 4))
      rejectSave();
    if (machineType === 18 && !(config > 0 && config < data.items.length))
      rejectSave();
    if (machineType === 12) {
      const pattern = data.patterns[config ?? 0];
      if (
        pattern === undefined ||
        (pattern && (!head[59] || scenario)) ||
        (record[11] ?? 0) >= (pattern.length || 2)
      )
        rejectSave();
    }
    occupiedCells.add(cellOffset);
  }
  if (
    savedYard.reserves &&
    (!unsignedWords(savedYard.reserves) || savedYard.reserves.length !== 37)
  )
    rejectSave();
  if (
    savedYard.made &&
    (!unsignedWords(savedYard.made) || savedYard.made.length !== 16)
  )
    rejectSave();
  if (cars) {
    if (!unsignedWords(cars) || cars.length !== 96) rejectSave();
    for (let carOffset = 0; carOffset < 96; carOffset += 24) {
      let [cargoCount, carMode, ticksRemaining, unloadIndex] = cars.slice(
        carOffset,
        carOffset + 4,
      );
      if (
        cargoCount > 8 ||
        unloadIndex > cargoCount ||
        carMode > 3 ||
        ticksRemaining > 40 ||
        ((carMode === 1 || carMode === 3) && !ticksRemaining) ||
        (carMode === 2 && unloadIndex === cargoCount) ||
        cars
          .slice(carOffset + 4, carOffset + 4 + cargoCount)
          .some((itemId) => !itemId || itemId >= data.items.length)
      )
        rejectSave();
    }
  }
  return savedYard;
}
export function decode(yardState, savedYard) {
  yardState.fill(0, 800, 896);
  yardState.fill(0, 1024);
  yardState.set(savedYard.head);
  yardState.fill(0, 399, 432);
  if (savedYard.rules) yardState.set(savedYard.rules, 399);
  if (savedYard.reserves) yardState.set(savedYard.reserves, 940);
  if (savedYard.made) yardState.set(savedYard.made, 920);
  if (savedYard.cars) yardState.set(savedYard.cars, 800);
  for (let [cellOffset, ...cellWords] of savedYard.cells)
    yardState.set(cellWords, cellOffset);
}
