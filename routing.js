// A drag from a port routes through empty ground. Explicit belt mode is
// still available for editing existing conveyors or choosing a longer path.
const delta = [16, 2048, -16, -2048];
export function connect(a, start, direction, end, legal = () => true) {
  if (!end || end === start) return [];
  const previous = new Map([[start, 0]]),
    queue = [start];
  for (let n = 0; n < queue.length; n++) {
    let i = queue[n],
      heading = i === start ? direction : delta.indexOf(i - previous.get(i));
    const choices =
      i === start || a[i]
        ? [heading]
        : [heading, (heading + 1) % 4, (heading + 3) % 4];
    for (let d of choices) {
      let j = i + delta[d],
        pos = (j - 1024) / 16,
        x = pos % 128,
        y = Math.floor(pos / 128);
      if (x < 2 || x > 126 || y < 2 || y > 126 || previous.has(j) || !legal(j))
        continue;
      if (j === end) {
        let path = [j];
        while (i) {
          path.push(i);
          i = previous.get(i);
        }
        return path.reverse();
      }
      if (a[j] && (a[2] < 2 || a[j] !== 1 || a[j + 1] % 2 === d % 2)) continue;
      previous.set(j, i);
      queue.push(j);
    }
  }
  return [];
}
