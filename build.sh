#!/usr/bin/env bash
# Build CouchOS inside an Arch Linux container. Works on any Linux host (or WSL2) with Docker
# or Podman. Output lands in ./out/
#
#   ./build.sh          live USB installer ISO
#   ./build.sh image    ready-installed disk image to write straight onto an SSD (Rufus DD mode)
#   ./build.sh both
#
# Image options (environment): IMAGE_GB=16 (image size; it grows to the drive on first start),
# ROOT_PASSWORD=... (asked for if not set), COMPRESS=0 to skip the .img.xz copy.
set -euo pipefail

BUILD_WHAT="${1:-iso}"
case "$BUILD_WHAT" in iso|image|both) ;; *) echo "usage: $0 [iso|image|both]" >&2; exit 2 ;; esac

cd "$(dirname "$(readlink -f "$0")")"

ENGINE="${ENGINE:-}"
if [[ -z "$ENGINE" ]]; then
  if command -v podman >/dev/null; then ENGINE=podman
  elif command -v docker >/dev/null; then ENGINE=docker
  else
    echo "Need docker or podman installed." >&2
    exit 1
  fi
fi

mkdir -p out

if [[ "$BUILD_WHAT" != iso && -z "${ROOT_PASSWORD:-}" ]]; then
  echo "The disk image needs a root password (for the maintenance shell on Ctrl+Alt+F2)."
  while true; do
    read -rsp "Root password: " ROOT_PASSWORD; echo
    read -rsp "Again: " p2; echo
    [[ -n "$ROOT_PASSWORD" && "$ROOT_PASSWORD" == "$p2" ]] && break
    echo "Empty or different, try again."
  done
fi
export ROOT_PASSWORD BUILD_WHAT IMAGE_GB="${IMAGE_GB:-16}" COMPRESS="${COMPRESS:-1}"

# mkarchiso needs root and mount namespaces, hence --privileged.
"$ENGINE" run --rm --privileged \
  -v "$PWD":/build \
  -e HOST_UID="$(id -u)" -e HOST_GID="$(id -g)" \
  -e BUILD_WHAT -e ROOT_PASSWORD -e IMAGE_GB -e COMPRESS \
  docker.io/library/archlinux:latest \
  bash /build/scripts/build-in-container.sh

echo
echo "Done:"
ls -lh out/*.iso out/*.img out/*.img.xz 2>/dev/null || true
