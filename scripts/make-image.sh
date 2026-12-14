#!/usr/bin/env bash
# Build a ready-installed CouchOS disk image (out/couchos-<date>.img) to write straight onto a
# drive with Rufus (DD mode), balenaEtcher or dd. Runs inside the build container after the
# package repo has been built (see build-in-container.sh). On first start the system grows to
# fill the drive and reserves its backup space (couch-firstboot).
#
# Needs: STAGE (dir with opt/ and etc/ prepared like the live USB), OUT, IMAGE_GB, ROOT_PASSWORD.
set -euo pipefail

STAGE="${STAGE:?}"; OUT="${OUT:?}"
IMAGE_GB="${IMAGE_GB:-16}"
log() { printf '\n\033[1;35m==> %s\033[0m\n' "$*"; }
die() { echo "error: $*" >&2; exit 1; }

[[ "$IMAGE_GB" =~ ^[0-9]+$ ]] && (( IMAGE_GB >= 12 )) || die "IMAGE_GB must be a number, at least 12"
[[ -n "${ROOT_PASSWORD:-}" ]] || die "ROOT_PASSWORD is empty (build.sh asks for it)"
pacman -S --noconfirm --needed gptfdisk dosfstools mtools e2fsprogs arch-install-scripts openssl >/dev/null

# Where the kernel can't mount FAT (some build VMs), the boot files are assembled in a plain
# folder and copied into the EFI partition with mtools afterwards; no mounting needed.
ESP_STAGED=0
grep -qw vfat /proc/filesystems || modprobe vfat 2>/dev/null || ESP_STAGED=1

NAME="couchos-$(date +%Y.%m.%d)"
IMG="$OUT/$NAME.img"
PART="$IMG.part"
MNT=/tmp/couchos-image-root
LOOPS=()

DONE=0
cleanup() {
  set +e
  umount -R "$MNT" 2>/dev/null
  for l in "${LOOPS[@]}"; do losetup -d "$l" 2>/dev/null; done
  (( DONE )) || rm -f "$PART"        # never leave a half-built image that looks usable
}
trap cleanup EXIT

# Containers don't run udev: make sure a few /dev/loopN nodes exist to attach to
for n in $(seq 0 15); do [[ -e /dev/loop$n ]] || mknod -m660 "/dev/loop$n" b 7 "$n"; done

log "Creating a ${IMAGE_GB} GB image"
rm -f "$PART"
truncate -s "${IMAGE_GB}G" "$PART"
sgdisk -Z "$PART" >/dev/null
sgdisk -n1:2048:+1G -t1:ef00 -c1:EFI -n2:0:0 -t2:8300 -c2:couchroot "$PART"
sect() { sgdisk -i "$1" "$PART" | awk -v k="$2" -F': ' '$1==k {print $2+0}'; }
S1=$(sect 1 "First sector"); E1=$(sect 1 "Last sector")
S2=$(sect 2 "First sector"); E2=$(sect 2 "Last sector")

# One loop device per partition (offset + size), so no partition device nodes are needed
attach() { losetup -f --show -o $(( $1 * 512 )) --sizelimit $(( ($2 - $1 + 1) * 512 )) "$PART"; }
EFI=$(attach "$S1" "$E1"); LOOPS+=("$EFI")
ROOT=$(attach "$S2" "$E2"); LOOPS+=("$ROOT")
VOLID="$(od -An -N4 -tx4 /dev/urandom | tr -d ' \n' | tr a-f A-F)"
mkfs.fat -F32 -n EFI -i "$VOLID" "$EFI" >/dev/null
mkfs.ext4 -q -F -L couchroot "$ROOT"
mkdir -p "$MNT"
mount "$ROOT" "$MNT"
if (( ESP_STAGED )); then
  echo "(this kernel can't mount FAT: boot files are staged and copied in with mtools)"
  mkdir -p "$MNT/boot"
else
  mount --mkdir "$EFI" "$MNT/boot"
fi

log "Installing CouchOS into the image"
HASH="$(printf '%s' "$ROOT_PASSWORD" | openssl passwd -6 -stdin)"
COUCH_IMAGE=1 COUCH_TARGET="$MNT" COUCH_SRC_OPT="$STAGE/opt/couchos" COUCH_SRC_ETC="$STAGE/etc/couchos" \
COUCH_PACMAN_BASE="$STAGE/pacman.conf" COUCH_ROOT_HASH="$HASH" COUCH_ESP_STAGED="$ESP_STAGED" \
  bash "$STAGE/couch-install"

if (( ESP_STAGED )); then
  need=$(du -sm "$MNT/boot" | cut -f1)
  (( need < 1000 )) || die "boot files ($need MB) don't fit the 1 GB EFI partition"
  mcopy -s -o -i "$EFI" "$MNT/boot/"* ::/
  mdir -i "$EFI" ::/EFI/BOOT | grep -qi bootx64 || die "copying boot files into the EFI partition failed"
  find "$MNT/boot" -mindepth 1 -delete           # /boot is the EFI partition's mount point again
  echo "UUID=${VOLID:0:4}-${VOLID:4:4}  /boot  vfat  rw,relatime,fmask=0022,dmask=0022,codepage=437,iocharset=ascii,shortname=mixed,utf8,errors=remount-ro  0 2" >> "$MNT/etc/fstab"
fi

# The image's fstab must not point at the build container's loop devices: genfstab -U wrote
# UUIDs, which travel with the filesystems. Double-check that nothing else slipped in.
sed -i '/^#.*\/dev\/loop/d' "$MNT/etc/fstab"      # genfstab's comments name the build's loop devices
grep -v '^\s*#' "$MNT/etc/fstab" | grep -q '/dev/loop' && die "fstab refers to a loop device"
if (( ESP_STAGED )); then
  mdir -i "$EFI" ::/loader/entries | grep -qi "couchos-main" || die "boot entries missing"
  grep -q ' /boot ' "$MNT/etc/fstab" || die "fstab has no /boot line"
else
  [[ -f "$MNT/boot/EFI/BOOT/BOOTX64.EFI" ]] || die "systemd-boot's removable-media loader is missing"
  ls "$MNT"/boot/loader/entries/couchos-main+3.conf >/dev/null || die "boot entries missing"
fi

USED=$(df --output=pcent "$MNT" | tail -1 | tr -dc 0-9)
log "Root filesystem ${USED}% full (it grows to the whole drive on first start)"
(( USED < 95 )) || die "the image is too small; rerun with IMAGE_GB=$(( IMAGE_GB + 4 ))"

# Zero free space so the image compresses well
fstrim -v "$MNT" 2>/dev/null || true
umount -R "$MNT"
e2fsck -fy "$ROOT" >/dev/null || true
for l in "${LOOPS[@]}"; do losetup -d "$l"; done
LOOPS=()

mv "$PART" "$IMG"
DONE=1
if [[ "${COMPRESS:-1}" == 1 ]] && command -v xz >/dev/null; then
  log "Compressing (Rufus and Etcher read .img.xz directly)"
  xz -T0 -3 -k -f "$IMG"
fi
sha256sum "$IMG"* > "$OUT/$NAME.sha256"
log "Disk image written: $IMG"
