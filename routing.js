// A drag from a port routes through empty ground. Explicit belt mode is
// still available for editing existing conveyors or choosing a longer path.
const delta = [16, 2048, -16, -2048];
export function connect(yardState, start, direction, end, legal = () => true) {
  if (!end || end === start) return [];
  const previous = new Map([[start, 0]]),
    queue = [start];
  for (let queueIndex = 0; queueIndex < queue.length; queueIndex++) {
    let cellOffset = queue[queueIndex],
      heading =
        cellOffset === start
          ? direction
          : delta.indexOf(cellOffset - previous.get(cellOffset));
    const choices =
      cellOffset === start || yardState[cellOffset]
        ? [heading]
        : [heading, (heading + 1) % 4, (heading + 3) % 4];
    for (let nextDirection of choices) {
      let neighborOffset = cellOffset + delta[nextDirection],
        tileIndex = (neighborOffset - 1024) / 16,
        x = tileIndex % 128,
        y = Math.floor(tileIndex / 128);
      if (
        x < 2 ||
        x > 126 ||
        y < 2 ||
        y > 126 ||
        previous.has(neighborOffset) ||
        !legal(neighborOffset)
      )
        continue;
      if (neighborOffset === end) {
        let path = [neighborOffset];
        while (cellOffset) {
          path.push(cellOffset);
          cellOffset = previous.get(cellOffset);
        }
        return path.reverse();
      }
      if (
        yardState[neighborOffset] &&
        (yardState[2] < 2 ||
          yardState[neighborOffset] !== 1 ||
          yardState[neighborOffset + 1] % 2 === nextDirection % 2)
      )
        continue;
      previous.set(neighborOffset, cellOffset);
      queue.push(neighborOffset);
    }
  }
  return [];
}

// Keep both ends and all deliberate turns. Only bend a straight segment
// if a one-tile shoulder is entirely free and outside the drawn stroke.
export function detour(yardState, stroke, legal) {
  const taken = new Set(stroke),
    result = [];
  for (let strokeIndex = 0; strokeIndex < stroke.length; strokeIndex++) {
    const cellOffset = stroke[strokeIndex],
      step = cellOffset - stroke[strokeIndex - 1];
    if (
      strokeIndex > 0 &&
      strokeIndex + 1 < stroke.length &&
      ((yardState[cellOffset] > 1 && yardState[cellOffset] !== 13) ||
        !legal(cellOffset)) &&
      !yardState[stroke[strokeIndex - 1]]
    ) {
      let end = strokeIndex + 1;
      while (
        end < stroke.length &&
        stroke[end] - stroke[end - 1] === step &&
        (yardState[stroke[end]] > 1 || !legal(stroke[end]))
      )
        end++;
      if (
        end < stroke.length &&
        stroke[end] - stroke[end - 1] === step &&
        !yardState[stroke[end]] &&
        legal(stroke[end])
      ) {
        const side = Math.abs(step) === 16 ? 2048 : 16;
        let found = false;
        for (const sideOffset of [side, -side]) {
          const bend = stroke
            .slice(strokeIndex - 1, end + 1)
            .map((strokeCell) => strokeCell + sideOffset);
          if (
            bend.every(
              (bypassCell) =>
                legal(bypassCell) &&
                !yardState[bypassCell] &&
                !taken.has(bypassCell),
            )
          ) {
            for (const bypassCell of bend) {
              result.push(bypassCell);
              taken.add(bypassCell);
            }
            strokeIndex = end - 1;
            found = true;
            break;
          }
        }
        if (found) continue;
      }
    }
    result.push(cellOffset);
  }
  return result;
}
