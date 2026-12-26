# How Slagworks works

The Blood module advances a 10 Hz integer clock. Processing and transfer run in separate grid sweeps, in fixed row order. Ready belts take turns at shared belt inputs. Other simultaneous transfers resolve in grid order. Each conveyor advances its cargo for five ticks. Processing machines buffer three units per ingredient, rising to eight after Arcology restoration. The browser applies construction changes between ticks. The app deliberately does not simulate hours of unattended production.

The renderer uses Canvas 2D, cached terrain and pre-rendered sprite and conveyor phases, following the [MDN canvas optimization guide](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API/Tutorial/Optimizing_canvas). The view only draws visible cells at a nominal 30 fps. The drawing code, optional Web Audio and touch routing do not run recipes.

## Content and save format

[web/content.json](../web/content.json) holds display names, values, recipes, research, landmarks, wrecks and challenges. Machine rows are ordered as name, first input, second input, primary output, side output, cycle ticks, cost, tier and hint. Zero means no item. The content IDs are stable save identifiers. Ordinary processing recipes use the same code path. New behaviors, art and changes to the fixed schema require code. Item IDs 1–15 fit the current counter banks. Machine IDs 1–37 fit the recipe region.

The engine passes one Uint32Array into Blood. Words 0–63 store progression and shipments. Static recipe, research and order tables start at 64. Freight cars start at 800 and production counters at 920. A 128 × 128 grid starts at 1024 with 16 words per tile. Play is limited to coordinates −62 through 62 to leave a guard band. A tile stores kind, direction, cargo, secondary cargo, progress, two input buffers, blocked outlet, cycles, incoming direction, divider preference, three overpass fields, drive upgrade and station or filter setting. Directions run east, south, west and north. Save validation runs before writing state into Wasm.

The original grid remains the first 263168 words of Wasm memory. Two 16384-word regions store derived power coverage and deposit references. A further 65536 words track accepted deliveries for animation only. The next 16384 words form a temporary power relay queue. Reserve counts, district deliveries and ranks are serialized with each slot. The UI test for commissioning starts with a late-game fixture. The city simulation test exercises the actual delivery and scoring rules.

## Routing memory and exports

Blood owns conveyor pathfinding through the `connect` and `detour` exports. The browser adapter only marshals flat buffers through the shared Wasm memory. After the simulation regions, the engine allocates five 16384-word regions, bringing the allocated state to 459776 words:

| Words | Region | Purpose |
| --- | --- | --- |
| 377856–394239 | `ROUTING_MASK_BASE` | 128 × 128 terrain legality mask, one word per tile; nonzero means buildable. |
| 394240–410623 | `ROUTING_STROKE_BASE` | Input stroke path for `detour`. |
| 410624–427007 | `ROUTING_RESULT_BASE` | Output path or detour result. |
| 427008–443391 | `ROUTING_SCRATCH_BASE` | BFS previous-cell links for `connect`, or the taken-cell set for `detour`. |
| 443392–459775 | `ROUTING_QUEUE_BASE` | BFS queue for `connect`. |

These regions are outside the grid save view and do not change the save format. Until terrain rules move into Blood, the adapter fills the legality mask from the browser’s `isBuildableCell` predicate, covering blocked terrain and the challenge yard radius. The mask is a standalone region so a later Blood terrain migration can write it directly.

The C ABI takes the state slice `(pointer, wordCount)` plus scalar arguments. `connect(pointer, words, start, direction, end)` reads the mask and writes the path into the result region, returning its length or 0 when no path exists. `detour(pointer, words, strokeLength)` reads the stroke region and writes the modified path, returning its length. Both return `0xffffffff` on an internal guard failure. The adapter throws `RangeError` for strokes longer than 16384 cells, results longer than the buffer, or Blood’s error sentinel, and copies results into ordinary JS arrays. `connect` enforces the 2–126 coordinate bounds, heading preference, occupied-cell rejection, the `yardState[2] >= 2` overpass gate and perpendicular belt crossing. `detour` preserves endpoints and turns, bending straight runs onto a free, legal, non-stroke shoulder.

## Construction

[The browser](../web/game.js) translates gestures into edits. It checks placement, calculates the blueprint bill, records undo data and writes changes between ticks. [The routing adapter](../web/simulation/routing.js) fills the legality mask and copies strokes and results. [The engine adapter](../web/simulation/engine.js) allocates Wasm memory, loads recipe tables and exposes the Blood routing exports alongside the simulation calls. [Blood](../src/yard.blood) advances production, transfers cargo, resolves power, finds belt paths and updates progression.

When the player places a new shop, the inspector queries Blood’s `needs_kit` rule. Both ordinary placement and blueprint placement call `commission` after writing the new cell. Single placement spends a shipped robot if available. Blueprints pass their remaining prepaid builds, including zero, to prevent charging for the same robot twice. A shop still waiting for delivery has word 10 set to 1. Loading a saved factory never recommissions existing shops.
