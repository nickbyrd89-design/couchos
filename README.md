# CouchOS

A couch console built on Arch Linux. It boots straight into **Foxhaven**, a custom
controller-driven front end (dark private-theater style, crimson fox-fire, soft gold), that shows **Steam, Epic, GOG, Amazon, Lutris and retro ROMs in one
library**, on an NVIDIA RTX 2060 (Turing) using NVIDIA's open kernel modules.

```
power on → systemd-boot → greetd autologin → gamescope → Foxhaven (Chromium kiosk ↔ couch-ui)
                                                  ├─ Steam      (steam://rungameid)
                                                  ├─ Epic/GOG/Amazon (Heroic --no-gui)
                                                  ├─ Lutris     (lutris:rungameid)
                                                  ├─ ROMs       (RetroArch cores)
                                                  └─ Apps       (Moonlight, stores, refresh)
```

## Graphics hardware

One USB stick covers every vendor. At boot `couch-gpu` detects the hardware; the installer
then puts the right driver on disk.

| Graphics | Live USB | Installed to disk |
|---|---|---|
| NVIDIA RTX 20xx and newer, GTX 16xx | Full (NVIDIA open driver) | Full (NVIDIA open driver) |
| NVIDIA GTX 9xx / 10xx, Titan V | Basic (nouveau) | Full with NVIDIA 580 legacy driver* |
| NVIDIA GTX 7xx and older | Basic (nouveau) | Basic (nouveau): no current NVIDIA driver supports them |
| AMD Radeon (GCN and newer) | Full (Mesa RADV) | Full (Mesa RADV) |
| Intel (UHD/Iris Xe, Arc) | Full (Mesa ANV) | Full (Mesa ANV) |
| AMD BC-250 | Full + GPU governor* | Full + GPU governor* |
| Laptops with two GPUs | Uses the integrated GPU for display | Both drivers installed |

\* Built from the AUR into the USB's local repository. If that build fails the ISO still builds
and the installer falls back (nouveau, or the BC-250 at a fixed 1500 MHz) and says so.

"Basic" means the console works but games run slowly; Settings → System shows the mode. If
gamescope can't start at all on a GPU (very old cards, virtual machines), the session switches
to the simpler `cage` compositor after three tries, so you still get Foxhaven instead of a black
screen. Force it with `COUCH_COMPOSITOR="cage"` in `couchos.conf`.

### AMD BC-250 notes

- Mesa 25.1+ is required for its GPU; Arch ships newer. The GPU governor
  (`cyan-skillfish-governor-smu`) is enabled automatically on a BC-250; without it the GPU is
  stuck at 1500 MHz. Settings → System shows whether it's running.
- The board has a single DisplayPort output: use a passive DP→HDMI adapter for a TV.
- Follow the community guide for BIOS (version, VRAM split, IOMMU off) and cooling. The guides
  warn against kernels 6.15.0–6.15.6 and 6.17.8–6.17.10; current Arch kernels are newer.
- Detection uses the GPU's PCI ids `1002:13fe` / `1002:143f`. Check with `lspci -nn | grep VGA`;
  if yours differs, add it to `BC250_IDS` in `couch-gpu`.

## What runs by itself

Nothing here needs setting up; the installer turns it all on.

**Every boot**
| What | Why |
|---|---|
| `couchos-gpu` | Detects the graphics card; nouveau "basic" mode for old NVIDIA on the USB; starts the BC-250 governor |
| `couchos-tune` | PowerTOP auto-tune, then undoes what hurts a console (see Power) |
| `power-profiles-daemon` | *Balanced* on the menus, *performance* while a game runs (switched by couch-ui) |
| zram swap | Compressed swap in RAM, tuned per the Arch wiki |
| `couch-sync` | Rescans every store and ROM folder (once per boot, and after you close a store app) |
| NetworkManager, Bluetooth, time sync | Wi-Fi with power saving off, faster controller reconnects, correct clock |
| `couchos-boot-rearm` | Re-arms the automatic boot fallback after a good boot |

**On a schedule (installed system)**
| Timer | Does |
|---|---|
| `fstrim.timer` | Weekly SSD TRIM |
| `paccache.timer` | Weekly cleanup of old downloaded packages (keeps the last 3) |
| `reflector.timer` | Weekly refresh of the fastest Arch mirrors, so updates don't fail on dead mirrors |
| journald limit | Logs capped at 300 MB |
| `systemd-boot-update` | Keeps the boot loader current after updates |

### Power

- **PowerTOP auto-tune** runs at every boot, with exceptions a console needs: USB devices never
  autosuspend (`usbcore.autosuspend=-1` plus a udev rule for hot-plugged devices), network cards
  and USB host controllers stay fully powered, and audio codec power-saving is off (it pops on HDMI).
  Turn it off with `COUCH_POWER_TUNE=0`.
- **Waking up:** controllers, keyboards, the Xbox wireless adapter and Bluetooth adapters can wake
  the console from sleep; USB drives can't. Bluetooth wake depends on the adapter, and the power
  button always works. Settings are re-applied after every wake-up.
- **Idle:** on the Foxhaven menus the screen dims after 10 minutes and the console sleeps after
  1 hour (Settings → Power, or `COUCH_IDLE_DIM` / `COUCH_IDLE_SLEEP`). It never dims or sleeps while
  a game runs, and it waits for downloads (Steam, Heroic, updates) and library scans to finish.
- **Games** get NVIDIA's/AMD's full clocks via the *performance* profile and the gaming sysctls
  SteamOS uses (`vm.max_map_count`, split-lock mitigation off).

### Updates

Arch is a rolling release, so updates are kept **manual but easy**: the console checks twice a
day (a private copy of the package list, so checking can never leave the system half-updated)
and shows "N updates available" in Settings → System. Nothing installs on its own.

Pressing it runs `couch-admin update`:

1. **Backs up the system first** (see below). If that fails it carries on only when a backup
   from the last 7 days already exists.
2. **Checks:** refuses on the live USB, during a game, with less than 3 GB free (or a
   nearly full boot partition), or without internet; clears a lock left by an interrupted update.
3. **Shows Arch news** posted since your last update before you confirm, because occasionally a
   post asks for a manual step.
4. **Signing keys first** (`archlinux-keyring`), then the full `pacman -Su`: never a partial
   upgrade. If pacman hits a conflict, it stops without changing anything.
5. **Console apps from the AUR** (Heroic, ES-DE, BC-250 governor, NVIDIA 580 legacy; Moonlight now comes from Arch itself)
   are rebuilt on the console by `couch-aur` when the AUR has a newer version *or* when a
   library update stopped the program from starting. Builds run as the unprivileged
   `couchbuild` account; a failed build keeps the old version and is retried next time.
6. **Driver check:** with NVIDIA's DKMS driver, if it didn't build for the new main kernel the
   console switches itself to the backup kernel, and back again once a later update fixes it.
7. **Restart prompt** when the kernel, drivers, Mesa, systemd or glibc changed. Settings shows
   "Restart to finish updating" until you do (new devices may not work until then).

While an update runs the console won't sleep, shut down or restart. Foxhaven itself (couch-ui,
the scripts, the UI) only uses files Arch packages never touch, the Python standard library,
Chromium and python-evdev, so system updates don't overwrite or break it. Config files Arch
ships (greetd, Bluetooth, reflector, mkinitcpio) keep CouchOS's version; Arch's new default
lands next to it as a `.pacnew` file. Settings → System → *Start with* lets you pick the backup
kernel by hand. Log: `/var/log/couchos-update.log`.

### Backups & rollback

The installer sets aside backup space (20 GB unless you choose otherwise, minimum 5) as a
pre-allocated file, `/var/lib/couchos-backup/backup.img`, so games can never eat it. It's only
mounted while a backup or restore is running. Change it any time in **Settings → Backups → Backup
space** (or `couch-admin backup size <GB>`); shrinking only happens if the backups still fit.

**What's in a backup:** the whole operating system (programs, drivers, both kernels and their boot
files, `/etc`, installed AUR apps) plus CouchOS's own settings: players, names, library history
and ES-DE settings. **Not included:** games, saves, Steam/Heroic/Lutris libraries, ROMs, caches
and logs. Those can be downloaded again, and a restore never touches them.

**When:** weekly, and right before every system update. A backup is only taken while the system
is *known to be working*: Foxhaven started properly this boot, no update is waiting for a
restart, and the console isn't running on a fallback kernel. So a broken state doesn't get saved
over a good one. Backups share unchanged files (hard links): the first is about 8–10 GB, later
ones only cost what changed.

**What's kept** (up to 10 backups; the oldest unprotected ones go first when space runs low):

- the **newest** backup;
- the one taken **right before the last update**;
- a **proven** one: a backup that has kept working for 14+ days and at least 3 good starts. It is
  only replaced once a newer backup has *also* proven itself for 14 days, so a fault that sneaks
  in gets noticed long before the last good copy is gone;
- the newest backup that's **30+ days old**, while there's room;
- anything you **pin** (kept forever until you unpin it).

So a problem you notice within 14 days can always be rolled back, up to about 30 days usually
can, and pinning keeps a known-good state for as long as you want.

**Restoring:** pick a backup in Settings → Backups → *Restore this backup*. The console restarts
into a small restore mode, puts the system and settings back, and restarts again (a few minutes).
`couch-admin backup restore <id|newest|proven>` does the same from a shell.

Logs: `/var/log/couchos-backup.log`; each restore also writes `restore.log` into the backup
space. Note that the backup lives on the same disk, so it protects against bad updates and broken
settings, not a failing drive.

### If something goes wrong

- **A bad update:** the installed system has two kernels. If the main one fails to boot three
  times in a row, the console starts the backup (LTS) kernel by itself; Settings → System says so.
  The next system update gives the main kernel fresh tries. NVIDIA drivers are built for both
  kernels (DKMS).
- **Both kernels fail:** after three failed starts on each, the console boots **restore mode**
  and rolls back to the newest backup by itself; if that doesn't come up healthy either, it rolls
  back to the proven one. If that fails too, it stops at a root emergency shell rather than loop.
- **Boot menu:** hold **Space** while powering on (a keyboard is needed) for CouchOS, CouchOS
  (backup kernel), Restore last backup, and a root maintenance shell.
- **Graphics won't start:** after three failed starts the session switches to the simpler `cage`
  compositor, so Foxhaven still appears.
- **Front end crashes:** it restarts by itself; after five quick crashes it falls back to Steam Big
  Picture.
- **Logs:** `~/.local/state/couchos/` and `journalctl -b`.

## Project layout

| Path | What it is |
|---|---|
| `build.sh` | Builds the ISO in an Arch container (Docker or Podman) |
| `scripts/build-in-container.sh` | AUR → local repo, releng + overlay, mkarchiso |
| `scripts/make-image.sh` | Ready-installed disk image: partitions an image file and runs `couch-install` in image mode |
| `profile/packages.x86_64` | Official-repo packages added to the image |
| `profile/aur.txt` | AUR packages (Heroic, ES-DE, NVIDIA 580 legacy, BC-250 governor), with `optional` / `repo-only` flags |
| `profile/couchos-release.conf` | ISO name/branding |
| `profile/airootfs/` | Files layered onto the system |
| `…/etc/couchos/couchos.conf` | Session settings (resolution, HDR, Steam autostart) |
| `…/usr/local/bin/couch-session` | Starts gamescope (greetd runs this) |
| `…/usr/local/bin/couch-shell` | Inside gamescope: sync, Steam, keeps ES-DE alive |
| `…/usr/local/bin/couch-sync` | Unifies Steam/Heroic/Lutris/ROMs into `library.json` (+ ES-DE fallback) |
| `…/usr/local/bin/couch-ui` | Local service for the front end: library, launch, settings, players |
| `…/usr/lib/couchos/pads.py` | Controller manager: player seats, virtual pads in player order, rumble, quit combo |
| `…/usr/share/couchos/ui/` | Foxhaven front end (HTML/CSS/JS, fonts, art) |
| `…/usr/local/bin/couch-launch` | Starts a game from its `.couch` stub |
| `…/usr/local/bin/couch-install` | Installs to a disk, with the right graphics driver for the machine (or into a disk image) |
| `…/usr/local/bin/couch-firstboot` | First start of a disk image: fill the drive, reserve backup space, BC-250 governor |
| `…/usr/local/bin/couch-gpu` | Detects graphics hardware at boot; used by the installer |
| `…/usr/local/bin/couch-tune` | Console-safe PowerTOP tuning (boot + after resume) |
| `…/usr/local/bin/couch-bootcheck` | Automatic boot fallback (re-arm / reset after updates) |
| `…/usr/local/bin/couch-admin` | The only root helper: safe system update, time zone, power profile, kernel choice |
| `…/usr/local/bin/couch-aur` | Rebuilds the console's AUR apps during updates (unprivileged build account) |
| `…/etc/skel/ES-DE/` | ES-DE custom systems + default settings |

## Build

On any Linux machine with Docker or Podman and ~20 GB free:

```bash
./build.sh            # live USB installer ISO, in out/
./build.sh image      # ready-installed disk image to write straight onto an SSD
./build.sh both
```

Flash `out/couchos-*.iso` to a USB stick (Rufus, balenaEtcher, Ventoy, or `dd`).

**On Windows:** build inside WSL2 (Ubuntu from the Microsoft Store) with Docker Desktop's
WSL2 integration turned on. Copy the project into the Linux side first (e.g. `~/couchos`, not
`/mnt/c/...`, which is slow and loses file permissions), then run `./build.sh image` there. The
finished files show up in Windows Explorer under `\\wsl$\Ubuntu\home\<you>\couchos\out`.

### Disk image: flash an SSD and boot it

`./build.sh image` asks for a **root password** (for the maintenance shell), then runs the
normal installer into a 16 GB image file (`IMAGE_GB=20 ./build.sh image` for more room).
Output: `out/couchos-<date>.img`, a compressed `out/couchos-<date>.img.xz` (Rufus and Etcher
read it directly) and `.sha256` checksums.

It's the same system the installer makes, with three differences:

- **Any graphics card:** the NVIDIA driver (Turing/RTX 20 and newer) and Mesa (AMD, Intel,
  BC-250) are both installed. Older NVIDIA cards (GTX 900/10 series) need the USB installer,
  which picks the legacy driver.
- **First start** takes a minute longer: it grows the system to fill the whole SSD, reserves
  20 GB for backups and turns on the BC-250 GPU governor if it's a BC-250. The log is in
  `/var/log/couchos-firstboot.log`. If growing ever fails, the console still starts, just with
  ~14 GB of space, and the log says why.
- Hostname `couchos`, time zone UTC (change it in Settings → System). No questions asked.

**Writing it with Rufus:**

1. Put the SSD in a **USB enclosure/adapter**. Rufus only writes to USB-attached drives; an
   SSD already inside the PC won't be listed.
2. In Rufus, open *Show advanced drive properties* and tick **List USB Hard Drives**, then pick
   the SSD under *Device*. Check the size so you don't pick the wrong drive.
3. *SELECT* → `couchos-<date>.img.xz` (or the `.img`). Rufus writes disk images in **DD mode**
   by itself; if it asks, choose DD. Press *START*. Everything on the SSD is erased.
4. Put the SSD in the console PC. In the firmware setup: **UEFI** boot, **Secure Boot off**,
   and the SSD first in the boot order (CSM/legacy boot isn't supported).

Each SSD written from the same image starts with the same root password and gets its own
machine id on its first start.

If the `emulationstation-de` (ES-DE) AUR build fails, download the ES-DE AppImage from es-de.org, save
it as `assets/ES-DE.AppImage`, delete `emulationstation-de` from `profile/aur.txt`, and rebuild.
The session uses the AppImage automatically.

## First boot (live USB)

1. Boot the USB in **UEFI** mode. The console starts on its own.
2. **Steam sign-in:** a Steam login window appears on first boot. The easiest
   controller-friendly route is Steam's **QR-code sign-in** with the Steam mobile app.
3. **Epic / GOG / Amazon:** open *Apps → Heroic*, sign in once, install games.
   *Apps → Refresh game library* puts them on the home screen. They also refresh on
   every boot.
4. **ROMs:** put them in `~/ROMs/<system>/` (`snes`, `gba`, `megadrive`, `n64`,
   `psx`, `psp`, `dreamcast`, `nes`, …). ES-DE picks them up and launches them
   with RetroArch. Some systems need BIOS files in RetroArch's `system` folder.

Maintenance shell: **Ctrl+Alt+F2**, log in as `root` (no password on the live USB).

## Install to disk (from the live USB)

**With the controller:** on the live USB, go to **Settings → System → Install CouchOS to a
drive** (a reminder pops up when the live system starts). Pick the drive (the USB stick itself,
drives in use and drives under 40 GB are refused; Windows drives are flagged), the backup space
and time zone, set a maintenance password with the on-screen keyboard, and confirm the erase.
Progress shows like a system update; then restart and take the USB stick out. Wi-Fi set up on
the live USB carries over. Needs an internet connection (it downloads the latest packages).

**From the maintenance shell** (same installer, asks its questions in text; also lets you set
the hostname):

```bash
couch-install
```

The installer checks the internet connection (connect in Settings → Network first), shows
which graphics driver it will install, asks for a disk, wipes it, installs everything with
`pacstrap`, and sets up systemd-boot. It marks the USB stick in the disk list and asks you to
type the disk name twice before erasing anything.

## Tuning

Edit `/etc/couchos/couchos.conf` (or `profile/airootfs/etc/couchos/couchos.conf`
before building):

- `GAMESCOPE_ARGS="-f -W 3840 -H 2160 -r 60 --hdr-enabled"` for a 4K HDR TV
- `COUCH_START_STEAM=0` if you don't use Steam
- `COUCH_FRONTEND="steam -gamepadui"` to use Steam's UI instead

Logs live in `~/.local/state/couchos/` (`frontend.log`, `launch.log`, `sync.log`, …).

## Foxhaven front end

| Screen | What it does |
|---|---|
| **Home** | Library · Games · **Play** (resumes your last game) · Media · Settings, plus Now Playing, Quick Resume and live GPU status |
| **Library** | Every game from every store in one grid; filter chips per store, X toggles Recent / A–Z |
| **Detail** | Description, genre, developer, release, rating, framed hero art, Play |
| **Games** | Browse by store or Retro |
| **Media** | Moonlight, Steam Big Picture, Heroic, Lutris, RetroArch |
| **Settings** | Network, Bluetooth, Audio, Display, Controllers, Library, System, Power (details below) |

Controls: **D-pad/stick** move · **A** select · **B** back · **X** sort · **Y** favorite ·
**LB/RB** switch sections · **Start** power menu. **Hold Select + Start (or Guide) for 1.5 s to quit
the running game** and return to Foxhaven. Keyboard works too (arrows, Enter, Esc, Q/E, X, Y, P).

### Players (up to 8)

- Every controller is recognised (Bluetooth address, or USB model + port) and keeps its player
  number across reboots. Player numbers show as coloured dots in the top bar; a new controller
  gets a toast saying which player it became.
- **Select** (or Settings → Controllers → Who's playing) opens **Who's Playing**: press any button
  to light up your controller's card, then press **◀ ▶ on your own controller** to choose 1–8.
  Taking a seat that's in use swaps the two. Controllers that are switched off keep their seat
  (dashed outline), and a guest's controller won't take a regular's usual seat.
- Settings → Controllers also lets you rename players (shown on the cards and top bar), move a
  controller to a specific player, make one rumble so you can find it, or forget an old one.

**How games get the order:** while a non-Steam game or emulator runs, Foxhaven hides the real
controllers and gives the game virtual ones created in player order (same name and model, so
button layouts still match; rumble passes through). RetroArch additionally gets explicit
per-player assignments, and SDL's direct HID access is switched off for those launches so
games can't bypass the order. **Steam games are left alone:** Steam reads controllers directly
and keeps its own order, so set the order inside Steam if needed. Turn the whole thing off
with Settings → Controllers → *Keep player order in games* if a particular game misbehaves.

Tip: connect everyone's controllers *before* launching a party game. A controller that joins
mid-game still works, but games usually number it last.

### Apps, Firefox and your own programs

The **Apps** tab holds Firefox, Files (the Thunar file manager), Moonlight, Steam Big Picture,
Heroic, RetroArch, Discord once it's installed, and anything you add yourself. Firefox and Files
are the only places meant for a **mouse and keyboard**. Close them with **Ctrl+Q**, or hold the
Guide button (Select+Start) as with any game.

- **Downloading:** Firefox saves to `~/Downloads` without asking. It starts with uBlock Origin
  (download sites are full of fake buttons; remove it in Firefox's add-ons if you like) and
  toolbar links to Discord and a Hookshot search.
- **Files** has Downloads, Programs, Games, ROMs and the Windows C: drive in its sidebar. USB
  drives show up there too. Right-click an archive → *Extract here*; right-click a program →
  **Add to Foxhaven as a game / as an app**.
- **Add a program** (Apps tab, or Settings → Library) lists what it finds, newest first, in
  Downloads, Programs, Games and the Windows C: drive, plus installed Flatpak/desktop apps.
  Pick one, choose *game* (Library → **PC Ports**) or *app* (Apps tab), and name it.
  Zip/7z/rar/tar archives can be unpacked from the same list into `~/Programs/<name>/`
  (archives that try to write outside that folder are refused).

| File | Runs as |
|---|---|
| `.AppImage` | directly (made executable for you; `fuse2` is installed). Hookshot's Linux build is one |
| Linux program (no extension, `.x86_64`, `.bin`, `.run`) | directly, from its own folder |
| `.sh` | with bash, from its own folder |
| `.exe` | through **Proton** (`umu-run`, no Steam needed). All Windows programs share one C: drive, `~/Games/Windows`, so an installer (e.g. a `…Setup.exe` builder) and the program it installs see the same files. The first start downloads Proton (needs internet) |
| `.desktop` | an installed app (Flatpak or Arch package) |

**Settings → Library → Your programs:** start, rename, move between Library and Apps, pick a
cover picture (any PNG/JPG/WebP in Downloads, Pictures, Programs or Games; a wide image looks
best), open its folder in Files, or remove it from the menu (the files stay). The list lives in
`~/.config/couchos/custom.json`, which the system backups include; the programs themselves are
in your home folder and aren't backed up (download them again if needed).

**Discord:** *Get Discord* installs it from Arch's own repositories as part of a normal system
update (backup first, never a partial update), so it's then kept up to date with the system.
Removing it is in Settings → Library. Only allowlisted apps can be installed this way.

**Hookshot / Longshot and other recomps:** download the Linux AppImage if the release has one
and add it as a game. If a release is Windows-only, add its `.exe` (or run the builder's
`Setup.exe` first, then add the installed program from the C: drive). These builders ask for
your own game files through a file dialog, so point it at wherever you copied them (a USB
drive works). They're heavy: about 60 GB free, Vulkan 1.3 with mesh shaders (an RTX 2060 has
them), 16 GB RAM.

### Signing in to your stores

**Settings → Accounts** (the first page of Settings) shows whether Steam, Epic Games, GOG and
Amazon Games are signed in, and opens the right place to sign in:

- **Steam** opens Big Picture. Scan the QR code with the Steam app on your phone, or type your
  account name and password. The first start downloads a Steam update (a few minutes).
- **Epic, GOG, Amazon** open Heroic: *Manage Accounts* in its left-hand menu, then log in. Those
  sign-in pages need a mouse and keyboard; it's a one-time job.

Hold the Guide button to come back (Ctrl+Q also closes Heroic). Games appear in the Library by
themselves; Settings → Library → Refresh if one is missing. An empty Library or home screen
points here too.

### Settings (all controller-driven)

| Section | What you can do | Under the hood |
|---|---|---|
| Network | Wi-Fi on/off, scan, join (on-screen keyboard for passwords), forget; see IP | NetworkManager (`nmcli`) |
| Bluetooth | On/off, search 12 s, pair + trust + connect, remove | BlueZ (`bluetoothctl`) |
| Audio | Output device (HDMI/soundbar/headphones), volume, mute | PipeWire (`wpctl`) |
| Display | Resolution (from the TV's real modes), refresh rate, HDR, VRR, apply | Saved to `~/.config/couchos/couchos.conf`; gamescope restarts with them |
| Controllers | Who's playing, per-controller player number, names, rumble-to-find, order on/off | `pads.py` (evdev + uinput) |
| System | System update with live log, time zone, restart interface, version/GPU/driver/IP/storage | `sudo couch-admin` (see Security) |
| Accounts | Steam / Epic / GOG / Amazon sign-in status, opens Steam or Heroic to sign in | `/api/accounts` |
| Library | Refresh, front end, ROM folder, **your programs** (add, rename, Library/Apps, cover picture, remove), Discord | `couch-sync`, `/api/custom` |
| Backups | Backup space, weekly on/off, back up now, restore / pin / delete each backup | `sudo couch-admin backup` → `couch-backup` |
| Power | Sleep, restart, shut down | `systemctl` |

The library also rescans by itself after you close Heroic, Lutris or Steam Big Picture, so games
installed there show up without a manual refresh.

### Security

- `couch-ui` listens on `127.0.0.1` only and answers only requests addressed to that name
  (blocks DNS-rebinding). Changes also need an `X-Couch` header, which a web page elsewhere on
  the console (a store sign-in page, a launcher's browser) can't send. Every value from the UI
  is checked (Bluetooth addresses, resolutions, time zones) and commands run without a shell.
- Files the installer copies onto the disk are owned by root, so the console user can't edit
  the scripts that `sudo` allows.
- The console user can run exactly one thing as root, `/usr/local/bin/couch-admin`, which accepts
  only `update`, `timezone <Area/City>`, `profile <name>` and `kernel <main|backup>`
  (`/etc/sudoers.d/couchos`). It ignores any `COUCH_*` overrides when run through sudo.

While a game runs, the UI ignores input and stops its animations so the GPU belongs to the game.

**Try it on any computer:** open `profile/airootfs/usr/share/couchos/ui/index.html` in a browser.
With no couch-ui service, it runs in demo mode with a made-up library.

**Names:** set `COUCH_BRAND`, `COUCH_TAGLINE` and `COUCH_PLAYERS="You,Them"` in `couchos.conf`.

**Art:** everything lives in `ui/assets/`. Swap any file with the same name to restyle the console.
The fox, flame and frame art was made by Grok and then cut out of its checkerboard background with
`tools/dechecker.py` (`python3 tools/dechecker.py in.jpg out.webp --crop`). If the painted foxes
are missing, a vector fox is drawn instead.

**Metadata:** Steam descriptions/genres/ratings come from the Steam store (cached in
`~/.cache/couchos/meta`); Heroic art and descriptions come from Heroic's own cache; ROM art is
read from ES-DE's `downloaded_media` folder if you've scraped there.

## Make it look like *yours*

- **ES-DE fallback theme:** In ES-DE, open *UI Settings → Theme* and pick a theme, or download one
  with ES-DE's theme downloader. The custom systems are named `steam`, `epic`, `gog`,
  `amazon`, `lutris` and `apps`, so a theme can give each its own art.
- **Cover art:** Steam covers come from Steam's own cache. For everything else, use
  ES-DE's scraper from the main menu.

## Known gaps / roadmap

- [ ] Plymouth boot splash with a custom logo
- [ ] On-screen keyboard inside Heroic/Steam web sign-ins (Foxhaven's own keyboard covers Wi-Fi and search)
- [ ] Program windows have no title bar under gamescope: dialogs work, but you can't drag windows around
- [ ] Heroic GOG/Amazon titles fall back to folder names if Heroic's cache format changes

NVIDIA drivers don't work in a VM, so test on the real machine from the USB.
