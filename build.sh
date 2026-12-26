#!/usr/bin/env bash
set -eu
blood build yard --target wasm32-unknown-unknown --emit cdylib --release -o sim.wasm
chmod 644 sim.wasm
node shell-build.mjs
