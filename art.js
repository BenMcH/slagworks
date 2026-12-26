const ink = "#243335",
  dark = "#425051",
  steel = "#91a5a3",
  silver = "#dae2d4",
  gold = "#ffbc3e",
  orange = "#f47935",
  mint = "#51d8ac",
  cream = "#fff4ce";
let c;
function box(x, y, w, h, f, r = 2, l = 2) {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  paint(f, l);
}
function paint(f, l) {
  c.fillStyle = f;
  c.fill();
  if (l) {
    c.strokeStyle = ink;
    c.lineWidth = l;
    c.stroke();
  }
}
function dot(x, y, r, f, l = 2) {
  c.beginPath();
  c.arc(x, y, r, 0, 7);
  paint(f, l);
}
function poly(f, ...p) {
  c.beginPath();
  for (let i = 0; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
  c.closePath();
  paint(f, 1.8);
}
function spin(x, y, t, fn) {
  c.save();
  c.translate(x, y);
  c.rotate(t);
  fn();
  c.restore();
}
function gear(x, y, t, f = steel) {
  spin(x, y, t, () => {
    for (let i = 0; i < 4; i++)
      spin(0, 0, (i * Math.PI) / 4, () => box(-3, -11, 6, 22, f, 1, 0));
    dot(0, 0, 8, f, 0);
    dot(0, 0, 4, ink, 0);
  });
}
function cargo(k) {
  if (k === 11) {
    poly("#633a46", -12, 6, -8, -7, 2, -10, 12, 4, 5, 10);
    dot(-3, -2, 4, orange);
  }
  if (k === 12) {
    box(-9, -10, 18, 20, "#ad69de", 4);
    box(-8, -3, 16, 6, cream);
  }
  if (k === 1) {
    dot(-3, 0, 8, "#b55c38");
    spin(3, -2, 0.6, () => box(-5, -7, 10, 15, steel));
    dot(-4, 3, 3, gold, 1);
  }
  if (k === 2) {
    poly(steel, -12, -1, -6, -9, 6, -10, 12, -2, 7, 8, -6, 9);
    poly(silver, -12, -1, -6, -9, 6, -10, 1, -2);
    poly(dark, 1, -2, 12, -2, 7, 8, -6, 9);
  }
  if (k === 4) {
    for (let h of [4, 0, -4]) {
      poly("#e8e9d8", -10, h, 4, h, 10, h - 5, 10, h, 4, h + 5, -10, h + 5);
      poly("#fffbee", -10, h, -4, h - 5, 10, h - 5, 4, h);
    }
  }
  if (k === 3) {
    box(-7, -7, 14, 16, "#4acde4", 4);
    box(-4, -10, 8, 4, silver);
    box(-5, -3, 10, 6, cream, 1, 0);
  }
  if (k === 9)
    for (let [x, y] of [
      [-5, 3],
      [0, -5],
      [5, 4],
    ])
      dot(x, y, 5, "#55cfea", 1.5);
  if (k === 5) {
    dot(0, 0, 10, orange);
    dot(0, 0, 6, gold, 1);
    dot(0, 0, 3, ink);
  }
  if (k === 6) {
    box(-10, -8, 20, 16, mint);
    box(-5, -4, 9, 8, ink);
    for (let i of [-6, 0, 6]) box(i, 5, 3, 3, gold, 0, 0);
  }
  if (k === 7) {
    box(5, -3, 9, 6, silver);
    box(-11, -8, 18, 16, orange, 4);
    for (let x of [-7, -2, 3]) box(x, -6, 2, 12, ink, 0, 0);
    box(-9, -11, 8, 4, gold);
  }
  if (k === 10) {
    box(-10, -7, 20, 16, "#af87ed", 3);
    dot(0, -2, 6, ink);
    spin(0, -2, -0.6, () => box(-13, -3, 26, 6, cream, 3, 1));
    dot(0, -2, 2, ink, 0);
  }
  if (k === 8) {
    box(-10, -9, 20, 18, silver, 4);
    box(-8, -5, 16, 9, ink);
    dot(-4, 0, 2, mint, 0);
    dot(4, 0, 2, mint, 0);
  }
}
function machine(k, t) {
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
  ][k];
  // The footing follows the working mechanism, leaving ground between units.
  if ([6, 9, 19, 22].includes(k)) {
    dot(0, 2, 29, "#0003", 0);
    dot(0, 0, 28, dark, 3);
    dot(0, -3, 27, color, 2.5);
    for (let a = 0; a < 6; a++)
      spin(0, -3, (a * Math.PI) / 3, () => dot(0, 23, 1.8, ink, 0));
  } else if (k === 5 || k === 11) {
    for (let x of [-26, 14]) {
      box(x, -24, 12, 54, dark, 3, 3);
      box(x, -26, 12, 49, color, 3);
    }
    box(-29, -29, 58, 13, color, 3, 3);
    box(-29, 13, 58, 13, color, 3, 3);
    for (let x of [-22, 22]) for (let y of [-22, 19]) dot(x, y, 2, silver, 1);
  } else if (k === 2 || k === 3) {
    poly(dark, -29, -21, 29, -21, 24, 16, 16, 29, -16, 29, -24, 16);
    poly(color, -29, -27, 29, -27, 24, 9, 16, 23, -16, 23, -24, 9);
    box(-29, -28, 58, 7, color);
    box(-24, -27, 48, 2, cream, 0, 0);
    for (let x of [-21, 14]) box(x, 17, 7, 10, dark);
  } else if (k === 7 || k === 10) {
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
  if (k === 22) {
    dot(0, -3, 21, dark);
    spin(0, -3, t, () => {
      for (let j = 0; j < 3; j++)
        spin(0, 0, (j * 2 * Math.PI) / 3, () =>
          poly(cream, -3, 0, -5, -11, 0, -26, 4, -9, 3, 0),
        );
    });
    dot(0, -3, 5, gold);
  } else if (k === 23) {
    box(-19, -20, 38, 32, ink);
    poly(orange, -10, 5, -12, -8, -6, -4, 0, -18, 10, -5, 9, 6, 0, 10);
    dot(0, 3, 5 + Math.sin(t), gold, 0);
  } else if (k === 2) {
    poly(ink, -21, -18, 21, -18, 16, 11, -16, 11);
    gear(-10, -5, t, steel);
    gear(10, -5, -t, silver);
    for (let x = -15; x < 18; x += 8)
      spin(x, 14, 0.4, () => box(-2, 9 * -0.5, 4, 9, ink, 0, 0));
  } else if (k === 3) {
    box(-19, -20, 38, 32, ink, 5);
    for (let x of [-10, 10]) {
      for (let y = -16; y < 10; y += 7) box(x - 7, y, 14, 5, steel, 2, 0);
      spin(x, -4 + Math.sin(t) * 4, 0, () => {
        c.scale(0.75, 0.75);
        cargo(x < 0 ? 2 : 3);
      });
    }
    box(-14, 14, 28, 5, dark);
    box(-11, 15, 9, 2, mint, 0, 0);
  } else if (k === 4) {
    box(-20, -20, 40, 34, "#9b4e31", 3);
    for (let x of [-14, -5, 4, 13]) box(x - 2, -17, 5, 28, orange, 1, 0);
    box(-13, -14, 26, 22, cream, 3);
    poly(ink, -9, -4, 0, -11, 9, -4, 4, -4, 4, 4, -4, 4, -4, -4);
    box(-14, 16, 28, 4, ink);
  } else if (k === 14 || k === 15) {
    box(-20, -20, 40, 33, ink);
    wreck(c, k);
    spin(0, -4, t, () => {
      box(-18, -3, 36, 6, gold);
      dot(0, 0, 6, silver);
    });
  } else if (k === 6) {
    box(-19, -19, 38, 32, ink, 5);
    for (let i = -1; i <= 1; i++)
      spin(i * 11, -3, t * (i === 0 ? 1 : -1), () => {
        box(-4, -13, 8, 26, silver);
        dot(0, 0, 3, steel);
      });
  } else if (k === 7) {
    for (let x of [-10, 10])
      spin(x, -4, t, () => {
        dot(0, 0, 12, ink);
        dot(0, 0, 10, orange);
        dot(0, 0, 7, gold);
        box(-2, -6, 4, 12, ink);
      });
    box(-16, 11, 32, 4, cream);
  } else if (k === 8) {
    box(-19, -19, 38, 32, ink);
    for (let x of [-14, -5, 4, 13]) box(x, -15, 3, 24, mint, 0, 0);
    box(-17, -5 + Math.sin(t) * 10, 34, 4, cream, 1, 0);
  } else if (k === 9) {
    dot(0, -3, 20, ink);
    for (let j = 0; j < 8; j++)
      spin(0, -3, (j * Math.PI) / 4, () => box(-4, -19, 8, 10, orange, 2, 1));
    spin(0, -3, t, () => {
      dot(0, 0, 10, steel);
      box(-3, -10, 6, 20, cream);
      dot(0, 0, 4, ink);
    });
  } else if (k === 10) {
    for (let x of [-11, 11]) {
      dot(x, -5, 13, ink);
      gear(x, -5, x < 0 ? t : -t, silver);
    }
    spin(0, 6, Math.sin(t) * 0.45, () => {
      box(-19, -4, 38, 8, cream, 4);
      dot(0, 0, 6, "#b69be5");
    });
  } else if (k === 11) {
    box(-19, -19, 38, 31, ink);
    cargo(8);
    for (let x of [-15, 15])
      spin(x, -14, Math.sin(t) * 0.4, () => {
        box(-4, -3, 8, 21, gold);
        dot(0, 0, 4, silver);
      });
  } else if (k === 20 || k === 21) {
    box(-21, -23, 42, 42, ink);
    box(-16, -15, 32, 14, k === 20 ? orange : mint);
    for (let x of [-12, -4, 4, 12]) box(x, -13, 2, 10, dark, 0, 0);
  } else if (k === 19) {
    dot(0, -4, 19, ink);
    gear(0, -4, t, mint);
  } else if (k === 18) {
    box(-20, -19, 40, 33, ink);
    poly(mint, -15, -14, 15, -14, 4, 0, 4, 10, -4, 10, -4, 0);
  } else if (k === 12 || k === 17) {
    box(-18, -19, 36, 33, ink);
    poly(gold, -12, -7, 2, -7, 2, -13, 14, -4, 2, 5, 2, 0, -12, 0);
    box(-8, -3, 6, 14, mint, 1, 0);
  } else if (k === 5) {
    box(-19, -21, 38, 35, ink);
    for (let x of [-15, 10]) box(x, -17, 5, 28, silver, 0, 0);
    box(-8, -20, 16, 14 + 6 * Math.sin(t), steel);
    box(-17, -10 + 6 * Math.sin(t), 34, 8, gold);
    box(-16, 7, 32, 6, silver);
    box(-13, 16, 26, 3, ink);
  } else {
    dot(0, -4, 19, ink);
    gear(0, -4, t, steel);
    spin(0, -4, 0, () => cargo([, , , , , , 9, 5, 6, 7, 10, 8][k]));
  }
}
const cache = new Map();
export function sprite(ctx, k, x, y, size, frame = 0) {
  let key = k * 100 + frame;
  if (!cache.has(key)) {
    let b = document.createElement("canvas");
    b.width = b.height = 192;
    c = b.getContext("2d");
    c.scale(3, 3);
    c.translate(32, 32);
    c.lineJoin = "round";
    if (k < 0) cargo(-k);
    else if (k === 1) {
      box(-31, -19, 62, 38, dark);
      for (let i = -24; i < 30; i += 12) box(i, -14, 7, 28, steel);
      poly(gold, -7, -11, 9, 0, -7, 11, -7, 5, 0, 0, -7, -5);
    } else machine(k, (frame * Math.PI) / 8);
    cache.set(key, b);
  }
  ctx.drawImage(cache.get(key), x - size / 2, y - size / 2, size, size);
}
export function ground(ctx, x, y, n) {
  c = ctx;
  let seed = Math.abs(Math.sin(n * 449.17) * 10000) % 1;
  box(x - 32, y - 32, 64, 64, seed < 0.25 ? "#d6ceae" : "#dad2b4", 0, 0);
  c.strokeStyle = "#bfb99e";
  c.lineWidth = 0.8;
  c.strokeRect(x - 32, y - 32, 64, 64);
  dot(x - 32, y - 32, 1.3, "#a9a48d", 0);
  for (let i = 1; i < 5; i++)
    dot(
      x + (((seed * i * 13) % 1) - 0.5) * 57,
      y + (((seed * i * 53) % 1) - 0.5) * 57,
      i * 0.48,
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
      for (let i = -1; i <= 1; i++)
        box(-14, i * 7 - 2, 25, 5, i === 1 ? "#ba8e69" : "#99947a", 2, 0);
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
    for (let i = -2; i < 3; i++)
      spin(x + i * 3, y, i * 0.42, () =>
        box(-1, -6, 3, 8 + i, "#989b65", 2, 0),
      );
}
const tracks = new Map();
export function belt(ctx, d, from, t, x = 0, y = 0) {
  const phase = Math.floor(t * 12),
    key =
      Math.round((d * 2) / Math.PI) * 48 +
      Math.round((from * 2) / Math.PI) * 12 +
      phase;
  if (!tracks.has(key)) {
    let b = document.createElement("canvas");
    b.width = b.height = 132;
    c = b.getContext("2d");
    c.scale(2, 2);
    c.translate(33, 33);
    paintTrack(d, from, phase / 12);
    tracks.set(key, b);
  }
  ctx.drawImage(tracks.get(key), x - 33, y - 33, 66, 66);
}
function paintTrack(d, from, t) {
  for (let [w, color] of [
    [39, ink],
    [34, steel],
    [27, dark],
  ]) {
    c.strokeStyle = color;
    c.lineWidth = w;
    c.lineJoin = "round";
    c.beginPath();
    c.moveTo(-Math.cos(from) * 33, -Math.sin(from) * 33);
    c.lineTo(0, 0);
    c.lineTo(Math.cos(d) * 33, Math.sin(d) * 33);
    c.stroke();
  }
  for (let j = 0; j < 4; j++) {
    let u = (j + t) * 16 - 32;
    spin(0, 0, u < 0 ? from : d, () => box(u, -12, 2, 24, "#ffffff26", 0, 0));
  }
  spin(0, 0, d, () =>
    poly("#e2d8ae", -6, -9, 6, 0, -6, 9, -6, 4, 0, 0, -6, -4),
  );
}
export function arrow(ctx, d, color) {
  c = ctx;
  spin(0, 0, d, () => poly(color, 23, -8, 35, 0, 23, 8));
}
export function wreck(ctx, k) {
  c = ctx;
  dot(0, 1, 28, "#a58d6566", 0);
  for (let n = 0; n < 5; n++)
    spin(Math.cos(n * 3) * 16, Math.sin(n * 4) * 14, n * 0.84, () => {
      if (k === 14) {
        dot(0, 0, 10, "#ac603b");
        dot(0, 0, 7, orange, 1);
        dot(0, 0, 3, dark, 1);
      } else {
        box(-10, -8, 21, 16, "#657c72");
        box(-6, -5, 13, 10, "#5db191");
        box(-3, -2, 6, 5, ink);
      }
    });
}
export function landmark(ctx, id, stage) {
  c = ctx;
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
      for (let j = y + 4; j < 12; j += 6) box(x + 2, j, 8, 3, cream, 0, 0);
    }
  }
  for (let j = 0; j < 4; j++)
    dot(-15 + j * 10, 17, 4, j < stage ? mint : ink, 1);
}
