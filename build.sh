#!/usr/bin/env bash
set -eu
blood build yard --target wasm32-unknown-unknown --emit cdylib --release -o sim.wasm
chmod 644 sim.wasm
version=$(sha256sum index.html style.css game.js planner.js slots.js skyline.js world.js save.js engine.js routing.js atlas.js sound.js art.js sim.wasm content.json manifest.webmanifest icon* | sha256sum | cut -c1-16)
sed -i "s/^const CACHE = .*/const CACHE = \"slagworks-$version\";/" sw.js
