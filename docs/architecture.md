# How Slagworks works

The Blood module advances a 10 Hz integer clock. Processing and transfer run in separate grid sweeps, in fixed row order. Ready belts take turns at shared belt inputs. Other simultaneous transfers resolve in grid order. Each conveyor advances its cargo for five ticks. Processing machines buffer three units per ingredient, rising to eight after Arcology restoration. The browser applies construction changes between ticks. The app deliberately does not simulate hours of unattended production.

The renderer uses Canvas 2D, cached terrain and pre-rendered sprite and conveyor phases, following the [MDN canvas optimization guide](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API/Tutorial/Optimizing_canvas). The view only draws visible cells at a nominal 30 fps. The drawing code, optional Web Audio and touch routing do not run recipes.

## Content and save format

[web/content.json](../web/content.json) holds display names, values, recipes, research, landmarks, wrecks and challenges. Machine rows are ordered as name, first input, second input, primary output, side output, cycle ticks, cost, tier and hint. Zero means no item. The content IDs are stable save identifiers. Ordinary processing recipes use the same code path. New behaviors, art and changes to the fixed schema require code. Item IDs 1–15 fit the current counter banks. Machine IDs 1–37 fit the recipe region.

The engine passes one Uint32Array into Blood. Words 0–63 store progression and shipments. Static recipe, research and order tables start at 64. Freight cars start at 800 and production counters at 920. A 128 × 128 grid starts at 1024 with 16 words per tile. Play is limited to coordinates −62 through 62 to leave a guard band. A tile stores kind, direction, cargo, secondary cargo, progress, two input buffers, blocked outlet, cycles, incoming direction, divider preference, three overpass fields, drive upgrade and station or filter setting. Directions run east, south, west and north. Save validation runs before writing state into Wasm.

Machine records occupy 10 words at `128 + machineType * 10`. Words 0–4 hold fields 1–5 from content.json (inputs, outputs and cycle ticks). Word 5 holds the cost from machine field 6; words 6–9 stay reserved. The non-serialized construction header uses words 432–451: word 432 marks a generated seeded yard, word 433 is the machine table length, words 434–437 snapshot resource slots 1, 3, 4 and 7 (credits, plates, robots, motors) at the start of an edit, words 438–441 hold the edit bill as signed deltas in those same slots, and words 442–451 hold the blueprint quote result.

The original grid remains the first 263168 words of Wasm memory. Two 16384-word regions store derived power coverage and deposit references. A further 65536 words track accepted deliveries for animation only. The next 16384 words form a temporary power relay queue. Reserve counts, district deliveries and ranks are serialized with each slot. The UI test for commissioning starts with a late-game fixture. The city simulation test exercises the actual delivery and scoring rules.

## Routing memory and exports

Blood owns conveyor pathfinding through the `connect` and `detour` exports. The browser adapter only marshals flat buffers through the shared Wasm memory. After the simulation regions, the engine allocates five 16384-word routing regions (words 377856–459775); the world region follows at word 459776 and ends at word 501504. Construction deposits and blueprint scratch follow the world region, bringing the full allocation to 596013 words:

| Words | Region | Purpose |
| --- | --- | --- |
| 377856–394239 | `ROUTING_MASK_BASE` | 128 × 128 terrain legality mask, one word per tile; nonzero means buildable. |
| 394240–410623 | `ROUTING_STROKE_BASE` | Input stroke path for `detour`. |
| 410624–427007 | `ROUTING_RESULT_BASE` | Output path or detour result. |
| 427008–443391 | `ROUTING_SCRATCH_BASE` | BFS previous-cell links for `connect`, or the taken-cell set for `detour`. |
| 443392–459775 | `ROUTING_QUEUE_BASE` | BFS queue for `connect`. |
| 459776–501503 | `WORLD_BASE` | Generated world state, terrain maps and scratch, 41728 words. |
| 468736–485119 | `WORLD_BASE + WORLD_BLOCKED` | Authoritative blocked-terrain flags inside the world region. |
| 501504–517887 | `DEPOSIT_TYPE_BASE` | Deposit machine types, one word per tile. |
| 517888–596012 | `BLUEPRINT_BASE` | Blueprint tile scratch, 15625 tiles × 5 words. |

These regions are outside the grid save view and do not change the save format. The routing adapter fills the legality mask from the browser’s `isBuildableCell` predicate, covering blocked terrain and the challenge yard radius. Construction placement validation reads the world region's blocked map directly rather than duplicating terrain storage. The mask is a standalone region so later Blood terrain rules can update it consistently.

The C ABI takes the state slice `(pointer, wordCount)` plus scalar arguments. `connect(pointer, words, start, direction, end)` reads the mask and writes the path into the result region, returning its length or 0 when no path exists. `detour(pointer, words, strokeLength)` reads the stroke region and writes the modified path, returning its length. Both return `0xffffffff` on an internal guard failure. The adapter throws `RangeError` for strokes longer than 16384 cells, results longer than the buffer, or Blood’s error sentinel, and copies results into ordinary JS arrays. `connect` enforces the 2–126 coordinate bounds, heading preference, occupied-cell rejection, the `yardState[2] >= 2` overpass gate and perpendicular belt crossing. `detour` preserves endpoints and turns, bending straight runs onto a free, legal, non-stroke shoulder.

## World memory and rules

The shared layout in [web/simulation/world-layout.js](../web/simulation/world-layout.js) describes the world region relative to `WORLD_BASE`. Header words 0–8 store seed, side, project count, wreck count, pit count, bridge x and y, bridge presence and the negative-zero marker that preserves the original `[12, -0]` bridge coordinate. Wrecks start at word 64 (up to 64 records of x, y and type), project coordinates at word 256 (up to 256 records of x and y), pits at word 768 (up to 8192 tile indices plus a negative-zero flag), blocked tiles at word 8960 and cleared input tiles at word 25344. Each tile map has one word for each of the 128 × 128 tiles; stored coordinates are shifted by +64. Project names, stages, rewards and descriptions remain in `content.json`; the engine passes the project count explicitly to Blood.

[Blood](../src/yard.blood) owns the deterministic world rules exported as `generate_world`, `industrial_terrain` and `obstacle`. `generate_world` seeds the LCG, builds the flooded blocks, chooses the landing side, project sites and 36 deposits, and writes the blocked map and pit list. `industrial_terrain` floods Survival rail cuts, selects the east bridge point, restores the bridge tile and removes cleared cells. `obstacle` classifies crossings and keeps rail lines open. [The engine adapter](../web/simulation/engine.js) calls `generate_world` in the engine's reserved world region before loading generated wreck references, reserves and project coordinates into initial state, and returns the generated world for the browser to merge into content. It also loads deposit types and terrain flags from that generated world, or from non-seeded content data, into the construction tables. [The world adapter](../web/simulation/world.js) keeps the synchronous `generate`, `industrialTerrain` and `obstacle` API for tests and archive validation by calling the same Blood exports through a scratch world kernel. The browser applies Survival terrain after restoring or starting the slot, preserving cleared cells and bridge compatibility, then syncs the final terrain and deposits into the engine's shared tables.

## Construction

[The browser](../web/game.js) translates gestures into edits, formats construction quotes, and saves edits between ticks. [The routing adapter](../web/simulation/routing.js) fills the legality mask and copies strokes and results. [The engine adapter](../web/simulation/engine.js) allocates Wasm memory, loads recipe, cost, terrain and deposit tables, generates seeded worlds, fills blueprint scratch tiles and exposes the Blood routing and construction exports alongside the simulation calls. [Blood](../src/yard.blood) owns production, transfers, power, progression, machine prices, placement validation, refunds, blueprint billing and transactions, undo accounting and construction kit eligibility. Its construction exports are:

- `machine_cost` and `credit_shortfall` read the machine cost table (including the industrial Reclaimer price rule) and report affordability.
- `placement_status` validates terrain from the world blocked map, industrial depot restriction, seeded Salvager and digger deposit matching, occupancy, bounds and machine type. `place_machine` enforces the rules and price, charges credits, writes the cell and settles commissioning.
- `remove_machine` preserves site and industrial port exclusions, refunds the machine price and returns three motors from a boosted cell.
- `begin_edit`, `finish_edit` and `apply_undo_bill` snapshot resource slots 1, 3, 4 and 7, compute signed edit bills and atomically check and apply undo refunds.
- `blueprint_cost`, `blueprint_quote` and `blueprint_build` sum machine prices, count non-belt/non-depot plates, allocate robots at five plates per robot, report conflicts and build eligibility, then charge resources, write each cell's type, direction and configuration word and settle prepaid commission builds.
- `set_terrain_blocked` updates the blocked flag in the world region's blocked map. `needs_kit` and `commission` remain the shared kit rules.

Blocked terrain flags use the generated world region's blocked map at `WORLD_BASE + WORLD_BLOCKED`; deposit types live in the appended table at `501504` and blueprint scratch at `517888`. The browser keeps its procedural blocked set for drawing and terrain generation, and keeps the cleared-cell list in saves; the adapter syncs final state with `loadTerrain`, `setTerrainBlocked` and `loadDeposits`, and exposes `terrainBlocked` and `depositType` queries. Crossing clears update Blood through `set_terrain_blocked`. A future migration can move terrain generation into Blood by writing these same per-tile tables; the adapter boundary and save format stay unchanged. Blueprint library JSON validation remains in the browser because it guards localStorage shape against content patterns and items, while placement conflicts, bounds, deposits, bills and charges are always recomputed in Blood before building.

When a new shop needs a construction kit, the Blood placement transaction settles it after writing the cell. Single placement spends a shipped robot if available. Blueprint build passes its remaining prepaid builds, including zero, to prevent charging for the same robot twice. A shop still waiting for delivery has word 10 set to 1. Loading a saved factory never recommissions existing shops.
