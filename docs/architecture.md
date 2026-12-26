# How Slagworks works

The Blood module advances a 10 Hz integer clock. Processing and transfer run in separate grid sweeps, in fixed row order. Ready belts take turns at shared belt inputs. Other simultaneous transfers resolve in grid order. Each conveyor advances its cargo for five ticks. Processing machines buffer three units per ingredient, rising to eight after Arcology restoration. The browser applies construction changes between ticks. The app deliberately does not simulate hours of unattended production.

The renderer uses Canvas 2D, cached terrain and pre-rendered sprite and conveyor phases, following the [MDN canvas optimization guide](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API/Tutorial/Optimizing_canvas). The view only draws visible cells at a nominal 30 fps. The drawing code, optional Web Audio and touch routing do not run recipes.

## Content and save format

[web/content.json](../web/content.json) holds display names, values, recipes, research, landmarks, wrecks and challenges. Machine rows are ordered as name, first input, second input, primary output, side output, cycle ticks, cost, tier and hint. Zero means no item. The content IDs are stable save identifiers. Ordinary processing recipes use the same code path. New behaviors, art and changes to the fixed schema require code. Item IDs 1–15 fit the current counter banks. Machine IDs 1–37 fit the recipe region.

The engine passes one Uint32Array into Blood. Words 0–63 store progression and shipments. Static recipe, research and order tables start at 64. Freight cars start at 800 and production counters at 920. A 128 × 128 grid starts at 1024 with 16 words per tile. Play is limited to coordinates −62 through 62 to leave a guard band. A tile stores kind, direction, cargo, secondary cargo, progress, two input buffers, blocked outlet, cycles, incoming direction, divider preference, three overpass fields, drive upgrade and station or filter setting. Directions run east, south, west and north. Save validation runs before writing state into Wasm.

The original grid remains the first 263168 words of Wasm memory. Two 16384-word regions store derived power coverage and deposit references. A further 65536 words track accepted deliveries for animation only. The final 16384 words form a temporary power relay queue. Reserve counts, district deliveries and ranks are serialized with each slot. The UI test for commissioning starts with a late-game fixture. The city simulation test exercises the actual delivery and scoring rules.

## Construction

[The browser](../web/game.js) translates gestures into edits. It checks placement, calculates the blueprint bill, records undo data and writes changes between ticks. [Routing](../web/simulation/routing.js) computes belt paths. [The engine adapter](../web/simulation/engine.js) allocates Wasm memory and loads recipe tables. [Blood](../src/yard.blood) advances production, transfers cargo, resolves power and updates progression.

When the player places a new shop, the inspector queries Blood’s `needs_kit` rule. Both ordinary placement and blueprint placement call `commission` after writing the new cell. Single placement spends a shipped robot if available. Blueprints pass their remaining prepaid builds, including zero, to prevent charging for the same robot twice. A shop still waiting for delivery has word 10 set to 1. Loading a saved factory never recommissions existing shops.
