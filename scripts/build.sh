#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/.."
blood build --frozen yard --target wasm32-unknown-unknown --emit cdylib --release -o web/sim.wasm
chmod 644 web/sim.wasm
node scripts/build-worker.mjs
