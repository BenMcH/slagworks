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
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
  });
  const errors = [];
  page.on("pageerror", (error) => errors.push(error));
  await page.goto("http://localhost:8068/");
  await page.waitForSelector("nav button", { timeout: 3000 });

  const sheet = await page.evaluate(
    async ({ machines, cargo, frames }) => {
      const { sprite } = await import("./render/art.js");
      const SCALE = 2,
        sheetWidth = 390,
        CELL = 68,
        GAP = 6,
        LEFT = 70,
        HEADER = 24,
        PAD = 3,
        ROW = CELL + PAD * 2 + 2,
        sheetHeight = HEADER + (machines.length + cargo.length) * ROW + 6;
      const rows = [
        ...machines.map((spriteId) => ({
          k: spriteId,
          group: "machine",
          label: "machine " + spriteId,
        })),
        ...cargo.map((spriteId) => ({
          k: spriteId,
          group: "cargo",
          label: "cargo " + spriteId,
        })),
      ];
      const colX = (columnIndex) => LEFT + columnIndex * (CELL + GAP);
      const rowY = (rowIndex) => HEADER + rowIndex * ROW + PAD;

      // Separate canvas with a white backdrop; it is never attached to the page.
      const canvas = document.createElement("canvas");
      canvas.width = sheetWidth * SCALE;
      canvas.height = sheetHeight * SCALE;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.scale(SCALE, SCALE);
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, sheetWidth, sheetHeight);
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#243335";
      ctx.font = "600 11px system-ui, sans-serif";
      ctx.textAlign = "left";
      ctx.fillText("frame", 6, HEADER / 2);
      ctx.font = "600 10px ui-monospace, Menlo, monospace";
      ctx.textAlign = "center";
      for (let frameIndex = 0; frameIndex < frames.length; frameIndex++)
        ctx.fillText(
          String(frames[frameIndex]),
          colX(frameIndex) + CELL / 2,
          HEADER / 2,
        );

      for (let rowIndex = 0; rowIndex < rows.length; rowIndex++) {
        const { k: spriteId, group, label } = rows[rowIndex],
          y = rowY(rowIndex);
        ctx.textAlign = "left";
        ctx.fillStyle = group === "machine" ? "#243335" : "#425051";
        ctx.font = "600 10px ui-monospace, Menlo, monospace";
        ctx.fillText(label, 6, y + CELL / 2);
        for (let frameIndex = 0; frameIndex < frames.length; frameIndex++) {
          const x = colX(frameIndex);
          // Hairline cell border, drawn before the sprite.
          ctx.strokeStyle = "#e2e2e2";
          ctx.lineWidth = 1;
          ctx.strokeRect(x + 0.5, y + 0.5, CELL - 1, CELL - 1);
          sprite(
            ctx,
            spriteId,
            x + CELL / 2,
            y + CELL / 2,
            CELL,
            frames[frameIndex],
          );
        }
      }

      // Measure every cell from the flattened sheet (not from fresh canvases).
      const INSET = 4, // device pixels; keeps the hairline border out of the mask
        maskWidth = CELL * SCALE - INSET * 2,
        maskHeight = maskWidth;
      const cellPixels = (rowIndex, frameIndex) =>
        ctx.getImageData(
          colX(frameIndex) * SCALE + INSET,
          rowY(rowIndex) * SCALE + INSET,
          maskWidth,
          maskHeight,
        ).data;
      const inked = (pixels, pixelOffset) =>
        pixels[pixelOffset] < 246 ||
        pixels[pixelOffset + 1] < 246 ||
        pixels[pixelOffset + 2] < 246;
      const diff = (firstPixels, secondPixels) => {
        let changedPixels = 0;
        for (
          let pixelOffset = 0;
          pixelOffset < firstPixels.length;
          pixelOffset += 4
        )
          if (
            Math.max(
              Math.abs(firstPixels[pixelOffset] - secondPixels[pixelOffset]),
              Math.abs(
                firstPixels[pixelOffset + 1] - secondPixels[pixelOffset + 1],
              ),
              Math.abs(
                firstPixels[pixelOffset + 2] - secondPixels[pixelOffset + 2],
              ),
            ) > 24
          )
            changedPixels++;
        return changedPixels;
      };

      const cells = rows.map((row, rowIndex) => {
        const framesPx = frames.map((_, frameIndex) =>
          cellPixels(rowIndex, frameIndex),
        );
        const base = framesPx[0];
        let ink = 0,
          leftEdge = maskWidth,
          topEdge = maskHeight,
          rightEdge = -1,
          bottomEdge = -1;
        const mask = new Uint8Array(maskWidth * maskHeight);
        for (let y = 0; y < maskHeight; y++)
          for (let x = 0; x < maskWidth; x++) {
            const pixelOffset = (y * maskWidth + x) * 4;
            if (!inked(base, pixelOffset)) continue;
            ink++;
            mask[y * maskWidth + x] = 1;
            if (x < leftEdge) leftEdge = x;
            if (x > rightEdge) rightEdge = x;
            if (y < topEdge) topEdge = y;
            if (y > bottomEdge) bottomEdge = y;
          }
        return {
          k: row.k,
          group: row.group,
          label: row.label,
          ink,
          bbox:
            rightEdge < 0
              ? [0, 0, 0, 0]
              : [
                  leftEdge,
                  topEdge,
                  rightEdge - leftEdge + 1,
                  bottomEdge - topEdge + 1,
                ],
          anim: framesPx.map((framePixels, frameIndex) =>
            frameIndex ? diff(base, framePixels) : 0,
          ),
          base,
          mask,
        };
      });

      const pairs = [];
      for (let firstIndex = 0; firstIndex < cells.length; firstIndex++)
        for (
          let secondIndex = firstIndex + 1;
          secondIndex < cells.length;
          secondIndex++
        ) {
          const firstCell = cells[firstIndex],
            secondCell = cells[secondIndex];
          let inter = 0,
            union = 0;
          for (
            let maskIndex = 0;
            maskIndex < firstCell.mask.length;
            maskIndex++
          ) {
            inter += firstCell.mask[maskIndex] & secondCell.mask[maskIndex];
            union += firstCell.mask[maskIndex] | secondCell.mask[maskIndex];
          }
          pairs.push({
            a: firstCell.k,
            b: secondCell.k,
            diff: diff(firstCell.base, secondCell.base),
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
    sheet.cells
      .filter((sheetCell) => sheetCell.group === group)
      .map((sheetCell) => sheetCell.k);
  assert.deepEqual(ids("machine"), MACHINES);
  assert.deepEqual(ids("cargo"), CARGO);
  for (const sheetCell of sheet.cells) {
    assert(
      sheetCell.ink >= MIN_INK[sheetCell.group],
      `${sheetCell.label} is blank (ink=${sheetCell.ink})`,
    );
    const [width, height] = [sheetCell.bbox[2], sheetCell.bbox[3]];
    assert(
      width >= MIN_SPAN[sheetCell.group] && height >= MIN_SPAN[sheetCell.group],
      `${sheetCell.label} silhouette is too small (${width}x${height})`,
    );
  }

  // Pairwise pixel differences on white: no two sprites may look the same.
  const tooClose = sheet.pairs.filter(
    (spritePair) => spritePair.diff < MIN_DIFF,
  );
  assert.equal(
    tooClose.length,
    0,
    "sprites not distinct: " +
      tooClose
        .map(
          (spritePair) =>
            `${spritePair.a}/${spritePair.b} diff=${spritePair.diff}`,
        )
        .join(", "),
  );

  // Working machines must change between frames; static art and cargo must not.
  for (const spriteId of WORKING) {
    const sheetCell = sheet.cells.find((entry) => entry.k === spriteId);
    assert(
      Math.max(...sheetCell.anim) >= MIN_ANIM,
      `machine ${spriteId} does not animate (frame diffs ${sheetCell.anim.slice(1).join("/")})`,
    );
  }
  for (const spriteId of STATIC) {
    const sheetCell = sheet.cells.find((entry) => entry.k === spriteId);
    assert.equal(
      Math.max(...sheetCell.anim),
      0,
      `static machine ${spriteId} changed between frames`,
    );
  }
  for (const spriteId of CARGO) {
    const sheetCell = sheet.cells.find((entry) => entry.k === spriteId);
    assert.equal(
      Math.max(...sheetCell.anim),
      0,
      `cargo ${spriteId} should not animate`,
    );
  }
  assert.deepEqual(errors, []);

  const groupMin = (group, metric) =>
    Math.min(
      ...sheet.cells
        .filter((sheetCell) => sheetCell.group === group)
        .map(metric),
    );
  const closest = [...sheet.pairs]
    .sort((firstPair, secondPair) => firstPair.diff - secondPair.diff)
    .slice(0, 5);
  console.log(
    JSON.stringify(
      {
        sheet: "/tmp/slag-sprites.png",
        bytes: png.length,
        pixels: sheet.size,
        sprites: sheet.cells.length,
        inkMin: {
          machine: groupMin("machine", (sheetCell) => sheetCell.ink),
          cargo: groupMin("cargo", (sheetCell) => sheetCell.ink),
        },
        spanMin: {
          machine: [
            groupMin("machine", (sheetCell) => sheetCell.bbox[2]),
            groupMin("machine", (sheetCell) => sheetCell.bbox[3]),
          ],
          cargo: [
            groupMin("cargo", (sheetCell) => sheetCell.bbox[2]),
            groupMin("cargo", (sheetCell) => sheetCell.bbox[3]),
          ],
        },
        minPairDiff: closest[0].diff,
        closestPairs: closest.map(
          (spritePair) =>
            `${spritePair.a}/${spritePair.b}:${spritePair.diff}px, iou ${spritePair.iou}`,
        ),
        animation: Object.fromEntries(
          WORKING.map((spriteId) => [
            spriteId,
            sheet.cells.find((entry) => entry.k === spriteId).anim.slice(1),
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
