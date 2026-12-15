#!/usr/bin/env bash
# Runs inside archlinux:latest. Builds AUR packages into a local repo,
# layers the CouchOS overlay on top of Arch's "releng" profile, then runs mkarchiso.
set -euo pipefail

SRC=/build
WORK=/tmp/couchos
REPO="$WORK/repo"
PROFILE="$WORK/profile"
KPARAMS="nvidia_drm.modeset=1 nvidia_drm.fbdev=1 usbcore.autosuspend=-1 quiet splash"

source "$SRC/profile/couchos-release.conf"

log() { printf '\n\033[1;35m==> %s\033[0m\n' "$*"; }

enable_multilib() {
  # Uncomment the [multilib] block in a pacman.conf
  sed -i '/^#\[multilib\]/,/^#Include/ s/^#//' "$1"
}

BUILD_WHAT="${BUILD_WHAT:-iso}"     # iso | image | both
log "Preparing build container"
# A [couchos-local] section left by an earlier run would point at a repo that no longer exists
sed -i '/^\[couchos-local\]/,/^Server/d' /etc/pacman.conf
# The installer starts from Arch's stock pacman.conf. The container image's copy skips man
# pages, locales and more (NoExtract) to stay small; a console needs those, so drop the lines.
sed -E '/^\s*(NoExtract|NoUpgrade)\s*=/d; /^\[couchos-local\]/,/^Server/d' /etc/pacman.conf > /tmp/pacman.conf.pristine
enable_multilib /etc/pacman.conf
pacman -Syu --noconfirm --needed archiso base-devel git
useradd -m builder 2>/dev/null || true
echo 'builder ALL=(ALL) NOPASSWD: ALL' > /etc/sudoers.d/builder

rm -rf "$WORK"
mkdir -p "$REPO" "$WORK/aur"
chown -R builder: "$WORK"

log "Building AUR packages"
# The local repo is also visible to the build container, so an AUR package can depend
# on one built earlier in aur.txt.
# start with an empty repository database (repo-add won't create one without packages)
tar -czf "$REPO/couchos-local.db.tar.gz" -T /dev/null
ln -sf couchos-local.db.tar.gz "$REPO/couchos-local.db"
cat >> /etc/pacman.conf <<EOF

[couchos-local]
SigLevel = Optional TrustAll
Server = file://$REPO
EOF
pacman -Sy --noconfirm

# AUR repos are per package *base*; ask the AUR which base a package name belongs to.
aur_base() {
  curl -fsS "https://aur.archlinux.org/rpc/v5/info?arg%5B%5D=$1" \
    | grep -o '"PackageBase":"[^"]*"' | head -1 | cut -d'"' -f4
}

ISO_AUR=()      # AUR package names that go on the live USB
FAILED=()       # optional packages that didn't build
declare -A BUILT_BASE=()
while read -r pkg flags; do
  [[ -z "$pkg" || "$pkg" == \#* ]] && continue
  optional=0; repo_only=0
  [[ " $flags " == *" optional "* ]] && optional=1
  [[ " $flags " == *" repo-only "* ]] && repo_only=1
  base="$(aur_base "$pkg" || true)"; base="${base:-$pkg}"
  log "AUR: $pkg (base $base)$( ((optional)) && echo ', optional')$( ((repo_only)) && echo ', repo-only')"

  if [[ -z "${BUILT_BASE[$base]:-}" ]]; then
    ok=1
    rm -rf "$WORK/aur/$base"
    sudo -u builder git clone --depth 1 "https://aur.archlinux.org/${base}.git" "$WORK/aur/$base" || ok=0
    if (( ok )); then
      # -s installs dependencies from the official repos *and* from couchos-local
      ( cd "$WORK/aur/$base" && sudo -u builder makepkg -s --noconfirm --needed ) || ok=0
    fi
    if (( ok )) && compgen -G "$WORK/aur/$base/*.pkg.tar.zst" >/dev/null; then
      cp "$WORK/aur/$base"/*.pkg.tar.zst "$REPO/"
      repo-add -q -n "$REPO/couchos-local.db.tar.gz" "$REPO"/*.pkg.tar.zst
      pacman -Sy --noconfirm >/dev/null
      BUILT_BASE[$base]=1
    else
      BUILT_BASE[$base]=failed
    fi
  fi

  if [[ "${BUILT_BASE[$base]}" == failed ]] || ! pacman -Si "couchos-local/$pkg" >/dev/null 2>&1; then
    if (( optional )); then
      echo "WARNING: optional AUR package '$pkg' did not build; continuing without it" >&2
      FAILED+=("$pkg"); continue
    fi
    echo "ERROR: required AUR package '$pkg' did not build" >&2; exit 1
  fi
  (( repo_only )) || ISO_AUR+=("$pkg")
done < "$SRC/profile/aur.txt"
printf '%s\n' "${ISO_AUR[@]}" > "$WORK/iso-aur.txt"

log "Assembling profile from releng"
cp -r /usr/share/archiso/configs/releng "$PROFILE"

# Our files on top of releng's
cp -rT "$SRC/profile/airootfs" "$PROFILE/airootfs"

# Package list = releng + ours + whatever we built from the AUR
{
  echo
  echo "## ---- CouchOS ----"
  grep -v '^\s*#' "$SRC/profile/packages.x86_64" | sed '/^\s*$/d'
  cat "$WORK/iso-aur.txt"
} >> "$PROFILE/packages.x86_64"

# pacman.conf used to build the image: multilib + local AUR repo
enable_multilib "$PROFILE/pacman.conf"
cat >> "$PROFILE/pacman.conf" <<EOF

[couchos-local]
SigLevel = Optional TrustAll
Server = file://$REPO
EOF

# Ship the local repo, the package list and our overlay so couch-install
# can reproduce the live system on disk.
mkdir -p "$PROFILE/airootfs/opt/couchos"
cp -r "$REPO" "$PROFILE/airootfs/opt/couchos/repo"
# the AUR list travels with the system so updates can rebuild those apps on the console
cp "$SRC/profile/aur.txt" "$PROFILE/airootfs/etc/couchos/aur.txt"
{ grep -v '^\s*#' "$SRC/profile/packages.x86_64" | sed '/^\s*$/d'; cat "$WORK/iso-aur.txt"; } \
  > "$PROFILE/airootfs/etc/couchos/packages.txt"
# root-owned in the archive: these files are extracted as root onto the installed system
tar -C "$SRC/profile/airootfs" --owner=0 --group=0 --numeric-owner -cf "$PROFILE/airootfs/opt/couchos/overlay.tar" .

# Optional: drop an ES-DE AppImage in assets/ if the AUR build gives you trouble
if [[ -f "$SRC/assets/ES-DE.AppImage" ]]; then
  cp "$SRC/assets/ES-DE.AppImage" "$PROFILE/airootfs/opt/couchos/ES-DE.AppImage"
fi

log "Customizing boot + services"
# releng autologins root on tty1; greetd owns tty1 instead
rm -rf "$PROFILE/airootfs/etc/systemd/system/getty@tty1.service.d"
ln -sf /dev/null "$PROFILE/airootfs/etc/systemd/system/getty@tty1.service"
ln -sf /usr/lib/systemd/system/greetd.service "$PROFILE/airootfs/etc/systemd/system/display-manager.service"
mkdir -p "$PROFILE/airootfs/etc/systemd/system/multi-user.target.wants"
for unit in couchos-user couchos-gpu couchos-tune; do
  ln -sf "/etc/systemd/system/$unit.service" "$PROFILE/airootfs/etc/systemd/system/multi-user.target.wants/$unit.service"
done
ln -sf /usr/lib/systemd/system/power-profiles-daemon.service "$PROFILE/airootfs/etc/systemd/system/multi-user.target.wants/power-profiles-daemon.service"
# The live USB keeps time too
mkdir -p "$PROFILE/airootfs/etc/systemd/system/sysinit.target.wants"
ln -sf /usr/lib/systemd/system/systemd-timesyncd.service "$PROFILE/airootfs/etc/systemd/system/sysinit.target.wants/systemd-timesyncd.service"

# Live USB networking: NetworkManager (Wi-Fi from Settings) + Bluetooth, instead of releng's iwd/networkd
W="$PROFILE/airootfs/etc/systemd/system"
rm -f "$W/multi-user.target.wants/iwd.service" "$W/multi-user.target.wants/systemd-networkd.service" \
      "$W/sockets.target.wants/systemd-networkd.socket" "$W/network-online.target.wants/systemd-networkd-wait-online.service" \
      "$W/systemd-networkd-wait-online.service.d" -r 2>/dev/null || true
ln -sf /usr/lib/systemd/system/NetworkManager.service "$W/multi-user.target.wants/NetworkManager.service"
ln -sf /usr/lib/systemd/system/NetworkManager-dispatcher.service "$W/dbus-org.freedesktop.nm-dispatcher.service"
mkdir -p "$W/bluetooth.target.wants"
ln -sf /usr/lib/systemd/system/bluetooth.service "$W/bluetooth.target.wants/bluetooth.service"
ln -sf /usr/lib/systemd/system/bluetooth.service "$W/dbus-org.bluez.service"

# Kernel params on every live boot entry (UEFI + BIOS). The nvidia_drm ones are ignored on
# machines without NVIDIA.
sed -i "s|archisobasedir=%INSTALL_DIR%|& ${KPARAMS}|" \
  "$PROFILE"/efiboot/loader/entries/*.conf \
  "$PROFILE"/grub/*.cfg \
  "$PROFILE"/syslinux/*.cfg 2>/dev/null || true

# Name + permissions
sed -i \
  -e "s|^iso_name=.*|iso_name=\"${ISO_NAME}\"|" \
  -e "s|^iso_label=.*|iso_label=\"${ISO_LABEL}_\$(date --date=\"@\${SOURCE_DATE_EPOCH:-\$(date +%s)}\" +%Y%m)\"|" \
  -e "s|^iso_publisher=.*|iso_publisher=\"${ISO_PUBLISHER}\"|" \
  -e "s|^iso_application=.*|iso_application=\"${ISO_APPLICATION}\"|" \
  "$PROFILE/profiledef.sh"
cat >> "$PROFILE/profiledef.sh" <<'EOF'
file_permissions+=(
  ["/usr/local/bin/couch-session"]="0:0:755"
  ["/usr/local/bin/couch-shell"]="0:0:755"
  ["/usr/local/bin/couch-launch"]="0:0:755"
  ["/usr/local/bin/couch-sync"]="0:0:755"
  ["/usr/local/bin/couch-install"]="0:0:755"
  ["/usr/local/bin/couch-ui"]="0:0:755"
  ["/usr/local/bin/couch-admin"]="0:0:755"
  ["/usr/local/bin/couch-gpu"]="0:0:755"
  ["/usr/local/bin/couch-tune"]="0:0:755"
  ["/usr/local/bin/couch-bootcheck"]="0:0:755"
  ["/usr/local/bin/couch-aur"]="0:0:755"
  ["/usr/local/bin/couch-backup"]="0:0:755"
  ["/usr/local/bin/couch-health"]="0:0:755"
  ["/usr/local/bin/couch-add"]="0:0:755"
  ["/usr/local/bin/couch-firstboot"]="0:0:755"
  ["/usr/local/bin/couch-render"]="0:0:755"
  ["/usr/lib/systemd/system-sleep/couchos"]="0:0:755"
  ["/etc/sudoers.d/couchos"]="0:0:440"
  ["/usr/lib/couchos/pads.py"]="0:0:644"
)
EOF
if [[ -f "$PROFILE/airootfs/opt/couchos/ES-DE.AppImage" ]]; then
  echo 'file_permissions+=(["/opt/couchos/ES-DE.AppImage"]="0:0:755")' >> "$PROFILE/profiledef.sh"
fi

if (( ${#FAILED[@]} )); then
  log "Note: these optional AUR packages were skipped: ${FAILED[*]}"
fi

if [[ "$BUILD_WHAT" == iso || "$BUILD_WHAT" == both ]]; then
  log "Running mkarchiso (this takes a while)"
  mkarchiso -v -w "$WORK/work" -o "$SRC/out" "$PROFILE"
  log "ISO written to out/"
fi

if [[ "$BUILD_WHAT" == image || "$BUILD_WHAT" == both ]]; then
  # Stage exactly what the live USB carries, then let the real installer build the image
  STAGE="$WORK/stage"
  rm -rf "$STAGE"; mkdir -p "$STAGE/opt/couchos" "$STAGE/etc/couchos"
  cp -r "$REPO" "$STAGE/opt/couchos/repo"
  cp "$PROFILE/airootfs/opt/couchos/overlay.tar" "$STAGE/opt/couchos/"
  [[ -f "$PROFILE/airootfs/opt/couchos/ES-DE.AppImage" ]] && cp "$PROFILE/airootfs/opt/couchos/ES-DE.AppImage" "$STAGE/opt/couchos/"
  cp "$PROFILE/airootfs/etc/couchos/"{packages.txt,aur.txt,couchos.conf} "$STAGE/etc/couchos/"
  cp /tmp/pacman.conf.pristine "$STAGE/pacman.conf"
  cp "$SRC/profile/airootfs/usr/local/bin/couch-install" "$STAGE/couch-install"
  STAGE="$STAGE" OUT="$SRC/out" bash "$SRC/scripts/make-image.sh"
fi

chown -R "${HOST_UID:-0}:${HOST_GID:-0}" "$SRC/out"
