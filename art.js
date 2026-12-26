const ink = "#243335",
  dark = "#425051",
  steel = "#91a5a3",
  silver = "#dae2d4",
  gold = "#ffbc3e",
  orange = "#f47935",
  mint = "#51d8ac",
  cream = "#fff4ce";
let context;
function box(x, y, width, height, fillColor, radius = 2, lineWidth = 2) {
  context.beginPath();
  context.roundRect(x, y, width, height, radius);
  paint(fillColor, lineWidth);
}
function paint(fillColor, lineWidth) {
  context.fillStyle = fillColor;
  context.fill();
  if (lineWidth) {
    context.strokeStyle = ink;
    context.lineWidth = lineWidth;
    context.stroke();
  }
}
function dot(x, y, radius, fillColor, lineWidth = 2) {
  context.beginPath();
  context.arc(x, y, radius, 0, 7);
  paint(fillColor, lineWidth);
}
function poly(fillColor, ...coordinates) {
  context.beginPath();
  for (
    let segmentIndex = 0;
    segmentIndex < coordinates.length;
    segmentIndex += 2
  )
    context.lineTo(coordinates[segmentIndex], coordinates[segmentIndex + 1]);
  context.closePath();
  paint(fillColor, 1.8);
}
function spin(x, y, angle, drawShape) {
  context.save();
  context.translate(x, y);
  context.rotate(angle);
  drawShape();
  context.restore();
}
function gear(x, y, angle, fillColor = steel) {
  spin(x, y, angle, () => {
    for (let segmentIndex = 0; segmentIndex < 4; segmentIndex++)
      spin(0, 0, (segmentIndex * Math.PI) / 4, () =>
        box(-3, -11, 6, 22, fillColor, 1, 0),
      );
    dot(0, 0, 8, fillColor, 0);
    dot(0, 0, 4, ink, 0);
  });
}
function cargo(itemId) {
  if (itemId === 11) {
    poly("#633a46", -12, 6, -8, -7, 2, -10, 12, 4, 5, 10);
    dot(-3, -2, 4, orange);
  }
  if (itemId === 12) {
    box(-9, -10, 18, 20, "#ad69de", 4);
    box(-8, -3, 16, 6, cream);
  }
  if (itemId === 1) {
    dot(-3, 0, 8, "#b55c38");
    spin(3, -2, 0.6, () => box(-5, -7, 10, 15, steel));
    dot(-4, 3, 3, gold, 1);
  }
  if (itemId === 2) {
    poly(steel, -12, -1, -6, -9, 6, -10, 12, -2, 7, 8, -6, 9);
    poly(silver, -12, -1, -6, -9, 6, -10, 1, -2);
    poly(dark, 1, -2, 12, -2, 7, 8, -6, 9);
  }
  if (itemId === 4) {
    for (let plateOffset of [4, 0, -4]) {
      poly(
        "#e8e9d8",
        -10,
        plateOffset,
        4,
        plateOffset,
        10,
        plateOffset - 5,
        10,
        plateOffset,
        4,
        plateOffset + 5,
        -10,
        plateOffset + 5,
      );
      poly(
        "#fffbee",
        -10,
        plateOffset,
        -4,
        plateOffset - 5,
        10,
        plateOffset - 5,
        4,
        plateOffset,
      );
    }
  }
  if (itemId === 3) {
    box(-7, -7, 14, 16, "#4acde4", 4);
    box(-4, -10, 8, 4, silver);
    box(-5, -3, 10, 6, cream, 1, 0);
  }
  if (itemId === 9)
    for (let [x, y] of [
      [-5, 3],
      [0, -5],
      [5, 4],
    ])
      dot(x, y, 5, "#55cfea", 1.5);
  if (itemId === 5) {
    dot(0, 0, 10, orange);
    dot(0, 0, 6, gold, 1);
    dot(0, 0, 3, ink);
  }
  if (itemId === 6) {
    box(-10, -8, 20, 16, mint);
    box(-5, -4, 9, 8, ink);
    for (let segmentIndex of [-6, 0, 6]) box(segmentIndex, 5, 3, 3, gold, 0, 0);
  }
  if (itemId === 7) {
    box(5, -3, 9, 6, silver);
    box(-11, -8, 18, 16, orange, 4);
    for (let x of [-7, -2, 3]) box(x, -6, 2, 12, ink, 0, 0);
    box(-9, -11, 8, 4, gold);
  }
  if (itemId === 10) {
    box(-10, -7, 20, 16, "#af87ed", 3);
    dot(0, -2, 6, ink);
    spin(0, -2, -0.6, () => box(-13, -3, 26, 6, cream, 3, 1));
    dot(0, -2, 2, ink, 0);
  }
  if (itemId === 8) {
    box(-10, -9, 20, 18, silver, 4);
    box(-8, -5, 16, 9, ink);
    dot(-4, 0, 2, mint, 0);
    dot(4, 0, 2, mint, 0);
  }
}
function machine(machineType, animationFrame) {
  let color = [
    ,
    ,
    gold,
    "#4bbdac",
    orange,
    "#789fcb",
    "#59c7df",
    "#ec8854",
    "#7dbc72",
    "#e4ad49",
    "#ae94ca",
    silver,
    "#83cac9",
    steel,
    orange,
    mint,
    steel,
    gold,
    "#ba99f5",
    "#94bc79",
    "#75a7ce",
    silver,
    "#fa964d",
  ][machineType];
  // The footing follows the working mechanism, leaving ground between units.
  if ([6, 9, 19, 22].includes(machineType)) {
    dot(0, 2, 29, "#0003", 0);
    dot(0, 0, 28, dark, 3);
    dot(0, -3, 27, color, 2.5);
    for (let toothIndex = 0; toothIndex < 6; toothIndex++)
      spin(0, -3, (toothIndex * Math.PI) / 3, () => dot(0, 23, 1.8, ink, 0));
  } else if (machineType === 5 || machineType === 11) {
    for (let x of [-26, 14]) {
      box(x, -24, 12, 54, dark, 3, 3);
      box(x, -26, 12, 49, color, 3);
    }
    box(-29, -29, 58, 13, color, 3, 3);
    box(-29, 13, 58, 13, color, 3, 3);
    for (let x of [-22, 22]) for (let y of [-22, 19]) dot(x, y, 2, silver, 1);
  } else if (machineType === 2 || machineType === 3) {
    poly(dark, -29, -21, 29, -21, 24, 16, 16, 29, -16, 29, -24, 16);
    poly(color, -29, -27, 29, -27, 24, 9, 16, 23, -16, 23, -24, 9);
    box(-29, -28, 58, 7, color);
    box(-24, -27, 48, 2, cream, 0, 0);
    for (let x of [-21, 14]) box(x, 17, 7, 10, dark);
  } else if (machineType === 7 || machineType === 10) {
    box(-25, -14, 50, 39, dark, 6, 3);
    for (let x of [-11, 11]) {
      dot(x, 0, 18, dark);
      dot(x, -5, 18, color, 2.5);
    }
    box(-20, 9, 40, 12, color, 3);
  } else {
    box(-29, -24, 58, 55, "#0003", 9, 0);
    box(-28, -26, 56, 54, dark, 7, 3);
    box(-27, -29, 54, 52, color, 6, 2.5);
    box(-22, -26, 44, 3, "#ffffff66", 2, 0);
    for (let x of [-22, 22]) for (let y of [-23, 17]) dot(x, y, 1.6, ink, 0);
  }
  if (machineType === 22) {
    dot(0, -3, 21, dark);
    spin(0, -3, animationFrame, () => {
      for (let detailIndex = 0; detailIndex < 3; detailIndex++)
        spin(0, 0, (detailIndex * 2 * Math.PI) / 3, () =>
          poly(cream, -3, 0, -5, -11, 0, -26, 4, -9, 3, 0),
        );
    });
    dot(0, -3, 5, gold);
  } else if (machineType === 23) {
    box(-19, -20, 38, 32, ink);
    poly(orange, -10, 5, -12, -8, -6, -4, 0, -18, 10, -5, 9, 6, 0, 10);
    dot(0, 3, 5 + Math.sin(animationFrame), gold, 0);
  } else if (machineType === 2) {
    poly(ink, -21, -18, 21, -18, 16, 11, -16, 11);
    gear(-10, -5, animationFrame, steel);
    gear(10, -5, -animationFrame, silver);
    for (let x = -15; x < 18; x += 8)
      spin(x, 14, 0.4, () => box(-2, 9 * -0.5, 4, 9, ink, 0, 0));
  } else if (machineType === 3) {
    box(-19, -20, 38, 32, ink, 5);
    for (let x of [-10, 10]) {
      for (let y = -16; y < 10; y += 7) box(x - 7, y, 14, 5, steel, 2, 0);
      spin(x, -4 + Math.sin(animationFrame) * 4, 0, () => {
        context.scale(0.75, 0.75);
        cargo(x < 0 ? 2 : 3);
      });
    }
    box(-14, 14, 28, 5, dark);
    box(-11, 15, 9, 2, mint, 0, 0);
  } else if (machineType === 4) {
    box(-20, -20, 40, 34, "#9b4e31", 3);
    for (let x of [-14, -5, 4, 13]) box(x - 2, -17, 5, 28, orange, 1, 0);
    box(-13, -14, 26, 22, cream, 3);
    poly(ink, -9, -4, 0, -11, 9, -4, 4, -4, 4, 4, -4, 4, -4, -4);
    box(-14, 16, 28, 4, ink);
  } else if (machineType === 14 || machineType === 15) {
    box(-20, -20, 40, 33, ink);
    wreck(context, machineType);
    spin(0, -4, animationFrame, () => {
      box(-18, -3, 36, 6, gold);
      dot(0, 0, 6, silver);
    });
  } else if (machineType === 6) {
    box(-19, -19, 38, 32, ink, 5);
    for (let segmentIndex = -1; segmentIndex <= 1; segmentIndex++)
      spin(
        segmentIndex * 11,
        -3,
        animationFrame * (segmentIndex === 0 ? 1 : -1),
        () => {
          box(-4, -13, 8, 26, silver);
          dot(0, 0, 3, steel);
        },
      );
  } else if (machineType === 7) {
    for (let x of [-10, 10])
      spin(x, -4, animationFrame, () => {
        dot(0, 0, 12, ink);
        dot(0, 0, 10, orange);
        dot(0, 0, 7, gold);
        box(-2, -6, 4, 12, ink);
      });
    box(-16, 11, 32, 4, cream);
  } else if (machineType === 8) {
    box(-19, -19, 38, 32, ink);
    for (let x of [-14, -5, 4, 13]) box(x, -15, 3, 24, mint, 0, 0);
    box(-17, -5 + Math.sin(animationFrame) * 10, 34, 4, cream, 1, 0);
  } else if (machineType === 9) {
    dot(0, -3, 20, ink);
    for (let detailIndex = 0; detailIndex < 8; detailIndex++)
      spin(0, -3, (detailIndex * Math.PI) / 4, () =>
        box(-4, -19, 8, 10, orange, 2, 1),
      );
    spin(0, -3, animationFrame, () => {
      dot(0, 0, 10, steel);
      box(-3, -10, 6, 20, cream);
      dot(0, 0, 4, ink);
    });
  } else if (machineType === 10) {
    for (let x of [-11, 11]) {
      dot(x, -5, 13, ink);
      gear(x, -5, x < 0 ? animationFrame : -animationFrame, silver);
    }
    spin(0, 6, Math.sin(animationFrame) * 0.45, () => {
      box(-19, -4, 38, 8, cream, 4);
      dot(0, 0, 6, "#b69be5");
    });
  } else if (machineType === 11) {
    box(-19, -19, 38, 31, ink);
    cargo(8);
    for (let x of [-15, 15])
      spin(x, -14, Math.sin(animationFrame) * 0.4, () => {
        box(-4, -3, 8, 21, gold);
        dot(0, 0, 4, silver);
      });
  } else if (machineType === 20 || machineType === 21) {
    box(-21, -23, 42, 42, ink);
    box(-16, -15, 32, 14, machineType === 20 ? orange : mint);
    for (let x of [-12, -4, 4, 12]) box(x, -13, 2, 10, dark, 0, 0);
  } else if (machineType === 19) {
    dot(0, -4, 19, ink);
    gear(0, -4, animationFrame, mint);
  } else if (machineType === 18) {
    box(-20, -19, 40, 33, ink);
    poly(mint, -15, -14, 15, -14, 4, 0, 4, 10, -4, 10, -4, 0);
  } else if (machineType === 12 || machineType === 17) {
    box(-18, -19, 36, 33, ink);
    poly(gold, -12, -7, 2, -7, 2, -13, 14, -4, 2, 5, 2, 0, -12, 0);
    box(-8, -3, 6, 14, mint, 1, 0);
  } else if (machineType === 5) {
    box(-19, -21, 38, 35, ink);
    for (let x of [-15, 10]) box(x, -17, 5, 28, silver, 0, 0);
    box(-8, -20, 16, 14 + 6 * Math.sin(animationFrame), steel);
    box(-17, -10 + 6 * Math.sin(animationFrame), 34, 8, gold);
    box(-16, 7, 32, 6, silver);
    box(-13, 16, 26, 3, ink);
  } else {
    dot(0, -4, 19, ink);
    gear(0, -4, animationFrame, steel);
    spin(0, -4, 0, () => cargo([, , , , , , 9, 5, 6, 7, 10, 8][machineType]));
  }
}
const cache = new Map();
export function sprite(renderContext, spriteId, x, y, size, frame = 0) {
  let key = spriteId * 100 + frame;
  if (!cache.has(key)) {
    let surface = document.createElement("canvas");
    surface.width = surface.height = 192;
    context = surface.getContext("2d");
    context.scale(3, 3);
    context.translate(32, 32);
    context.lineJoin = "round";
    if (spriteId < 0) cargo(-spriteId);
    else if (spriteId === 1) {
      box(-31, -19, 62, 38, dark);
      for (let segmentIndex = -24; segmentIndex < 30; segmentIndex += 12)
        box(segmentIndex, -14, 7, 28, steel);
      poly(gold, -7, -11, 9, 0, -7, 11, -7, 5, 0, 0, -7, -5);
    } else machine(spriteId, (frame * Math.PI) / 8);
    cache.set(key, surface);
  }
  renderContext.drawImage(
    cache.get(key),
    x - size / 2,
    y - size / 2,
    size,
    size,
  );
}
export function ground(renderContext, x, y, tileSeed) {
  context = renderContext;
  let seed = Math.abs(Math.sin(tileSeed * 449.17) * 10000) % 1;
  box(x - 32, y - 32, 64, 64, seed < 0.25 ? "#d6ceae" : "#dad2b4", 0, 0);
  context.strokeStyle = "#bfb99e";
  context.lineWidth = 0.8;
  context.strokeRect(x - 32, y - 32, 64, 64);
  dot(x - 32, y - 32, 1.3, "#a9a48d", 0);
  for (let segmentIndex = 1; segmentIndex < 5; segmentIndex++)
    dot(
      x + (((seed * segmentIndex * 13) % 1) - 0.5) * 57,
      y + (((seed * segmentIndex * 53) % 1) - 0.5) * 57,
      segmentIndex * 0.48,
      "#a99d784d",
      0,
    );
  if (seed < 0.018)
    spin(x, y, seed * 125, () => {
      box(-19, -11, 38, 22, "#ae966c55", 6, 0);
      for (let dy of [-12, 7])
        for (let dx of [-14, 7]) box(dx, dy, 8, 5, "#847f69", 2, 0);
      box(-20, -9, 39, 18, "#ad7754", 4, 0);
      box(-15, -7, 22, 14, "#807d69", 2, 0);
      box(-10, -8, 11, 16, "#bd9266", 2, 0);
      box(10, -7, 8, 14, "#c5905e", 1, 0);
      dot(-8, 3, 2, "#92603b", 0);
    });
  else if (seed < 0.036)
    spin(x, y, seed * 128, () => {
      for (let segmentIndex = -1; segmentIndex <= 1; segmentIndex++)
        box(
          -14,
          segmentIndex * 7 - 2,
          25,
          5,
          segmentIndex === 1 ? "#ba8e69" : "#99947a",
          2,
          0,
        );
      box(-8, -11, 3, 22, "#7b7866", 0, 0);
      box(6, -11, 3, 22, "#7b7866", 0, 0);
    });
  else if (seed < 0.064)
    spin(x, y, seed * 66, () => {
      dot(0, 0, 14, "#baac855e", 0);
      dot(-5, 2, 8, "#787762", 0);
      dot(-5, 2, 4, "#c3b48c", 0);
      box(2, -8, 5, 20, "#b17950", 1, 0);
      box(8, -6, 4, 13, "#94876a", 1, 0);
    });
  if (seed > 0.93)
    for (let segmentIndex = -2; segmentIndex < 3; segmentIndex++)
      spin(x + segmentIndex * 3, y, segmentIndex * 0.42, () =>
        box(-1, -6, 3, 8 + segmentIndex, "#989b65", 2, 0),
      );
}
const tracks = new Map();
export function belt(renderContext, angle, from, progress, x = 0, y = 0) {
  const phase = Math.floor(progress * 12),
    key =
      Math.round((angle * 2) / Math.PI) * 48 +
      Math.round((from * 2) / Math.PI) * 12 +
      phase;
  if (!tracks.has(key)) {
    let surface = document.createElement("canvas");
    surface.width = surface.height = 132;
    context = surface.getContext("2d");
    context.scale(2, 2);
    context.translate(33, 33);
    paintTrack(angle, from, phase / 12);
    tracks.set(key, surface);
  }
  renderContext.drawImage(tracks.get(key), x - 33, y - 33, 66, 66);
}
function paintTrack(angle, from, progress) {
  for (let [strokeWidth, color] of [
    [39, ink],
    [34, steel],
    [27, dark],
  ]) {
    context.strokeStyle = color;
    context.lineWidth = strokeWidth;
    context.lineJoin = "round";
    context.beginPath();
    context.moveTo(-Math.cos(from) * 33, -Math.sin(from) * 33);
    context.lineTo(0, 0);
    context.lineTo(Math.cos(angle) * 33, Math.sin(angle) * 33);
    context.stroke();
  }
  for (let detailIndex = 0; detailIndex < 4; detailIndex++) {
    let chevronOffset = (detailIndex + progress) * 16 - 32;
    spin(0, 0, chevronOffset < 0 ? from : angle, () =>
      box(chevronOffset, -12, 2, 24, "#ffffff26", 0, 0),
    );
  }
  spin(0, 0, angle, () =>
    poly("#e2d8ae", -6, -9, 6, 0, -6, 9, -6, 4, 0, 0, -6, -4),
  );
}
export function arrow(renderContext, angle, color) {
  context = renderContext;
  spin(0, 0, angle, () => poly(color, 23, -8, 35, 0, 23, 8));
}
export function wreck(renderContext, wreckType) {
  context = renderContext;
  dot(0, 1, 28, "#a58d6566", 0);
  for (let fragmentIndex = 0; fragmentIndex < 5; fragmentIndex++)
    spin(
      Math.cos(fragmentIndex * 3) * 16,
      Math.sin(fragmentIndex * 4) * 14,
      fragmentIndex * 0.84,
      () => {
        if (wreckType === 14) {
          dot(0, 0, 10, "#ac603b");
          dot(0, 0, 7, orange, 1);
          dot(0, 0, 3, dark, 1);
        } else {
          box(-10, -8, 21, 16, "#657c72");
          box(-6, -5, 13, 10, "#5db191");
          box(-3, -2, 6, 5, ink);
        }
      },
    );
}
export function landmark(renderContext, id, stage) {
  context = renderContext;
  box(-31, -28, 62, 60, ink, 4);
  box(-29, -30, 58, 56, stage === 4 ? mint : gold, 4);
  box(-24, -25, 48, 46, dark, 2);
  for (let x = -20; x < 24; x += 10)
    spin(x, 23, 0.5, () => box(-2, -3, 5, 6, ink, 0, 0));
  if (id === 0) {
    for (let x of [-16, 10]) box(x, -17, 6, 30, steel);
    box(-22, -6, 44, 9, cream);
    box(-22, -12, 44, 5, orange);
  }
  if (id === 1) {
    box(-18, -12, 36, 25, orange);
    for (let x of [-15, 0]) {
      box(x, -21, 9, 15, silver);
      box(x, -18, 9, 5, orange, 0, 0);
      box(x, 0, 10, 9, gold);
    }
  }
  if (id === 2) {
    poly(silver, -21, 0, 21, 0, 13, 13, -13, 13);
    box(-14, -11, 22, 11, orange);
    box(-9, -19, 10, 8, cream);
    box(-19, 14, 38, 3, "#69d9fb", 0, 0);
  }
  if (id === 3) {
    for (let x of [-17, 5, -6]) {
      let y = x === -6 ? -23 : -11;
      box(x, y, 12, 38 + y * -0.1, "#75b4c5");
      for (let detailIndex = y + 4; detailIndex < 12; detailIndex += 6)
        box(x + 2, detailIndex, 8, 3, cream, 0, 0);
    }
  }
  for (let detailIndex = 0; detailIndex < 4; detailIndex++)
    dot(-15 + detailIndex * 10, 17, 4, detailIndex < stage ? mint : ink, 1);
}
