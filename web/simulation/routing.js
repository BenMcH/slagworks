// Thin Wasm adapter for Blood-owned conveyor pathfinding. Both the routing
// rules and their guards live in src/yard.blood; this module only fills the
// terrain legality mask, copies strokes in and copies results out of memory.
export const ROUTING_MASK_BASE = 377856;
export const ROUTING_STROKE_BASE = 394240;
export const ROUTING_RESULT_BASE = 410624;
export const ROUTING_SCRATCH_BASE = 427008;
export const ROUTING_QUEUE_BASE = 443392;
export const ROUTING_CAPACITY = 16384;
export const ROUTING_WORD_COUNT = 5 * ROUTING_CAPACITY;
const GRID_BASE = 1024;

export function createRouting({
  wasmExports,
  memory,
  memoryPointer,
  wordCount,
}) {
  const legalMask = memory.subarray(
      ROUTING_MASK_BASE,
      ROUTING_MASK_BASE + ROUTING_CAPACITY,
    ),
    strokeBuffer = memory.subarray(
      ROUTING_STROKE_BASE,
      ROUTING_STROKE_BASE + ROUTING_CAPACITY,
    ),
    resultBuffer = memory.subarray(
      ROUTING_RESULT_BASE,
      ROUTING_RESULT_BASE + ROUTING_CAPACITY,
    );

  function syncLegalMask(legal) {
    if (legal === undefined) {
      legalMask.fill(1);
      return;
    }
    for (let tileIndex = 0; tileIndex < ROUTING_CAPACITY; tileIndex++)
      legalMask[tileIndex] = legal(GRID_BASE + tileIndex * 16) ? 1 : 0;
  }

  function readResult(length) {
    if (length === 0xffffffff)
      throw RangeError("Blood routing rejected the request");
    if (length > ROUTING_CAPACITY)
      throw RangeError("Blood routing result exceeded buffer capacity");
    return Array.from(resultBuffer.subarray(0, length));
  }

  return {
    connect(start, direction, end, legal) {
      syncLegalMask(legal);
      return readResult(
        wasmExports.connect(
          memoryPointer,
          wordCount,
          start >>> 0,
          direction >>> 0,
          (end ?? 0) >>> 0,
        ) >>> 0,
      );
    },
    detour(stroke, legal) {
      if (stroke.length > ROUTING_CAPACITY)
        throw RangeError("Stroke exceeds routing input buffer capacity");
      syncLegalMask(legal);
      strokeBuffer.set(stroke, 0);
      return readResult(
        wasmExports.detour(
          memoryPointer,
          wordCount,
          stroke.length,
        ) >>> 0,
      );
    },
  };
}
