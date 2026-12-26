# Slagworks

A scrapyard you can turn into a robot factory with one thumb. The simulation runs locally in WebAssembly. There are no accounts or network calls to other services.

## Pick a starting point

- **First session** · Open the main yard and drag the blue outlet left to the depot. Ship five plates. Open the bar chart and choose **Chain planner** to see what is slowing the line.
- **Build your own layout** · Tap the order, choose **Seeded runs** and enter **317**. The salvager faces south. Put a sorter below it, a press to the right and a depot beyond the press. Route plastic from the sorter’s south outlet to a second depot. Try converting that plastic to pellets once the first order clears.
- **Short challenge** · Open **Challenges** from the order panel. Try to earn three stars on Tin can alley before expanding a larger yard.
- **Returning player** · Save a copy before rebuilding. Tap a machine to copy a whole line, or open the map and pick a district whose reward changes your next design.

## Play

Run `npm start` in this directory with Node installed. The included Wasm binary works without a compiler or npm dependencies. The server listens on port 8068 and serves only the game assets. Open http://localhost:8068 on that computer or use its LAN address on the same Wi-Fi. Anyone who can reach that port can load the game. Each browser stores its own factory.

For installation and offline play use a trusted HTTPS origin or localhost. Plain HTTP over a LAN is for connected play. On Android, a private alternative with USB debugging enabled on your own device is `adb reverse tcp:8068 tcp:8068`. Open http://localhost:8068 in Chrome on the phone while connected. Wait for the first load, install from the browser menu, then test a reload in airplane mode. On iOS open the HTTPS version in Safari and choose Share → Add to Home Screen. A private GitHub repository does not host an HTTPS game.

Before changing browsers, ports, addresses or devices, tap the bar chart and choose **Saves → Export all slots + blueprints**. On the new device use **Restore file** in any yard. Edits save immediately and production saves every ten seconds and when hidden. The game keeps a previous snapshot when storage permits. If a save fails, switching maps stops so you can export the live yard. Background tabs pause and a conflicting tab stops writing. Clearing site data removes local saves.

Turn on **Production → Battery saver** for a 15 fps drawing target. Production speed stays the same and touch gestures redraw immediately. This setting applies to all yards in the browser. Pausing stops the drawing loop until you interact.

## From the first order to freight

1. Pull the sorter's blue outlet left to the orange depot. The sorter cannot start another cycle until both materials clear.
2. Replace a leftbound belt with a Granulator. The preview inherits belt direction. Follow the orders at the top of the screen to unlock machines.
3. Copy a line by tapping a machine after the first order. Tap an empty anchor, check the preview, then build. A robot replaces five plates of construction effort.
4. Split metal between wire and plates. Use a second press if one cannot keep up. Drag straight across another belt after unlocking overpasses. Moving from an outlet finds a clear path, while Belt mode follows your finger.
5. Open the research lab through Build or the current order. Choose when to invest in an overflow lane, a plastic recycling loop, material filters or freight. Three shipped motors can double one machine's speed. Removing that machine returns the motors.
6. Use the map to locate blocked machines and remote wrecks. Tap orange or green deposits on the ground for specialized extraction. Deliver materials directly into each of four works sites. A site only accepts its current requirement.
7. Match a loading dock and terminal on the same letter. Each line has one shared eight-slot car, departing full or after four seconds. A blocked receiver holds up the car. Use filters to separate mixed loads.

Tap an order to enter one of six separately saved challenges. In a challenge the construction budget is fixed. Shipping one of each requested item scores a pair. Restart the minute from the order panel to measure a warmed-up layout. The main yard also has recurring dual-product orders after robot research.

## Build and verify

Use Blood 0.0.23 and Node with npm. Run `npm ci`, then `npm run build` after edits to refresh the Wasm and service worker cache ID. Deploy the files listed in serve.mjs together at one origin. Close existing tabs after updating to let the new offline shell activate.

- `npm test` runs the simulation, route and save tests. The campaign suite produces all seven orders using physical machines starting with scrap.
- With the server running, `npm run play` exercises touch and pointer paths, pinch zoom, production, lab research, separate challenges, offline reload, damaged-save recovery and backup transfer. The rail, metering and city UI tests use late-game fixtures. The seed 317 touch run earns each unlock through the motor order. The simulation campaign earns the actual milestones.
- `npm run soak` simulates one hour on 10,000 belts and compares the final state to a factory restored halfway through.
- `SAVER=1 npm run bench` exercises battery saver with the same simulation workload.
- `npm run bench` exercises 10,000 loaded belts at 390 × 844 CSS pixels, DPR 2. It measures callback wall time and drawing cadence. It does not measure GPU time, handset thermals or battery drain. Chromium defaults to /usr/bin/chromium. Screenshots are written to /tmp.

For a release check, run the build before testing. The build generates a cache ID and per-asset integrity checks from the worker’s precache list. The update test uses a temporary loopback origin to reject a deliberately broken release, reopen the previous one offline and activate a valid replacement. Use `YARD_URL=http://HOST:8068/ node quota-play.mjs` to check storage failure handling on the connected phone origin. The test uses a fresh browser context.

## Design notes

The Blood module advances a 10 Hz integer clock. Processing and transfer run in separate grid sweeps, in fixed row order. This resolves simultaneous deliveries deterministically and gives earlier cells priority at contested inputs. Use dedicated lanes where one feed is starving. Each conveyor advances its cargo for five ticks. Processing machines buffer three units per ingredient, rising to eight after Arcology restoration. The UI writes construction changes between ticks. The app deliberately does not simulate hours of unattended production.

The renderer uses Canvas 2D, cached terrain and pre-rendered sprite and conveyor phases, following the [MDN canvas optimization guide](https://developer.mozilla.org/en-US/docs/Web/API/Canvas_API/Tutorial/Optimizing_canvas). The view only draws visible cells at a nominal 30 fps. The drawing code, optional Web Audio and touch routing do not run recipes.

content.json holds display names, values, recipes, research, landmarks, wrecks and challenges. Machine rows are ordered as name, first input, second input, primary output, side output, cycle ticks, cost, tier and hint. Zero means no item. The content IDs are stable save identifiers. Ordinary processing recipes use the same code path. New behaviors, art and changes to the fixed schema require code. Item IDs 1–15 fit the current counter banks. Machine IDs 1–37 fit the recipe region.

The engine passes one Uint32Array into Blood. Words 0–63 store progression and shipments. Static recipe, research and order tables start at 64. Freight cars start at 800 and production counters at 920. A 128 × 128 grid starts at 1024 with 16 words per tile. Play is limited to coordinates −62 through 62 to leave a guard band. A tile stores kind, direction, cargo, secondary cargo, progress, two input buffers, blocked outlet, cycles, incoming direction, divider preference, three overpass fields, drive upgrade and station or filter setting. Directions run east, south, west and north. Save validation runs before writing state into Wasm.

## Seeded runs

Tap the order at the top, then **Seeded runs**. Choose Random run or enter a number from 1 to 4294967295. The URL fragment `#seed-317` opens seed 317. The main yard, each seed and the challenge yards have independent saves. Opening a seed resumes the existing factory in that browser. Sharing its URL shares the geography only.

You start with one salvager. Build a sorter directly at its outlet, route metal through a press and drain both products into depots. Additional salvagers require gold scrap heaps. Flooded tiles interrupt construction, including copied lines. Roads between flooded blocks remain open. The same seed fixes resource sites, starting direction, flooded ground and restoration locations. Maps use the same recipes and research tree. Each slot earns its own unlocks.

## Save slots

Tap **SLAGWORKS ▾** in the upper left. **Save a copy** forks this factory and takes you to the new copy. **Fresh start** creates another factory on the exact same map, including its seed or challenge rules. **Rename** changes the active label. Each tile preview opens its own autosave. You can only delete inactive copies, and deletion requires confirmation. The original yard stays available.

Slots are local to this browser and origin. Space depends on browser storage and factory size. Use **Production → Saves → Export yard** to keep an independent file. When opening a single-yard file, choose **Import copy** to keep both versions. Replacing the current yard is only offered on the matching map. **Recover previous save as a copy** opens an independent copy of the last available snapshot. Missing or unreadable primary saves fall back to the recovery snapshot automatically.

**Export all slots + blueprints** bundles readable local factories, including other seeds and challenges, with the blueprint library. Importing this archive creates new copies and skips identical layouts. Leave space for the extra copies. If the browser runs out of storage during import the new copies are rolled back. Files are local to your device and should be stored separately from browser data.

**Production → Saves** also shows offline availability. Each release checks every downloaded game asset before installing the offline shell. Close all open Slagworks tabs and app windows to activate a waiting update. On plain LAN HTTP, continue using the connected version.

## Choose a difficulty

Tap **Slagworks → Fresh start** and choose a difficulty. Open **Advanced** to set a map seed. A blank seed generates a random map, except Classic on the main yard or a challenge restarts that layout. Seeded yards prefill the current seed. Each combination has its own save. Existing saves stay on Classic. Try **Industrial 317** for a short first build.

- **Relaxed** gives you unlimited seams, open ground, free power and portable depots.
- **Classic** keeps the original rules below.
- **Industrial** uses finite deposits, two fixed shipping ports, a dedicated research lab, connected electricity and sustained orders. A starter heap lasts 270 extractions.
- **Survival** starts with 135 extractions, adds two flooded cuts and a solvent outlet on the Etcher, and requires fuel to expand generating capacity.

### Industrial and Survival

Feed the starter Salvager into a Sorter. Run metal into a Press, then route plates to a port. Connect the blue Press outlet to a Reclaimer and send its scrap back into sorting or merge it onto the shipping belt. Ship plastic separately, then replace a plastic belt with a Granulator. Ports reject slag and solvent. Remote scrap heaps also yield metal or plastic every fourth extraction. Inspect a heap to plan its second outlet.

After the first order, meet both shipping targets for two successive 30-second shifts while reaching the lifetime order total. Industrial needs four of the current product and two plates per shift. Survival needs six and three. A missed shift breaks the streak. The clock runs only during simulation.

The central substation supports six processing machines. Wind towers relay power three tiles from an already powered tile. They add three capacity in Industrial and none in Survival. Fueled gasifiers add twelve and reach six tiles. Overload slows all processing. Restored districts supply six capacity and form independent grid anchors.

Deliver research parts directly to **LAB** at (+2, −3). These parts are separate from sales. Shops marked **KIT** need one plate or robot by belt before starting, from Etchers onward in Industrial and Granulators onward in Survival. A shipped robot automatically completes a new shop, or up to five machines when copying. Basic infrastructure stays immediately available.

Tap terrain in Move mode to spend shipped parts on permanent improvements. Clear ruins with plates, reinforce water with plates and a motor, and clean contaminated ground with a robot. **Map → East rail bridge** opens another shipping port for 20 plates, eight motors and two robots. Deposits can run out completely, so scout before the starter seam is empty.

## Classic power, extraction and city commissioning

Seeded runs start with a powered 9 × 9 area. Build previews tint the live grid green and highlight the proposed coverage. Mining, transport and depots work off-grid. A wind tower powers a 7 × 7 area continuously. A gasifier powers 13 × 13 for ten simulation seconds per plastic unit. An overflow gate on the plastic feed can keep the sorter moving when fuel backs up.

The starting heap has 180 rich units. Other deposits have 360–839. Inspect an extractor or open the map to check reserves. Rebuilding, moving or copying a machine never refreshes its deposit. Exhausted sites keep producing at one eighth the normal rate. The original tutorial yard and challenge yards retain their original power and extraction rules.

Each district changes the skyline as it is restored. A restored seeded site supplies local power. Once all four districts are restored and robot research is complete, deliver motors to the viaduct, plates to the foundry, servos to the pier and robots to the arcology in the **same** factory minute. Tap the order to see quotas and jump to each site. Each successful rank adds another set of quotas. Play can continue after the city comes online.

The original grid remains the first 263168 words of Wasm memory. Two 16384-word regions store derived power coverage and deposit references. A further 65536 words track accepted deliveries for animation only. The final 16384 words form a temporary power relay queue. Reserve counts, district deliveries and ranks are serialized with each slot. The UI test for commissioning starts with a late-game fixture. The city simulation test exercises the actual delivery and scoring rules.

## Merge belts

End a belt drag on an existing belt to feed into it without turning it. Ready ordinary belts take turns entering the shared belt. Its throughput stays at one belt, so a busy merge can still back up. Drag straight across instead to build an overpass after unlocking it.

## Reuse a production line

After shipping five plates, choose **Build → Copy area** and drag a box around equipment. The selected tiles turn mint. The tile nearest your starting corner turns gold and serves as the anchor. Drag again to refine the selection, or pan with two fingers. Tap **Save line** directly or tap the yard to preview the copy at a new anchor.

For a whole connected network, tap a machine and choose **Copy line**. This follows both inputs and outputs, including branches. Drag a box to narrow the selection. Rotate the preview or choose **Save line** even if the destination is blocked. Open **Build → Blueprints** in another unlocked yard to reuse it. The orange square marks the anchor. Each yard pays its own construction costs and needs the matching research and deposits. Challenges exclude blueprints. The library is shared across slots on this origin. Full archives include it. Single-yard files omit it.

Turn on **Repeat** in the preview to keep the same layout and rotation after building. Tap **Move** to finish. Each placement has its own undo.

**Repeat** also works on individual machines. It remembers rotation and filter or freight settings. Placing over a belt still inherits its direction. In **Belt** mode, trace back to the start before lifting to cancel. A straight stroke across a machine or flood can bend one tile to either side when there is room. Check the green preview before lifting.

## Find a bottleneck

Open **Production → Chain planner**. Choose a product and target per minute. Each row compares recent yard-wide output with standard recipe demand. The planner combines shared ingredients and shows surplus byproducts that need an outlet. Tap a material to visit a producer in trouble or start building a missing machine. Tap the plan link in the inspector to return.

These are yard-wide estimates. Alternative salvage sources contribute to measured output, while the demand calculation assumes standard recipes. Separate production lines may be consuming the same supply.

## Expanding a seeded yard

At half the starter reserve, **Scout deposits** appears above the toolbar if you haven't opened a second rich scrap heap. You can also scout from the map or inspect an extractor. Choose scrap, wire or circuits to compare unused deposits by distance from the current view. The suggested orientation favors a clear outlet with power nearby. Check the route before building since flooded ground may require a detour.

Extractors work off-grid. Inspect a dark processor and tap **Extend grid** to preview a nearby wind tower. You can move the preview before paying. Building and undoing towers updates coverage even while paused.

Run `node motorplay.mjs` against the local server to play seed 317 through the motor order using mobile controls. The independent Wasm test in `midgame.test.mjs` uses a different motor layout and measures steady output.

## Precision metering

After shipping six servos, open **Build → Research lab → Precision metering**. Tap any existing divider to change its split without rebuilding the belts. The first number is the amber outlet and the second is blue. The arrows show the repeating sequence, with the next delivery in brackets. The inspector follows belts and straight crossings to name each destination.

Try feeding a wire mill and a press from one metal line. A servo needs two wires and one plate, so choose **2:1** with the mill on amber. A robot needs another plate, so switch back to **1:1** when supplying assembly. Strict ratios hold cargo during jams. **Flex** sends it to the open lane instead. Blueprints keep the split and require the same research in the destination yard.

## Choosing a district

Restoring a site activates its service across your yard, including sites completed in older saves. All four still provide local power in seeded runs.

- **The Viaduct** cuts outbound freight travel to 1.5 seconds and returns to 0.8 seconds. Trains already moving finish their current leg normally.
- **North Foundry** halves the cycle time of every press and wire mill. Twin drives still apply.
- **Shipbreak Pier** lets a reclaimer turn one plastic into one scrap. Place a reclaimer at a sorter's blue outlet, aim it back into the sorter, then prime the loop with scrap. Keep the metal outlet clear.
- **The Arcology** expands each processor's input storage to eight per ingredient. A full rail delivery fits in an empty input.

Tap a site to see its reward and plan its current material. Once the city is active, the planner opens at that district's required rate. During a shift the quota bars show delivery progress. Amber means behind pace and mint means complete.
