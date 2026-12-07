#!/bin/sh
set -eu

site=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
source_repository=https://github.com/neudinger/CpaceOQUAKEplus.git
source_revision=4e59b15257dea193cda312a54ee2bacd4d50985f
zig_version=0.17.0
prefix=${1:-$site}

if command -v zig >/dev/null 2>&1 && [ "$(zig version)" = "$zig_version" ]; then
    set -- zig
elif command -v zvm >/dev/null 2>&1; then
    set -- zvm run "$zig_version"
else
    printf 'Install Zig %s or ZVM to build the browser bindings.\n' "$zig_version" >&2
    exit 1
fi

mkdir -p -- "$prefix"
prefix=$(CDPATH= cd -- "$prefix" && pwd)
source_dir=${CPACE_SOURCE_DIR:-}
if [ -z "$source_dir" ]; then
    source_dir=$(mktemp -d)
    trap 'rm -rf -- "$source_dir"' EXIT
    git -C "$source_dir" init --quiet
    git -C "$source_dir" fetch --quiet --depth=1 "$source_repository" "$source_revision"
    git -C "$source_dir" checkout --quiet --detach FETCH_HEAD
fi

cd -- "$source_dir"
if [ ! -f build.zig ]; then
    printf 'No build.zig found in %s.\n' "$source_dir" >&2
    exit 1
fi
"$@" build wasm-client wasm-server --prefix "$prefix"
