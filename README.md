# Slagworks

A scrapyard you can turn into a robot factory with one thumb. The simulation runs locally in WebAssembly. There are no accounts or network calls to other services.

## Play

Play the hosted game at https://benmch.github.io/slagworks/. The repository is public, and the hosted site serves the browser assets under `web/`.

To play locally, build once with Blood 0.0.23, Clang and `wasm-ld` installed: run `npm run build`, then `npm start`. The server listens on port 8068 and serves only the game assets. The compiled `web/sim.wasm` is generated and is not checked in; GitHub Actions builds it for the hosted game. Open http://localhost:8068 on that computer or use its LAN address on the same Wi-Fi. Anyone who can reach that port can load the game. Each browser stores its own factory.

For installation and offline play use a trusted HTTPS origin or localhost. Plain HTTP over a LAN is for connected play. On Android, a private alternative with USB debugging enabled on your own device is `adb reverse tcp:8068 tcp:8068`. Open http://localhost:8068 in Chrome on the phone while connected. Wait for the first load, install from the browser menu, then test a reload in airplane mode. On iOS open the HTTPS version in Safari and choose Share → Add to Home Screen. When a new version is available, the game checks in the background and shows a refresh button above the toolbar so you can update without manually refreshing the app.

Before changing browsers, ports, addresses or devices, tap the bar chart and choose **Saves → Export all slots + blueprints**. On the new device use **Restore file** in any yard. Edits save immediately and production saves every ten seconds and when hidden. The game keeps a previous snapshot when storage permits. If a save fails, switching maps stops so you can export the live yard. Background tabs pause and a conflicting tab stops writing. Clearing site data removes local saves.

Turn on **Production → Battery saver** for a 15 fps drawing target. Production speed stays the same and touch gestures redraw immediately. This setting applies to all yards in the browser. Pausing stops the drawing loop until you interact.

For your first factory, see the [player guide](docs/playing.md). It covers [difficulty and seeds](docs/playing.md#choose-a-difficulty), [save slots](docs/playing.md#save-slots), logistics and district restoration.

## Repository layout

| Directory | Contents |
| --- | --- |
| [src/](src/) | Blood source for the simulation |
| [web/](web/) | Complete static game, including the browser entry point, content, icons, offline worker and build-generated Wasm |
| [web/simulation/](web/simulation/) | Wasm adapter, map generation, routing and production planning |
| [web/render/](web/render/) | Canvas art, map, skyline and sound |
| [web/storage/](web/storage/) | Save validation, slots and archives |
| [scripts/](scripts/) | Build, offline cache generation and LAN server |
| [tests/](tests/) | Unit tests, mobile browser flows and performance measurements |
| [docs/](docs/) | Player guide and [architecture notes](docs/architecture.md) |

## Build and verify

Use Blood 0.0.23, Clang and Node with npm. Run `npm ci`, then `npm run build` after checkout and after edits to generate `web/sim.wasm` and refresh the service worker cache ID. The Wasm binary is generated output and is not committed; the GitHub Pages workflow installs Blood 0.0.23, builds it and runs the unit tests before publishing `web/`. Serve the contents of `web/` together at one origin. The worker’s precache list also supplies the LAN server’s allowlist. Close existing tabs after updating to let the new offline shell activate.

- `npm test` runs the simulation, route and save tests. The campaign suite produces all seven orders using physical machines starting with scrap.
- With the server running, `npm run play` exercises touch and pointer paths, pinch zoom, production, lab research, separate challenges, offline reload, damaged-save recovery and backup transfer. The rail, metering and city UI tests use late-game fixtures. The seed 317 touch run earns each unlock through the motor order. The simulation campaign earns the actual milestones.
- `npm run soak` simulates one hour on 10,000 belts and compares the final state to a factory restored halfway through.
- `SAVER=1 npm run bench` exercises battery saver with the same simulation workload.
- `npm run bench` exercises 10,000 loaded belts at 390 × 844 CSS pixels, DPR 2. It measures callback wall time and drawing cadence. It does not measure GPU time, handset thermals or battery drain. Chromium defaults to /usr/bin/chromium. Screenshots are written to /tmp.

For a release check, run the build before testing. The build generates a cache ID and per-asset integrity checks from the worker’s precache list. The update test uses a temporary loopback origin to reject a deliberately broken release, reopen the previous one offline, show the update refresh button, refresh in place and activate a replacement on reopen. Use `YARD_URL=http://HOST:8068/ node tests/browser/quota.mjs` to check storage failure handling on the connected phone origin. The test uses a fresh browser context.

Run `node tests/browser/motor.mjs` against the local server to play seed 317 through the motor order using mobile controls. The independent Wasm test in `tests/unit/midgame.test.mjs` uses a different motor layout and measures steady output.
