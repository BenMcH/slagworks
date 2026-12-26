// Mobile sprite contact-sheet smoke test. Draws machines 2-12 and cargo -1..-10
// with art.js on a white canvas, saves /tmp/slag-sprites.png, and checks that
// every sprite is non-blank and distinct and that working machines animate.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { readFileSync, statSync, writeFileSync } from "node:fs";

const MACHINES = [2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const CARGO = [-1, -2, -3, -4, -5, -6, -7, -8, -9, -10];
const FRAMES = [0, 1, 2, 3];
// Machine branches in art.js that take the frame time t.
const WORKING = [2, 3, 5, 6, 7, 8, 9, 10, 11];
const STATIC = [4, 12];

// Device-pixel thresholds for the 2x sheet (136x136 cells).
const MIN_INK = { machine: 8000, cargo: 800 };
const MIN_SPAN = { machine: 96, cargo: 28 };
const MIN_DIFF = 600; // between any two frame-0 sprites
const MIN_ANIM = 250; // between frame 0 and at least one later frame

const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
});
try {
  const p = await browser.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
  });
  const errors = [];
  p.on("pageerror", (e) => errors.push(e));
  await p.goto("http://localhost:8068/");
  await p.waitForSelector("nav button", { timeout: 3000 });

  const sheet = await p.evaluate(
    async ({ machines, cargo, frames }) => {
      const { sprite } = await import("./art.js");
      const SCALE = 2,
        W = 390,
        CELL = 68,
        GAP = 6,
        LEFT = 70,
        HEADER = 24,
        PAD = 3,
        ROW = CELL + PAD * 2 + 2,
        H = HEADER + (machines.length + cargo.length) * ROW + 6;
      const rows = [
        ...machines.map((k) => ({
          k,
          group: "machine",
          label: "machine " + k,
        })),
        ...cargo.map((k) => ({ k, group: "cargo", label: "cargo " + k })),
      ];
      const colX = (i) => LEFT + i * (CELL + GAP);
      const rowY = (r) => HEADER + r * ROW + PAD;

      // Separate canvas with a white backdrop; it is never attached to the page.
      const canvas = document.createElement("canvas");
      canvas.width = W * SCALE;
      canvas.height = H * SCALE;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.scale(SCALE, SCALE);
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, W, H);
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#243335";
      ctx.font = "600 11px system-ui, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText("frame", 6, HEADER / 2);
      ctx.font = "600 10px ui-monospace, Menlo, monospace";
      ctx.textAlign = "center";
      for (let f = 0; f < frames.length; f++)
        ctx.fillText(String(frames[f]), colX(f) + CELL / 2, HEADER / 2);

      for (let r = 0; r < rows.length; r++) {
        const { k, group, label } = rows[r],
          y = rowY(r);
        ctx.textAlign = "left";
        ctx.fillStyle = group === "machine" ? "#243335" : "#425051";
        ctx.font = "600 10px ui-monospace, Menlo, monospace";
        ctx.fillText(label, 6, y + CELL / 2);
        for (let f = 0; f < frames.length; f++) {
          const x = colX(f);
          // Hairline cell border, drawn before the sprite.
          ctx.strokeStyle = "#e2e2e2";
          ctx.lineWidth = 1;
          ctx.strokeRect(x + 0.5, y + 0.5, CELL - 1, CELL - 1);
          sprite(ctx, k, x + CELL / 2, y + CELL / 2, CELL, frames[f]);
        }
      }

      // Measure every cell from the flattened sheet (not from fresh canvases).
      const INSET = 4, // device pixels; keeps the hairline border out of the mask
        mw = CELL * SCALE - INSET * 2,
        mh = mw;
      const cellPixels = (r, f) =>
        ctx.getImageData(
          colX(f) * SCALE + INSET,
          rowY(r) * SCALE + INSET,
          mw,
          mh,
        ).data;
      const inked = (d, i) => d[i] < 246 || d[i + 1] < 246 || d[i + 2] < 246;
      const diff = (a, b) => {
        let n = 0;
        for (let i = 0; i < a.length; i += 4)
          if (
            Math.max(
              Math.abs(a[i] - b[i]),
              Math.abs(a[i + 1] - b[i + 1]),
              Math.abs(a[i + 2] - b[i + 2]),
            ) > 24
          )
            n++;
        return n;
      };

      const cells = rows.map((row, r) => {
        const framesPx = frames.map((_, f) => cellPixels(r, f));
        const base = framesPx[0];
        let ink = 0,
          x0 = mw,
          y0 = mh,
          x1 = -1,
          y1 = -1;
        const mask = new Uint8Array(mw * mh);
        for (let y = 0; y < mh; y++)
          for (let x = 0; x < mw; x++) {
            const i = (y * mw + x) * 4;
            if (!inked(base, i)) continue;
            ink++;
            mask[y * mw + x] = 1;
            if (x < x0) x0 = x;
            if (x > x1) x1 = x;
            if (y < y0) y0 = y;
            if (y > y1) y1 = y;
          }
        return {
          k: row.k,
          group: row.group,
          label: row.label,
          ink,
          bbox: x1 < 0 ? [0, 0, 0, 0] : [x0, y0, x1 - x0 + 1, y1 - y0 + 1],
          anim: framesPx.map((px, f) => (f ? diff(base, px) : 0)),
          base,
          mask,
        };
      });

      const pairs = [];
      for (let a = 0; a < cells.length; a++)
        for (let b = a + 1; b < cells.length; b++) {
          const A = cells[a],
            B = cells[b];
          let inter = 0,
            union = 0;
          for (let i = 0; i < A.mask.length; i++) {
            inter += A.mask[i] & B.mask[i];
            union += A.mask[i] | B.mask[i];
          }
          pairs.push({
            a: A.k,
            b: B.k,
            diff: diff(A.base, B.base),
            iou: union ? +(inter / union).toFixed(2) : 1,
          });
        }

      return {
        png: canvas.toDataURL("image/png"),
        size: [canvas.width, canvas.height],
        cells: cells.map(({ base, mask, ...rest }) => rest),
        pairs,
      };
    },
    { machines: MACHINES, cargo: CARGO, frames: FRAMES },
  );

  // Save the contact sheet.
  assert(sheet.png.startsWith("data:image/png;base64,"), "sheet is not a PNG");
  const png = Buffer.from(
    sheet.png.slice("data:image/png;base64,".length),
    "base64",
  );
  writeFileSync("/tmp/slag-sprites.png", png);
  assert.deepEqual(
    [...png.subarray(1, 4)],
    [0x50, 0x4e, 0x47],
    "PNG signature",
  );
  assert.equal(png.readUInt32BE(16), sheet.size[0], "PNG width matches canvas");
  assert.equal(
    png.readUInt32BE(20),
    sheet.size[1],
    "PNG height matches canvas",
  );
  assert(
    statSync("/tmp/slag-sprites.png").size > 20000,
    "saved sheet is suspiciously small",
  );
  assert(
    readFileSync("/tmp/slag-sprites.png").equals(png),
    "saved sheet differs",
  );

  // Every requested id is on the sheet, non-blank, and a real silhouette.
  const ids = (group) =>
    sheet.cells.filter((c) => c.group === group).map((c) => c.k);
  assert.deepEqual(ids("machine"), MACHINES);
  assert.deepEqual(ids("cargo"), CARGO);
  for (const c of sheet.cells) {
    assert(c.ink >= MIN_INK[c.group], `${c.label} is blank (ink=${c.ink})`);
    const [w, h] = [c.bbox[2], c.bbox[3]];
    assert(
      w >= MIN_SPAN[c.group] && h >= MIN_SPAN[c.group],
      `${c.label} silhouette is too small (${w}x${h})`,
    );
  }

  // Pairwise pixel differences on white: no two sprites may look the same.
  const tooClose = sheet.pairs.filter((pr) => pr.diff < MIN_DIFF);
  assert.equal(
    tooClose.length,
    0,
    "sprites not distinct: " +
      tooClose.map((pr) => `${pr.a}/${pr.b} diff=${pr.diff}`).join(", "),
  );

  // Working machines must change between frames; static art and cargo must not.
  for (const k of WORKING) {
    const c = sheet.cells.find((r) => r.k === k);
    assert(
      Math.max(...c.anim) >= MIN_ANIM,
      `machine ${k} does not animate (frame diffs ${c.anim.slice(1).join("/")})`,
    );
  }
  for (const k of STATIC) {
    const c = sheet.cells.find((r) => r.k === k);
    assert.equal(
      Math.max(...c.anim),
      0,
      `static machine ${k} changed between frames`,
    );
  }
  for (const k of CARGO) {
    const c = sheet.cells.find((r) => r.k === k);
    assert.equal(Math.max(...c.anim), 0, `cargo ${k} should not animate`);
  }
  assert.deepEqual(errors, []);

  const groupMin = (group, fn) =>
    Math.min(...sheet.cells.filter((c) => c.group === group).map(fn));
  const closest = [...sheet.pairs].sort((a, b) => a.diff - b.diff).slice(0, 5);
  console.log(
    JSON.stringify(
      {
        sheet: "/tmp/slag-sprites.png",
        bytes: png.length,
        pixels: sheet.size,
        sprites: sheet.cells.length,
        inkMin: {
          machine: groupMin("machine", (c) => c.ink),
          cargo: groupMin("cargo", (c) => c.ink),
        },
        spanMin: {
          machine: [
            groupMin("machine", (c) => c.bbox[2]),
            groupMin("machine", (c) => c.bbox[3]),
          ],
          cargo: [
            groupMin("cargo", (c) => c.bbox[2]),
            groupMin("cargo", (c) => c.bbox[3]),
          ],
        },
        minPairDiff: closest[0].diff,
        closestPairs: closest.map(
          (pr) => `${pr.a}/${pr.b}:${pr.diff}px, iou ${pr.iou}`,
        ),
        animation: Object.fromEntries(
          WORKING.map((k) => [
            k,
            sheet.cells.find((r) => r.k === k).anim.slice(1),
          ]),
        ),
      },
      null,
      1,
    ),
  );
} finally {
  await browser.close();
}
