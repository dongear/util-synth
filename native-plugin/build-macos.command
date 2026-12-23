#!/bin/bash
# Build the original UTIL 02 VST3 locally. No global setting changes.
set -euo pipefail
cd "$(dirname "$0")"
if [[ "$(uname -s)" != Darwin ]]; then
  echo "This build requires macOS." >&2; exit 1
fi
if ! xcode-select -p >/dev/null 2>&1 || ! xcrun --find clang++ >/dev/null 2>&1; then
  echo "Install the Apple Command Line Tools first: xcode-select --install"
  echo "Then rerun this script."
  exit 1
fi
if ! command -v cmake >/dev/null 2>&1; then
  echo "Install CMake from https://cmake.org/download/ (or your trusted package manager), then rerun."
  exit 1
fi
# Unix Makefiles also works with the Xcode Command Line Tools alone.
arch="$(uname -m)"
cmake -S . -B build-local -G 'Unix Makefiles' -DCMAKE_BUILD_TYPE=Release -DCMAKE_OSX_ARCHITECTURES="$arch" -DCMAKE_OSX_DEPLOYMENT_TARGET=12.0
cmake --build build-local --config Release --target Util02_VST3 --parallel 3
bundle="$(find build-local -type d -name 'UTIL 02.vst3' -print -quit)"
test -d "$bundle"
codesign --force --deep --sign - "$bundle"
codesign --verify --deep --strict --verbose=2 "$bundle"
mkdir -p output
ditto -c -k --sequesterRsrc --keepParent "$bundle" output/UTIL-02-macOS.vst3.zip
echo "Plugin package: $PWD/output/UTIL-02-macOS.vst3.zip"
open "$PWD/output"
