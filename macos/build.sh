#!/bin/sh
set -u
REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$REPO_ROOT"
mkdir -p work

if ! command -v xcrun >/dev/null 2>&1; then
  echo "macOS Swift toolchain (xcrun) not found; skipping optional native helpers."
  exit 0
fi

build_helper() {
  name="$1"
  src="$2"
  out="$3"
  shift 3
  if xcrun swiftc -module-cache-path /tmp/swift-cache "$@" "$src" -o "$out" 2>/dev/null; then
    echo "Built $out"
  else
    echo "Skipped $name ($src requires a newer macOS SDK or Xcode Command Line Tools)"
  fi
}

build_helper "Speak" "macos/Speak.swift" "work/speak"
build_helper "PlayDevice" "macos/PlayDevice.swift" "work/play_device"
build_helper "Transcribe" "macos/Transcribe.swift" "work/transcribe" -parse-as-library
build_helper "Planner" "macos/Planner.swift" "work/planner" -parse-as-library
