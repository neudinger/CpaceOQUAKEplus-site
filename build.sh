#!/bin/sh
set -eu

site=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
cd "$site/../CpaceOQUAKEplus"
exec zvm run 0.17.0 build wasm-client wasm-server --prefix "$site"
