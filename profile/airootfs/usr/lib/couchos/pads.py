"""
Foxhaven controller manager.

- Recognises each controller (Bluetooth address, or USB vendor/product + port) and remembers
  which player slot (1-8) it belongs to, across reboots.
- "Assign mode" (the Who's Playing screen): each controller moves itself between slots with
  its own D-pad / left stick. Moving onto a taken slot swaps the two.
- "Ordering" (while a non-Steam game runs): physical pads are grabbed and re-created as virtual
  pads in slot order, so games number players the way you chose. Rumble is passed through.
- Quit combo: Select+Start (or Guide) held 1.5 s while a game runs calls on_quit().

Everything degrades gracefully: without python-evdev or /dev/uinput it simply does less.
"""
from __future__ import annotations

import json
import os
import re
import select
import threading
import time
from pathlib import Path

SLOTS = 8
VIRTUAL_PHYS = "couchos/vpad"
QUIT_HOLD = 1.5
# Steam Input creates virtual "Steam Virtual Gamepad" devices that mirror real controllers;
# counting them would give players phantom seats.
STEAM_VIRTUAL = {(0x28DE, 0x11FF)}


def log(*a):
    print("[pads]", *a, flush=True)


class Pad:
    def __init__(self, path, dev, key, name, slot):
        self.path, self.dev, self.key, self.name, self.slot = path, dev, key, name, slot
        self.held: set[int] = set()
        self.last_press = 0.0
        self.virt = None          # UInput while ordering
        self.ffmap: dict[int, int] = {}
        self.stick = 0            # -1/0/1 edge state for left-stick X in assign mode
        self.absx = None          # (min, max) for ABS_X


class PadManager:
    def __init__(self, store: Path, on_quit=None, is_running=None):
        self.store = Path(store)
        self.on_quit = on_quit or (lambda: None)
        self.is_running = is_running or (lambda: False)
        self.lock = threading.RLock()
        self.pads: dict[str, Pad] = {}          # by device path
        self.saved: dict[str, dict] = self._load()
        self.assign_until = 0.0
        self.ordering = False
        self.ev = None                           # evdev module
        self.E = None                            # ecodes
        self._combo_since = None
        self._last_scan = 0.0

    # ------------------------------------------------------------ persistence
    def _load(self) -> dict:
        try:
            d = json.loads(self.store.read_text())
            return {k: v for k, v in d.items() if isinstance(v, dict)}
        except Exception:  # noqa: BLE001
            return {}

    def _save(self):
        self.store.parent.mkdir(parents=True, exist_ok=True)
        tmp = self.store.with_suffix(".tmp")
        tmp.write_text(json.dumps(self.saved, indent=1))
        tmp.replace(self.store)

    # ------------------------------------------------------------ identity & slots
    @staticmethod
    def identity(dev) -> str:
        uniq = (getattr(dev, "uniq", "") or "").strip().lower()
        if uniq and uniq != "00:00:00:00:00:00":
            return "u:" + uniq
        phys = re.sub(r"/input\d+$", "", getattr(dev, "phys", "") or "")
        info = dev.info
        return f"p:{info.vendor:04x}:{info.product:04x}@{phys}"

    def _connected_slots(self, exclude_key=None) -> set[int]:
        return {p.slot for p in self.pads.values() if p.key != exclude_key}

    def _pick_slot(self, key: str) -> int:
        taken = self._connected_slots(exclude_key=key)
        want = (self.saved.get(key) or {}).get("slot")
        if want and want not in taken:
            return want
        reserved = {v.get("slot") for k, v in self.saved.items() if k != key}
        for s in range(1, SLOTS + 1):                 # free and not someone else's usual seat
            if s not in taken and s not in reserved:
                return s
        for s in range(1, SLOTS + 1):                 # free at all
            if s not in taken:
                return s
        return SLOTS                                  # more than 8 pads: share the last slot

    def _set_slot(self, key: str, new: int):
        """Move controller `key` to slot `new`, swapping with whoever is there."""
        new = max(1, min(SLOTS, int(new)))
        mine = self._pad_by_key(key)
        old = mine.slot if mine else (self.saved.get(key) or {}).get("slot")
        if old == new:
            return
        for p in self.pads.values():                  # connected occupant
            if p.key != key and p.slot == new:
                p.slot = old or self._first_free(exclude={new})
                self.saved.setdefault(p.key, {})["slot"] = p.slot
        for k, v in self.saved.items():               # remembered-but-absent occupant
            if k != key and v.get("slot") == new and not self._pad_by_key(k):
                v["slot"] = old or self._first_free(exclude={new})
        if mine:
            mine.slot = new
        self.saved.setdefault(key, {})["slot"] = new
        self._save()

    def _first_free(self, exclude=()):
        taken = self._connected_slots() | set(exclude)
        return next((s for s in range(1, SLOTS + 1) if s not in taken), SLOTS)

    def _pad_by_key(self, key):
        return next((p for p in self.pads.values() if p.key == key), None)

    # ------------------------------------------------------------ public API
    def start(self):
        threading.Thread(target=self._run, daemon=True, name="pads").start()

    def set_assign_mode(self, on: bool):
        with self.lock:
            self.assign_until = time.time() + 180 if on else 0.0

    @property
    def assigning(self) -> bool:
        return time.time() < self.assign_until

    def assign(self, key: str, slot: int):
        with self.lock:
            self._set_slot(key, slot)

    def forget(self, key: str):
        with self.lock:
            if not self._pad_by_key(key):
                self.saved.pop(key, None)
                self._save()

    def status(self) -> list[dict]:
        now = time.time()
        with self.lock:
            out = [{"key": p.key, "name": p.name, "slot": p.slot, "connected": True,
                    "active": now - p.last_press < 0.7, "battery": self._battery(p)} for p in self.pads.values()]
            live = {p.key for p in self.pads.values()}
            for k, v in self.saved.items():
                if k not in live and v.get("slot"):
                    out.append({"key": k, "name": v.get("name", "Controller"), "slot": v["slot"], "connected": False,
                                "active": False, "battery": None})
        return sorted(out, key=lambda d: (not d["connected"], d["slot"]))

    def set_ordering(self, on: bool):
        """Create virtual pads in slot order (on) or hand the real pads back (off)."""
        with self.lock:
            if on == self.ordering or not self.ev:
                self.ordering = on and bool(self.ev)
                return
            self.ordering = on
            for p in sorted(self.pads.values(), key=lambda p: p.slot):
                (self._virtualize if on else self._unvirtualize)(p)
                if on:
                    time.sleep(0.05)          # keep event-node numbering in slot order

    def identify(self, key: str) -> bool:
        """Rumble a controller so its owner can find it."""
        with self.lock:
            p = self._pad_by_key(key)
            if not p or not self.ev:
                return False
            E, ff = self.E, self.ev.ff
            try:
                if E.FF_RUMBLE not in p.dev.capabilities().get(E.EV_FF, []):
                    return False
                eff = ff.Effect(E.FF_RUMBLE, -1, 0, ff.Trigger(0, 0), ff.Replay(450, 0),
                                ff.EffectType(ff_rumble_effect=ff.Rumble(strong_magnitude=0xC000, weak_magnitude=0x9000)))
                eid = p.dev.upload_effect(eff)
                p.dev.write(E.EV_FF, eid, 1)
                threading.Timer(1.0, lambda: self._safe(lambda: p.dev.erase_effect(eid))).start()
                return True
            except Exception as e:  # noqa: BLE001
                log("rumble failed:", e)
                return False

    def retroarch_cfg(self) -> str:
        """Per-player device reservations for RetroArch, by vendor:product and name."""
        lines = []
        with self.lock:
            for p in sorted(self.pads.values(), key=lambda p: p.slot):
                i = p.dev.info
                lines.append(f'input_player{p.slot}_reserved_device = "{i.vendor:04x}:{i.product:04x} {p.name}"')
                lines.append(f'input_player{p.slot}_device_reservation_type = "preferred"')
        return "\n".join(lines) + ("\n" if lines else "")

    # ------------------------------------------------------------ device handling
    @staticmethod
    def _battery(p: Pad):
        """Battery % for wireless pads: the kernel names the supply after the controller's address."""
        uniq = (getattr(p.dev, "uniq", "") or "").strip().lower()
        if not uniq:
            return None
        for sup in Path(os.environ.get("COUCH_SYSFS_POWER", "/sys/class/power_supply")).glob("*"):
            if uniq in sup.name.lower():
                try:
                    return int((sup / "capacity").read_text().strip())
                except (OSError, ValueError):
                    return None
        return None

    @staticmethod
    def _safe(f):
        try:
            f()
        except Exception:  # noqa: BLE001
            pass

    def _is_gamepad(self, dev) -> bool:
        E = self.E
        if (getattr(dev, "phys", "") or "").startswith(VIRTUAL_PHYS):
            return False                                  # one of ours
        info = dev.info
        if (info.vendor, info.product) in STEAM_VIRTUAL:
            return False                                  # Steam Input's copy of a real pad
        caps = dev.capabilities()
        keys = caps.get(E.EV_KEY, [])
        return (E.BTN_SOUTH in keys and E.EV_ABS in caps) or (E.BTN_MODE in keys and E.BTN_START in keys)

    def _scan(self):
        for path in self.ev.list_devices():
            if path in self.pads:
                continue
            try:
                dev = self.ev.InputDevice(path)
            except OSError:
                continue
            try:
                if not self._is_gamepad(dev):
                    dev.close()
                    continue
            except OSError:
                continue
            key = self.identity(dev)
            with self.lock:
                p = Pad(path, dev, key, dev.name, self._pick_slot(key))
                try:
                    for code, absinfo in dev.capabilities(absinfo=True).get(self.E.EV_ABS, []):
                        if code == self.E.ABS_X:
                            p.absx = (absinfo.min, absinfo.max)
                except Exception:  # noqa: BLE001
                    pass
                self.pads[path] = p
                self.saved[key] = {"slot": p.slot, "name": p.name, "seen": int(time.time())}
                self._save()
                log(f"connected {p.name} ({key}) as player {p.slot}")
                if self.ordering:
                    self._virtualize(p)

    def _drop(self, p: Pad):
        with self.lock:
            self.pads.pop(p.path, None)
            self._unvirtualize(p)
            self._safe(p.dev.close)
            log(f"disconnected {p.name} (player {p.slot})")

    def _virtualize(self, p: Pad):
        if p.virt:
            return
        E, UInput = self.E, self.ev.UInput
        try:
            i = p.dev.info
            has_ff = bool(p.dev.capabilities().get(E.EV_FF))
            p.virt = UInput.from_device(p.dev, filtered_types=(E.EV_SYN,), name=p.name, vendor=i.vendor, product=i.product,
                                        version=i.version, bustype=i.bustype, phys=f"{VIRTUAL_PHYS}{p.slot}",
                                        **({"max_effects": 16} if has_ff else {}))
            p.dev.grab()
            p.ffmap.clear()
        except Exception as e:  # noqa: BLE001
            log(f"could not order {p.name}: {e}")
            if p.virt:
                self._safe(p.virt.close)
            p.virt = None

    def _unvirtualize(self, p: Pad):
        if not p.virt:
            return
        self._safe(p.dev.ungrab)
        for eid in list(p.ffmap.values()):
            self._safe(lambda eid=eid: p.dev.erase_effect(eid))
        p.ffmap.clear()
        self._safe(p.virt.close)
        p.virt = None

    def _forward_ff(self, p: Pad):
        """Rumble requests from the game arrive on the virtual pad; replay them on the real one."""
        E = self.E
        for ev in p.virt.read():
            if ev.type == E.EV_UINPUT and ev.code == E.UI_FF_UPLOAD:
                up = p.virt.begin_upload(ev.value)
                try:
                    game_id = up.effect.id
                    up.effect.id = p.ffmap.get(game_id, -1)
                    p.ffmap[game_id] = p.dev.upload_effect(up.effect)
                    up.effect.id = game_id
                    up.retval = 0
                except Exception:  # noqa: BLE001
                    up.retval = -1
                p.virt.end_upload(up)
            elif ev.type == E.EV_UINPUT and ev.code == E.UI_FF_ERASE:
                er = p.virt.begin_erase(ev.value)
                real = p.ffmap.pop(er.effect_id, None)
                er.retval = 0
                if real is not None:
                    self._safe(lambda: p.dev.erase_effect(real))
                p.virt.end_erase(er)
            elif ev.type == E.EV_FF:
                if ev.code in p.ffmap:
                    self._safe(lambda: p.dev.write(E.EV_FF, p.ffmap[ev.code], ev.value))

    def _handle(self, p: Pad):
        E = self.E
        now = time.time()
        for ev in p.dev.read():
            if p.virt:
                p.virt.write_event(ev)
            if ev.type == E.EV_KEY:
                if ev.value:
                    p.held.add(ev.code)
                    p.last_press = now
                    if ev.value == 1 and self.assigning and ev.code in (E.BTN_DPAD_LEFT, E.BTN_DPAD_RIGHT):
                        self._set_slot(p.key, p.slot + (-1 if ev.code == E.BTN_DPAD_LEFT else 1))
                else:
                    p.held.discard(ev.code)
            elif ev.type == E.EV_ABS:
                if ev.code == E.ABS_HAT0X and ev.value:
                    p.last_press = now
                    if self.assigning:
                        self._set_slot(p.key, p.slot + (1 if ev.value > 0 else -1))
                elif ev.code == E.ABS_X and p.absx:
                    lo, hi = p.absx
                    mid, half = (lo + hi) / 2, max(1, (hi - lo) / 2)
                    n = (ev.value - mid) / half
                    if abs(n) < 0.3:
                        p.stick = 0
                    elif abs(n) > 0.65 and p.stick == 0:
                        p.stick = 1 if n > 0 else -1
                        p.last_press = now
                        if self.assigning:
                            self._set_slot(p.key, p.slot + p.stick)

    def _check_combo(self):
        E = self.E
        combo = any({E.BTN_SELECT, E.BTN_START} <= p.held or E.BTN_MODE in p.held for p in self.pads.values())
        if combo and self.is_running():
            self._combo_since = self._combo_since or time.time()
            if time.time() - self._combo_since > QUIT_HOLD:
                log("quit combo held")
                self._combo_since = None
                for p in self.pads.values():
                    p.held.clear()
                threading.Thread(target=self.on_quit, daemon=True).start()
        else:
            self._combo_since = None

    def _run(self):
        try:
            import evdev
            from evdev import ecodes, ff  # noqa: F401
        except ImportError:
            log("python-evdev missing: player slots and quit combo disabled")
            return
        self.ev, self.E = evdev, evdev.ecodes
        while True:
            now = time.time()
            if now - self._last_scan > 2:
                self._last_scan = now
                self._scan()
            with self.lock:
                pads = list(self.pads.values())
            if not pads:
                time.sleep(0.5)
                continue
            fds = {p.dev.fileno(): ("dev", p) for p in pads}
            fds.update({p.virt.fileno(): ("virt", p) for p in pads if p.virt})
            try:
                ready, _, _ = select.select(list(fds), [], [], 0.25)
            except (OSError, ValueError):
                ready = []
            for fd in ready:
                kind, p = fds[fd]
                try:
                    with self.lock:
                        if kind == "dev":
                            self._handle(p)
                        else:
                            self._forward_ff(p)
                except OSError:              # unplugged
                    self._drop(p)
            with self.lock:
                self._check_combo()
