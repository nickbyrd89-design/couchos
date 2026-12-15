/* Demo mode, used when the UI runs without the couch-ui service (a browser preview on another
   computer). Every title is made up, the art is generated, and Settings talk to a pretend console. */
(function () {
  const PALETTES = [
    ["#2a0c10", "#7a1c22", "#e0803c"], ["#0c1424", "#24406a", "#c9d6e8"], ["#1a1208", "#5a3e1a", "#e8c27a"],
    ["#0e1a14", "#2c5a46", "#b8e0c4"], ["#1c0c22", "#55246a", "#e0a0e8"], ["#140808", "#3a1010", "#ff6a3d"],
    ["#0a0e14", "#1e2e3e", "#8aa8c4"], ["#201410", "#6a4024", "#f0c890"],
  ];

  function rand(seed) { let s = seed; return () => (s = (s * 9301 + 49297) % 233280) / 233280; }

  function art(seed, w, h) {
    const r = rand(seed * 7 + 3);
    const [a, b, c] = PALETTES[seed % PALETTES.length];
    let ridges = "";
    for (let layer = 0; layer < 3; layer++) {
      const base = h * (0.55 + layer * 0.14);
      let d = `M0 ${h} L0 ${base}`;
      for (let x = 0; x <= w; x += w / 8) d += ` L${x.toFixed(0)} ${(base - r() * h * 0.22).toFixed(0)}`;
      d += ` L${w} ${h} Z`;
      ridges += `<path d="${d}" fill="${layer === 2 ? "#050405" : a}" opacity="${0.55 + layer * 0.2}"/>`;
    }
    const mx = (0.2 + r() * 0.6) * w, my = (0.18 + r() * 0.2) * h, mr = h * (0.08 + r() * 0.08);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="xMidYMid slice">
      <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset=".7" stop-color="${b}"/><stop offset="1" stop-color="${a}"/></linearGradient>
      <radialGradient id="m"><stop offset="0" stop-color="${c}"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient></defs>
      <rect width="${w}" height="${h}" fill="url(#g)"/>
      <circle cx="${mx}" cy="${my}" r="${mr * 3}" fill="url(#m)" opacity=".35"/>
      <circle cx="${mx}" cy="${my}" r="${mr}" fill="${c}" opacity=".9"/>
      ${ridges}</svg>`;
    return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
  }

  const G = [
    ["The Last Embrace", "steam", "Action Adventure", "Ember Hollow", "2025", "Mature 17+", "A wanderer crosses a burning valley to keep a promise made beneath a dying star."],
    ["Lanterns of Vael", "epic", "Exploration", "Quiet Harbor", "2024", "Everyone 10+", "Relight the drowned lighthouses of Vael and learn why the sea went silent."],
    ["Ashen Covenant", "steam", "Action RPG", "Greywater Studio", "2023", "Mature 17+", "An oath-bound knight hunts the thing that wears her brother's face."],
    ["Moonlit Ronin", "gog", "Action", "Sable Crane", "2022", "Teen", "Duels at dusk, ink-wash skies, and a blade that remembers every cut."],
    ["Kitsune Trails", "retro", "Platformer", "Fox & Lantern", "1996", "Everyone", "Nine tails, nine worlds. A 16-bit classic of shrine-hopping and secret paths."],
    ["Cinder & Bloom", "steam", "Co-op Farming", "Two Hearth Games", "2025", "Everyone", "Grow a garden on a sleeping volcano. Better with two."],
    ["Tidebreaker", "amazon", "Naval Strategy", "Salt & Sail", "2021", "Teen", "Command a storm-fleet across a sea that rearranges itself each night."],
    ["Night Orchard", "epic", "Horror", "Pale Root", "2024", "Mature 17+", "Something walks between the apple trees after the bells stop."],
    ["Starfall Requiem", "steam", "JRPG", "Aurora Gate", "2023", "Teen", "Five strangers, one falling star, and a song that can stop the end of the world."],
    ["Velvet Circuit", "lutris", "Racing", "Neon Kiln", "2020", "Everyone", "Midnight street racing through a city of red lanterns and wet asphalt."],
    ["Hollow Crown", "gog", "Strategy", "Iron Quill", "2019", "Teen", "Inherit a broken kingdom. Keep it whole, or let it burn and rebuild."],
    ["Paper Comet", "retro", "Shoot 'em up", "Arcadia", "1993", "Everyone", "A paper plane versus the cosmos. One more credit."],
    ["Duskhound", "steam", "Roguelike", "Lantern Jaw", "2024", "Teen", "Run, die, return. The hound at the gate grows hungrier each night."],
    ["Frostbound Odyssey", "epic", "Survival", "North Hollow", "2022", "Teen", "Cross the white waste with a sled, two dogs and a fading map."],
    ["Mire of Echoes", "lutris", "Adventure", "Reedlight", "2018", "Everyone 10+", "Every voice in the marsh belongs to someone who stayed."],
    ["Ironveil", "steam", "Shooter", "Ninefold", "2025", "Mature 17+", "Tactical squad combat behind the veil of an occupied city."],
    ["Saltmarsh Saga", "amazon", "RPG", "Gull & Anchor", "2020", "Teen", "A smuggler's tale of tides, debts and one very stubborn lighthouse keeper."],
    ["Pixel Pilgrim", "retro", "Adventure", "Bitwise", "1991", "Everyone", "A tiny hero, a big world, and a password you'll never forget."],
    ["Two Lanterns", "steam", "Co-op Puzzle", "Pairlight", "2025", "Everyone", "Two lights, one maze. Neither of you can finish it alone."],
    ["Emberfall Keep", "gog", "Tower Defense", "Old Mill", "2021", "Everyone 10+", "Hold the keep through a hundred nights of fire."],
  ];

  const now = Date.now();
  window.DEMO_LIBRARY = G.map((g, i) => ({
    id: "demo-" + i,
    title: g[0], system: g[1], genre: g[2], developer: g[3], release: g[4], rating: g[5], description: g[6],
    header: art(i + 1, 460, 215), hero: art(i + 1, 1200, 900), cover: art(i + 1, 300, 300),
    lastPlayed: i < 6 ? now - i * 3600e3 * (i + 1) : 0,
  }));

  window.DEMO_CONFIG = { brand: "Foxhaven", tagline: "Private Theater", players: ["Player 1", "Player 2"], idleDim: 10, idleSleep: 60 };
  window.DEMO_LIBRARY[1].favorite = true;
  window.DEMO_LIBRARY[8].favorite = true;

  // ---- fake console for the preview: every Settings action works against this ----
  const st = {
    running: null,
    wifi: { enabled: true, ip: "192.168.1.42", wired: null, networks: [
      { ssid: "Foxden", signal: 86, secure: true, active: true, saved: true },
      { ssid: "Lantern-5G", signal: 64, secure: true, active: false, saved: false },
      { ssid: "Neighbors Guest", signal: 38, secure: false, active: false, saved: false },
      { ssid: "Orchard", signal: 22, secure: true, active: false, saved: true },
    ] },
    bt: { powered: true, devices: [
      { mac: "AA:BB:CC:00:11:22", name: "Xbox Wireless Controller", paired: true, connected: true, icon: "input-gaming" },
      { mac: "AA:BB:CC:00:11:33", name: "DualSense Wireless Controller", paired: false, connected: false, icon: "input-gaming" },
    ] },
    audio: { volume: 60, muted: false, sinks: [
      { id: 46, name: "TV (HDMI)", default: true }, { id: 51, name: "Soundbar", default: false }, { id: 58, name: "Headphones", default: false },
    ] },
    display: { render: "auto", nvidia: true,  connector: "HDMI-A-1", modes: ["3840x2160", "2560x1440", "1920x1080", "1280x720"], refreshes: [60, 75, 120, 144, 165],
      res: "auto", refresh: "auto", hdr: false, vrr: true },
    tz: "America/Chicago", frontend: "foxhaven",
    pads: [
      { key: "u:aa:bb:cc:00:11:22", name: "Xbox Wireless Controller", slot: 1, connected: true, battery: 80 },
      { key: "u:aa:bb:cc:00:11:33", name: "DualSense Wireless Controller", slot: 2, connected: true, battery: 55 },
      { key: "p:2dc8:3106@usb-0000:00:14.0-2", name: "8BitDo Ultimate", slot: 3, connected: true, battery: null },
      { key: "u:aa:bb:cc:00:11:55", name: "Pro Controller", slot: 4, connected: false, battery: null },
    ],
    lit: {}, names: ["Player 1", "Player 2", "Player 3", "Player 4", "Player 5", "Player 6", "Player 7", "Player 8"], order: true,
    update: { running: false, rc: null, log: [], step: 0 },
    backups: { ready: true, live: false, auto: true, sizeBytes: 20 * 1073741824, usedBytes: 10.4 * 1073741824, job: null,
      snapshots: [
        { id: "20261128-031522", created: Date.now() / 1000 - 7 * 86400, reason: "weekly", proven: false, pinned: false, keep: "newest" },
        { id: "20261124-191003", created: Date.now() / 1000 - 11 * 86400, reason: "pre-update", proven: false, pinned: false, keep: "before the last update" },
        { id: "20261114-031207", created: Date.now() / 1000 - 21 * 86400, reason: "weekly", proven: true, pinned: false, keep: "proven working 14+ days" },
        { id: "20261107-030955", created: Date.now() / 1000 - 28 * 86400, reason: "weekly", proven: true, pinned: false, keep: "" },
      ] },
    kernelChoice: "main", rebootPending: false, lastUpdate: Date.now() / 1000 - 12 * 86400,
    updatesInfo: { time: Date.now() / 1000, count: 4, packages: ["mesa 26.0.2-1 -> 26.0.3-1", "gamescope 3.16.4-1 -> 3.16.5-1", "steam 1.0.0.81-2 -> 1.0.0.82-1", "nvidia-utils 590.48-1 -> 590.51-1"],
      news: [{ title: "Example news post: manual step for a package split", date: Date.now() / 1000 - 3 * 86400, link: "https://archlinux.org/news/" }] },
  };
  const ZONES = ["Africa/Cairo", "America/Chicago", "America/Denver", "America/Los_Angeles", "America/New_York", "America/Toronto",
    "Asia/Tokyo", "Australia/Sydney", "Europe/Berlin", "Europe/London", "Europe/Paris", "Pacific/Auckland"];
  const UPDATE_LINES = [":: Synchronizing package databases...", " core downloading...", " extra downloading...", " multilib downloading...",
    ":: Starting full system upgrade...", "resolving dependencies...", "Packages (4) mesa nvidia-utils steam gamescope",
    ":: Proceed with installation? [Y/n] y", "(4/4) checking keys in keyring", "(4/4) upgrading gamescope",
    ":: Running post-transaction hooks...", "  heroic-games-launcher-bin 2.22.0-1: up to date", "  moonlight-qt: rebuild against updated libraries → building", "  moonlight-qt: installed 6.1.0-2", "NVIDIA driver is built for the main kernel.", "== Update finished OK. Restart to finish (new kernel, drivers or graphics). =="];
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const RUNL = { appimage: "AppImage", native: "Linux program", script: "Script", windows: "Windows (Proton)", desktop: "Installed app" };
  const DAY = 86400, NOW = () => Date.now() / 1000;
  const DL = "/home/gamer/Downloads", WINC = "/home/gamer/Games/Windows/drive_c/Program Files";
  const CANDIDATES = [
    { path: DL + "/Hookshot-v2.0.12-x86_64.AppImage", name: "Hookshot-v2.0.12-x86_64.AppImage", where: "~/Downloads", run: "appimage", title: "Hookshot", mtime: NOW() - 3600 },
    { path: DL + "/Starship-v1.0.0-Linux.zip", name: "Starship-v1.0.0-Linux.zip", where: "~/Downloads", run: "archive", title: "Starship", mtime: NOW() - 2 * DAY },
    { path: WINC + "/Longshot/Longshot.exe", name: "Longshot.exe", where: "Windows C: drive", run: "windows", title: "Longshot", mtime: NOW() - 4 * DAY },
    { path: DL + "/HookshotBuilder-Setup.exe", name: "HookshotBuilder-Setup.exe", where: "~/Downloads", run: "windows", title: "HookshotBuilder", mtime: NOW() - 5 * DAY },
  ];
  const DEMO_APPS_INSTALLED = [{ path: "/var/lib/flatpak/exports/share/applications/com.obsproject.Studio.desktop", name: "com.obsproject.Studio.desktop", where: "Installed", run: "desktop", title: "OBS Studio", mtime: 0 }];
  function syncCustom() {
    window.DEMO_LIBRARY = window.DEMO_LIBRARY.filter((g) => g.system !== "ports");
    for (const e of st.custom.filter((x) => x.kind === "game")) {
      window.DEMO_LIBRARY.push({ id: e.id, title: e.title, system: "ports", platformLabel: RUNL[e.run], ...(e.art ? { header: e.art, cover: e.art, hero: e.art } : {}) });
    }
    window.DEMO_LIBRARY.sort((a, b) => a.title.localeCompare(b.title));
  }
  const clone = (o) => JSON.parse(JSON.stringify(o));

  st.custom = []; st.discord = false; st.extract = null;
  window.DEMO_API = async function (path, body) {
    const isPost = body !== undefined;
    const b = body || {};
    const [p, q] = path.split("?");
    await wait(120);
    switch (p) {
      case "/api/library": return { games: window.DEMO_LIBRARY, apps: [
        { id: "app-firefox", title: "Firefox", icon: "web", blurb: "Browse and download (mouse and keyboard)" },
        { id: "app-files", title: "Files", icon: "folder", blurb: "Downloads, Programs, USB drives" },
        ...(st.discord ? [{ id: "app-discord", title: "Discord", icon: "chat", blurb: "Voice and chat" }] : []),
        { id: "app-moonlight", title: "Moonlight", icon: "stream", blurb: "Stream from another PC" },
        { id: "app-steam-big-picture", title: "Steam Big Picture", icon: "store", blurb: "Store, friends, downloads" },
        { id: "app-heroic", title: "Heroic", icon: "store", blurb: "Epic, GOG and Amazon sign-in" },
        { id: "app-retroarch", title: "RetroArch", icon: "retro", blurb: "Emulator settings" },
        ...st.custom.filter((e) => e.kind === "app").map((e) => ({ id: e.id, title: e.title, icon: e.run === "windows" ? "windows" : "apps", blurb: RUNL[e.run], custom: true }))] };
      case "/api/status": return { gpuTemp: 42, gpuLoad: 3, fan: 32, running: false, syncing: false, busy: window.DEMO_BUSY || null };
      case "/api/launch": {
        const g = window.DEMO_LIBRARY.find((x) => x.id === b.id);
        if (g) g.lastPlayed = Date.now();
        return { ok: true };
      }
      case "/api/favorite": {
        const g = window.DEMO_LIBRARY.find((x) => x.id === b.id);
        if (g) g.favorite = !g.favorite;
        return { favorite: !!(g && g.favorite) };
      }
      case "/api/refresh": await wait(1200); return { ok: true };
      case "/api/wifi": if (q) await wait(1500); return Object.assign({ available: true }, clone(st.wifi), st.wifi.enabled ? {} : { networks: [] });
      case "/api/wifi/radio": st.wifi.enabled = !!b.on; return clone(st.wifi);
      case "/api/wifi/connect": {
        await wait(1400);
        const n = st.wifi.networks.find((x) => x.ssid === b.ssid);
        if (n && n.secure && !n.saved && (b.password || "").length < 8) { const e = new Error("Wrong password?"); throw e; }
        st.wifi.networks.forEach((x) => (x.active = false));
        if (n) { n.active = true; n.saved = true; }
        return { ok: true };
      }
      case "/api/wifi/forget": { const n = st.wifi.networks.find((x) => x.ssid === b.ssid); if (n) { n.saved = false; n.active = false; } return clone(st.wifi); }
      case "/api/bt": return Object.assign({ available: true }, clone(st.bt));
      case "/api/bt/radio": st.bt.powered = !!b.on; return clone(st.bt);
      case "/api/bt/scan":
        await wait(2500);
        if (!st.bt.devices.some((d) => d.name.startsWith("8BitDo")))
          st.bt.devices.push({ mac: "AA:BB:CC:00:11:44", name: "8BitDo Ultimate", paired: false, connected: false, icon: "input-gaming" });
        return clone(st.bt);
      case "/api/bt/pair": { await wait(1800); const d = st.bt.devices.find((x) => x.mac === b.mac); if (d) { d.paired = d.connected = true; } return { ok: true }; }
      case "/api/bt/remove": st.bt.devices = st.bt.devices.filter((x) => x.mac !== b.mac); return clone(st.bt);
      case "/api/audio":
        if (isPost) {
          if ("sink" in b) st.audio.sinks.forEach((s) => (s.default = s.id === b.sink));
          if ("volume" in b) st.audio.volume = b.volume;
          if ("mute" in b) st.audio.muted = !!b.mute;
        }
        return Object.assign({ available: true }, clone(st.audio));
      case "/api/display": Object.assign(st.display, b); return clone(st.display);
      case "/api/session/restart": return { ok: true };
      case "/api/frontend": st.frontend = b.name; return { ok: true };
      case "/api/system": return { version: "0.3", kernel: "6.17.9-arch1-1", hostname: "foxhaven", gpu: "NVIDIA GeForce RTX 2060",
        driver: "NVIDIA 590.48", gpuMode: "full", bc250: false, ip: st.wifi.ip, timezone: st.tz, diskFreeGB: 412, diskTotalGB: 931, uptimeH: 3.4,
        live: location.hash === "#live", frontend: st.frontend === "foxhaven" ? "foxhaven" : st.frontend === "steam" ? "steam -gamepadui" : st.frontend,
        kernelChoice: st.kernelChoice, kernelAuto: false, rebootPending: st.rebootPending, lastUpdate: st.lastUpdate, backupKernel: false };
      case "/api/timezones": return { zones: ZONES };
      case "/api/timezone": st.tz = b.tz; return { ok: true };
      case "/api/update":
        if (isPost) { st.update = { running: true, rc: null, log: [], step: 0 }; return { ok: true }; }
        if (st.update.running) {
          st.update.log.push(UPDATE_LINES[st.update.step++]);
          if (st.update.step >= UPDATE_LINES.length) {
            st.update.running = false; st.update.rc = 0; st.rebootPending = true; st.lastUpdate = Date.now() / 1000;
            if (st.update.discord) st.discord = true;
          }
        }
        return { running: st.update.running, rc: st.update.rc, log: st.update.log.slice(-12),
          phase: st.update.step < 4 ? "Updating signing keys" : st.update.step < 10 ? "Updating system packages" : "Updating console apps (AUR)",
          needsReboot: !st.update.running && st.update.rc === 0, changed: 4 };
      case "/api/updates": return st.updatesInfo;
      case "/api/updates/check": await wait(900); return st.updatesInfo;
      case "/api/kernel": st.kernelChoice = b.choice; return { ok: true };
      case "/api/backups": {
        const bk = st.backups;
        if (isPost) {
          if (b.action === "now") { bk.job = { running: true, step: 0 }; return { ok: true }; }
          if (b.action === "pin" || b.action === "unpin") bk.snapshots.find((x) => x.id === b.id).pinned = b.action === "pin";
          if (b.action === "delete") bk.snapshots = bk.snapshots.filter((x) => x.id !== b.id);
          if (b.action === "auto") bk.auto = !!b.on;
          if (b.action === "size") bk.sizeBytes = b.gb * 1073741824;
          if (b.action === "restore") return clone(bk);
        }
        return clone(Object.assign({}, bk, { running: !!(bk.job && bk.job.running) }));
      }
      case "/api/backups/job": {
        const j = st.backups.job || { running: false, step: 9 };
        const lines = ["backing up the system (manual) as 20261205-203000, sharing unchanged files with 20261128-031522",
          "backup 20261205-203000 done; 9.6 GB of backup space free"];
        if (j.running && ++j.step > 3) {
          j.running = false;
          st.backups.snapshots.unshift({ id: "20261205-203000", created: Date.now() / 1000, reason: "manual", proven: false, pinned: false, keep: "newest" });
          st.backups.snapshots[1].keep = "";
        }
        return { running: j.running, rc: j.running ? null : 0, log: j.running ? lines.slice(0, 1) : lines };
      }
      case "/api/custom": {
        if (!isPost) return { entries: st.custom.map((e) => ({ ...e, exists: true, where: e.file.replace("/home/gamer", "~").replace(/\/[^/]*$/, "") })), umu: true, discord: st.discord };
        const e = st.custom.find((x) => x.id === b.id);
        if (b.action === "add") {
          const c = [...CANDIDATES, ...DEMO_APPS_INSTALLED, ...(st.unpacked || [])].find((x) => x.path === b.path);
          const old = st.custom.find((x) => x.file === b.path);
          const ent = old || { id: "cus-" + Math.abs([...b.path].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) | 0, 7)).toString(16), file: b.path, run: c ? c.run : "native" };
          Object.assign(ent, { title: b.title || (c && c.title) || "Program", kind: b.kind });
          if (!old) st.custom.push(ent);
          syncCustom(); return { ok: true, entry: ent };
        }
        if (b.action === "extract") {
          st.extract = { until: Date.now() + 1800 };
          return { ok: true };
        }
        if (!e) throw new Error("Not in the menu any more.");
        if (b.action === "rename") e.title = b.title;
        if (b.action === "kind") e.kind = b.kind;
        if (b.action === "art") { if (b.path) e.art = "assets/background.jpg"; else delete e.art; }
        if (b.action === "remove") st.custom = st.custom.filter((x) => x !== e);
        if (b.action === "open") return { ok: true };
        syncCustom(); return { ok: true };
      }
      case "/api/custom/candidates":
        return { files: CANDIDATES.map((c) => ({ ...c, added: st.custom.some((e) => e.file === c.path) })), apps: DEMO_APPS_INSTALLED, umu: true };
      case "/api/custom/images":
        return { images: [{ path: DL + "/hookshot-banner.jpg", name: "hookshot-banner.jpg", where: "~/Downloads", mtime: NOW() - 600 }] };
      case "/api/custom/job": {
        const x = st.extract;
        if (x && Date.now() < x.until) return { running: true, result: null };
        const dir = "/home/gamer/Programs/Starship-v1.0.0-Linux";
        st.unpacked = [
          { path: dir + "/Starship.x86_64", name: "Starship.x86_64", where: "~/Programs/Starship-v1.0.0-Linux", run: "native", title: "Starship" },
          { path: dir + "/tools/assetgen.sh", name: "assetgen.sh", where: "~/Programs/Starship-v1.0.0-Linux/tools", run: "script", title: "Assetgen" }];
        return { running: false, result: { folder: dir, where: "~/Programs/Starship-v1.0.0-Linux", found: st.unpacked } };
      }
      case "/api/apps/discord":
        if (b.install) { st.update = { running: true, rc: null, log: [], step: 0, discord: true }; return { ok: true }; }
        st.discord = false; return { ok: true };
      case "/api/accounts": return { steam: { installed: true, signedIn: true, name: "Crimson Kit" }, heroic: { installed: true },
        epic: { signedIn: true, name: "NickB" }, gog: { signedIn: false }, amazon: { signedIn: false } };
      case "/api/install/disks": return { live: true, online: true, timezone: "America/Chicago", disks: [
        { path: "/dev/nvme0n1", model: "Samsung SSD 980 1TB", sizeGB: 932, tran: "NVME", removable: false, fs: ["ntfs", "vfat"], labels: [], windows: true, ok: true, reason: "" },
        { path: "/dev/sdb", model: "Crucial MX500", sizeGB: 466, tran: "SATA", removable: false, fs: [], labels: [], windows: false, ok: true, reason: "" },
        { path: "/dev/sda", model: "SanDisk Ultra", sizeGB: 29, tran: "USB", removable: true, fs: ["iso9660"], labels: ["COUCHOS"], windows: false, ok: false, reason: "CouchOS is running from this USB stick" }] };
      case "/api/install":
        if (!b.password || b.password.length < 4) throw new Error("The maintenance password needs at least 4 characters.");
        st.install = { start: Date.now(), disk: b.disk }; return { ok: true };
      case "/api/install/job": {
        const steps = ["Checking the internet connection", "Graphics hardware", "Partitioning " + ((st.install || {}).disk || ""), "Installing packages", "Copying CouchOS files", "Configuring system", "Done. Remove the USB stick and reboot"];
        const i = st.install ? Math.min(steps.length - 1, Math.floor((Date.now() - st.install.start) / 1500)) : 0;
        const done = i === steps.length - 1;
        return { running: !done, rc: done ? 0 : null, phase: steps[i], log: steps.slice(0, i + 1).map((x) => "==> " + x) };
      }
      case "/api/power": return { ok: true };
      case "/api/idle":
        if ("dim" in b) window.DEMO_CONFIG.idleDim = b.dim;
        if ("sleep" in b) window.DEMO_CONFIG.idleSleep = b.sleep;
        return { idleDim: window.DEMO_CONFIG.idleDim, idleSleep: window.DEMO_CONFIG.idleSleep };
      case "/api/pads": {
        const now = Date.now();
        return { pads: st.pads.map((p) => Object.assign({}, p, { active: (st.lit[p.key] || 0) > now })), names: st.names.slice(),
          order: st.order, assigning: false };
      }
      case "/api/pads/mode": return { ok: true };
      case "/api/pads/assign": {
        const me = st.pads.find((p) => p.key === b.key);
        if (me) {
          const other = st.pads.find((p) => p.slot === b.slot && p !== me);
          if (other) other.slot = me.slot;
          me.slot = b.slot;
          st.lit[me.key] = Date.now() + 700;
        }
        return { pads: st.pads.map((p) => Object.assign({}, p)) };
      }
      case "/api/pads/identify": st.lit[b.key] = Date.now() + 900; return { ok: true };
      case "/api/pads/forget": st.pads = st.pads.filter((p) => p.key !== b.key || p.connected); return { pads: clone(st.pads) };
      case "/api/pads/order": st.order = !!b.on; return { order: st.order };
      case "/api/players/name": st.names[b.slot - 1] = b.name || `Player ${b.slot}`; return { names: st.names.slice() };
    }
    throw new Error("demo: no handler for " + path);
  };
})();
