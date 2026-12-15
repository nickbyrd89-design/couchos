/* Foxhaven front end: screens, spatial focus navigation, gamepad input, settings and the couch-ui API. */
(function () {
  "use strict";

  // ------------------------------------------------------------------ state
  const S = {
    demo: false,
    config: window.DEMO_CONFIG,
    games: [],
    apps: [],
    status: {},
    screen: "home",
    filter: "all",
    sort: "recent",
    query: "",
    detailId: null,
    history: [],          // stack of {screen, focusKey}
    focused: null,
    modals: [],           // stack of {id, ret}
    running: false,
    syncing: false,
    inputLockUntil: 0,
    scale: 1,
    cat: "accounts",
    pads: [],             // controllers known to the console (connected and remembered)
    names: [],            // player names for slots 1-8
    padOrder: true,
    padsLoaded: false,
    idleDim: 10,          // minutes on the menus before dimming (0 = never)
    idleSleep: 60,        // minutes before sleeping (0 = never)
    lastActivity: performance.now(),
  };

  const SYSTEMS = {
    all:    { label: "All",       icon: "library",    blurb: "Everything, together" },
    recent: { label: "Recent",    icon: "play",       blurb: "Pick up where you left off" },
    fav:    { label: "Favorites", icon: "star",       blurb: "The ones you love" },
    steam:  { label: "Steam",     icon: "store",      blurb: "Steam library" },
    epic:   { label: "Epic",      icon: "store",      blurb: "Epic Games Store" },
    gog:    { label: "GOG",       icon: "store",      blurb: "DRM-free classics" },
    amazon: { label: "Amazon",    icon: "store",      blurb: "Prime Gaming" },
    lutris: { label: "Lutris",    icon: "controller", blurb: "Other launchers" },
    ports:  { label: "PC Ports",  icon: "games",      blurb: "Recomps, ports and your own launchers" },
    retro:  { label: "Retro",     icon: "retro",      blurb: "Classic consoles" },
  };
  const TABS = [["library", "LIBRARY"], ["games", "GAMES"], ["media", "APPS"], ["settings", "SETTINGS"]];
  const CATS = [
    ["accounts", "Accounts", "user"], ["network", "Network", "wifi"], ["bluetooth", "Bluetooth", "bluetooth"], ["audio", "Audio", "media"],
    ["display", "Display", "display"], ["controllers", "Controllers", "controller"], ["library", "Library", "library"],
    ["system", "System", "info"], ["backups", "Backups", "shield"], ["power", "Power", "power"],
  ];

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const byId = (id) => S.games.find((g) => g.id === id);
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  // Click handlers created on the fly (settings rows, chooser options) live here.
  const FN = new Map();
  let fnSeq = 0;
  const fn = (f) => { const k = "f" + ++fnSeq; FN.set(k, f); return k; };

  // ------------------------------------------------------------------ API
  async function api(path, body) {
    if (S.demo) return window.DEMO_API(path, body);
    // X-Couch marks requests as coming from Foxhaven itself (couch-ui refuses changes without it)
    const opts = body ? { method: "POST", headers: { "Content-Type": "application/json", "X-Couch": "1" }, body: JSON.stringify(body) } : {};
    const r = await fetch(path, opts);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { const e = new Error(j.error || path + " " + r.status); e.body = j; throw e; }
    return j;
  }

  async function loadAll() {
    try {
      const r = await fetch("/api/config");
      if (!r.ok) throw new Error("no service");
      S.config = Object.assign({}, window.DEMO_CONFIG, await r.json());
    } catch (e) {
      S.demo = true;
    }
    const lib = await api("/api/library");
    S.games = lib.games || [];
    S.apps = lib.apps || [];
    if (typeof S.config.idleDim === "number") S.idleDim = S.config.idleDim;
    if (typeof S.config.idleSleep === "number") S.idleSleep = S.config.idleSleep;
  }

  async function pollStatus() {
    let st;
    try { st = await api("/api/status"); } catch { return; }
    const wasRunning = S.running, wasSyncing = S.syncing;
    S.status = st;
    S.running = !!st.running;
    S.syncing = !!st.syncing;
    document.body.classList.toggle("running", S.running);
    if (S.running) hideOverlay("launchOverlay");
    if (wasRunning && !S.running) onGameExit();
    else if (wasSyncing && !S.syncing) { await refreshLibraryView(); toast("Library updated."); }
    renderStats();
  }

  async function refreshLibraryView() {
    const lib = await api("/api/library");
    S.games = lib.games || []; S.apps = lib.apps || [];
    renderHome(); renderLibrary(); renderGames(); renderMedia();
    if (S.detailId) renderDetail();
    restoreFocus();
  }

  async function onGameExit() {
    S.inputLockUntil = performance.now() + 1200;   // swallow the buttons that quit the game
    await refreshLibraryView();
  }

  // ------------------------------------------------------------------ helpers
  function recentGames() {
    return S.games.filter((g) => g.lastPlayed).sort((a, b) => b.lastPlayed - a.lastPlayed);
  }
  function filteredGames() {
    let list = S.games.slice();
    if (S.filter === "recent") list = recentGames();
    else if (S.filter === "fav") list = list.filter((g) => g.favorite);
    else if (S.filter !== "all") list = list.filter((g) => g.system === S.filter);
    if (S.query) {
      const q = S.query.toLowerCase();
      list = list.filter((g) => g.title.toLowerCase().includes(q));
    }
    if (S.sort === "az") list.sort((a, b) => a.title.localeCompare(b.title));
    else if (S.filter !== "recent") list.sort((a, b) => (b.lastPlayed || 0) - (a.lastPlayed || 0) || a.title.localeCompare(b.title));
    return list;
  }
  function monogram(t) { return String(t || "?").replace(/^(the|a|an)\s+/i, "").charAt(0).toUpperCase(); }
  function bg(url) { return url ? `background-image:url("${String(url).replace(/"/g, "%22")}")` : ""; }

  function toast(msg, ms) {
    const t = $("#toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(t._h);
    t._h = setTimeout(() => t.classList.remove("show"), ms || 2800);
  }

  // ------------------------------------------------------------------ render: chrome
  function renderChrome() {
    $("#brandMark").innerHTML = window.BRAND_MARK;
    $("#brandName").textContent = (S.config.brand || "Foxhaven").toUpperCase();
    $("#brandSub").textContent = (S.config.tagline || "").toUpperCase();
    document.title = S.config.brand || "Foxhaven";
    renderPlayerBadges();
    for (const [id, svgId] of [["#foxL", "l"], ["#foxR", "r"]]) {
      const img = new Image();
      img.alt = "";
      img.onerror = () => { $(id).innerHTML = window.foxSVG(svgId); };
      img.src = "assets/fox-home-left.webp";
      $(id).replaceChildren(img);
    }
  }

  function renderTabs() {
    const tabs = $("#tabs");
    if (S.screen === "home") { tabs.innerHTML = ""; return; }
    const cur = S.screen === "detail" ? "library" : S.screen;
    tabs.innerHTML = `<span class="tab-hint">LB</span>` +
      TABS.map(([k, l]) => `<span class="tab ${k === cur ? "on" : ""}">${l}</span>`).join("") +
      `<span class="tab-hint">RB</span>`;
  }

  // ------------------------------------------------------------------ players
  const playerName = (slot) => S.names[slot - 1] || (S.config.players || [])[slot - 1] || `Player ${slot}`;

  function renderPlayerBadges() {
    const live = S.pads.filter((p) => p.connected);
    const el = $("#players");
    if (!live.length) {
      el.innerHTML = `<span class="no-pads">${window.icon("controller")}Connect Controllers</span>`;
      return;
    }
    const withNames = live.length <= 3 && S.screen === "home";   // tabs need the room elsewhere
    el.innerHTML = live.map((p) => `<span class="pbadge p${p.slot}"><span class="pnum">${p.slot}</span>${withNames ? esc(playerName(p.slot)) : ""}</span>`).join("");
  }

  let padsVersion = 0;   // bumps on every local change, so stale polls are ignored
  async function pollPlayers() {
    const v = padsVersion;
    let r;
    try { r = await api("/api/pads"); } catch { return; }
    if (v !== padsVersion) return;
    const before = new Set(S.pads.filter((p) => p.connected).map((p) => p.key));
    S.pads = (r.pads || []).sort((a, b) => (b.connected - a.connected) || a.slot - b.slot);
    S.names = r.names || S.names; S.padOrder = r.order !== false;
    if (S.padsLoaded && topModal() !== "playersScreen") {
      for (const p of S.pads) {
        if (p.connected && !before.has(p.key)) toast(`${p.name} joined as Player ${p.slot} (${playerName(p.slot)}). Press Select to change.`, 4500);
      }
    }
    S.padsLoaded = true;
    renderPlayerBadges();
    if (topModal() === "playersScreen") renderSlots();
  }

  let playersTimer = null;
  async function openPlayers() {
    try { await api("/api/pads/mode", { assign: true }); } catch { /* still show it */ }
    await pollPlayers();
    renderSlots();
    openModal("playersScreen");
    focusSlot();
    clearInterval(playersTimer);
    playersTimer = setInterval(pollPlayers, 150);
  }
  function onPlayersClosed() {
    clearInterval(playersTimer); playersTimer = null;
    api("/api/pads/mode", { assign: false }).catch(() => {});
    if (S.screen === "settings" && S.cat === "controllers") rerenderPane();
  }

  function renderSlots() {
    const focusKey = S.focused && S.focused.classList.contains("slot") ? S.focused.dataset.arg : null;
    let html = "";
    for (let n = 1; n <= 8; n++) {
      const live = S.pads.find((p) => p.slot === n && p.connected);
      const away = !live && S.pads.find((p) => p.slot === n && !p.connected);
      const pad = live || away;
      const cls = ["slot", "p" + n, live ? "taken" : "", away ? "taken away" : "", live && live.active ? "lit" : ""].join(" ");
      const padLine = live ? `${esc(live.name)}${live.battery != null ? `<span class="bat">${live.battery}%</span>` : ""}`
        : away ? `${esc(away.name)} · not connected` : "Open";
      html += `<div class="${cls}" ${live ? `data-focus data-key="slot-${esc(live.key)}" data-action="padIdentify" data-arg="${esc(live.key)}"` : ""}>
        <div class="num">${n}</div><div class="who">${esc(playerName(n))}</div>
        ${window.icon("controller", "ctl")}<div class="pad">${padLine}</div></div>`;
    }
    $("#slots").innerHTML = html;
    const live = S.pads.filter((p) => p.connected).length;
    $("#playersNote").textContent = live
      ? "Press any button to light up your controller, then use ◀ ▶ on it to choose your player number."
      : "No controllers connected. Turn one on, or pair it in Settings → Bluetooth.";
    if (focusKey) focusSlot(focusKey);
  }
  function focusSlot(key) {
    const el = (key && $(`#slots [data-arg="${CSS.escape(key)}"]`)) || $("#slots [data-focus]");
    if (el) focus(el);
  }

  // Keyboard / mouse fallback on the players screen: move the highlighted controller
  let moveChain = Promise.resolve();
  function movePadBy(delta) {
    const el = S.focused;
    if (!el || !el.classList.contains("slot")) return;
    const key = el.dataset.arg;
    // queue moves so fast presses each count, using the state left by the previous move
    moveChain = moveChain.then(async () => {
      const pad = S.pads.find((p) => p.key === key);
      if (!pad) return;
      const slot = Math.max(1, Math.min(8, pad.slot + delta));
      if (slot === pad.slot) return;
      padsVersion++;
      const r = await api("/api/pads/assign", { key, slot });
      padsVersion++;
      S.pads = (r.pads || S.pads).map((p) => Object.assign({}, S.pads.find((q) => q.key === p.key), p));
      renderSlots(); renderPlayerBadges(); focusSlot(key);
    }).catch(() => {});
  }

  // ------------------------------------------------------------------ render: home
  function renderHome() {
    const orbs = [
      ["library", "LIBRARY", "library"], ["games", "GAMES", "games"], ["play", "PLAY", "play"],
      ["media", "APPS", "apps"], ["settings", "SETTINGS", "settings"],
    ];
    $("#homeNav").innerHTML = orbs.map(([act, label, ic]) => `
      <div class="orb ${act === "play" ? "big" : ""}" data-focus data-key="orb-${act}" data-action="nav" data-arg="${act}">
        <div class="ring">${window.icon(ic)}</div><div class="label">${label}</div>
      </div>`).join("");

    const rec = recentGames();
    const last = rec[0];
    const np = $("#nowPlaying");
    np.dataset.key = "np";
    if (last) {
      np.dataset.action = "detail"; np.dataset.arg = last.id;
      np.innerHTML = `<div><h3>${esc(last.title)}</h3><p>Continue your journey</p></div>
        ${(last.hero || last.header) ? `<div class="art" style='${bg(last.hero || last.header)}'></div>` : `<div class="art mono">${esc(monogram(last.title))}</div>`}`;
    } else {
      np.dataset.action = "nav"; np.dataset.arg = "library";
      np.innerHTML = S.games.length
        ? `<div><h3>Nothing yet</h3><p>Choose a story to begin</p></div><div></div>`
        : `<div><h3>No games yet</h3><p>Sign in to your stores: Settings → Accounts</p></div><div></div>`;
    }

    const qr = rec.slice(1, 4);
    $("#quickResume").innerHTML = qr.length
      ? qr.map((g, i) => `<div class="bubble" data-focus data-key="qr-${i}" data-action="launch" data-arg="${esc(g.id)}" style='${bg(g.cover || g.header)}'>${(g.cover || g.header) ? "" : `<span class="m">${esc(monogram(g.title))}</span>`}<span class="t">${esc(g.title)}</span></div>`).join("")
      : `<div class="empty">Your recent games will rest here.</div>`;
    renderStats();
  }

  function renderStats() {
    const st = S.status || {};
    const v = (x, unit) => (x === null || x === undefined ? "—" : x + unit);
    const el = $("#stats");
    if (!el) return;
    el.innerHTML = `
      <div>${window.icon("temp")}${v(st.gpuTemp, "°C")}</div>
      <div>${window.icon("pulse")}GPU ${v(st.gpuLoad, "%")}</div>
      <div>${window.icon("fan")}FAN ${v(st.fan, "%")}</div>`;
  }

  // ------------------------------------------------------------------ render: library
  function renderLibrary() {
    const list = filteredGames();
    const sysLabel = SYSTEMS[S.filter] ? SYSTEMS[S.filter].label : "All";
    $("#libTitle").textContent = S.filter === "all" ? "LIBRARY" : sysLabel.toUpperCase();
    $("#libCount").textContent = `${list.length} ${list.length === 1 ? "title" : "titles"}${S.query ? ` matching “${S.query}”` : ""}${S.demo ? " · demo" : ""}`;
    const present = new Set(S.games.map((g) => g.system));
    const hasFav = S.games.some((g) => g.favorite);
    const chips = ["all", "recent", "fav", "steam", "epic", "gog", "amazon", "lutris", "ports", "retro"]
      .filter((k) => k === "all" || k === "recent" || (k === "fav" ? hasFav : present.has(k)));
    $("#chips").innerHTML =
      `<div class="chip ${S.query ? "on" : ""}" data-focus data-key="chip-search" data-action="search">${S.query ? "SEARCH: " + esc(S.query.toUpperCase()) : "SEARCH"}</div>` +
      chips.map((k) => `<div class="chip ${k === S.filter ? "on" : ""}" data-focus data-key="chip-${k}" data-action="filter" data-arg="${k}">${SYSTEMS[k].label.toUpperCase()}</div>`).join("");
    $("#sortHint").textContent = "Sort: " + (S.sort === "az" ? "A–Z" : "Recent");
    $("#grid").innerHTML = list.map((g) => `
      <div class="tile ${g.headerHasLogo ? "has-art" : ""} ${g.header ? "" : "noart"}" data-focus data-key="g-${esc(g.id)}" data-action="detail" data-arg="${esc(g.id)}" style='${bg(g.header)}'>
        <div class="ttl">${esc(g.title)}</div><div class="src">${esc(g.platformLabel || (SYSTEMS[g.system] || {}).label || g.system)}</div>
        ${g.favorite ? `<div class="fav">♥</div>` : ""}
      </div>`).join("");
    $("#libEmpty").hidden = list.length > 0;
    $("#libEmpty").textContent = S.query ? `Nothing matches “${S.query}”.`
      : S.games.length ? "No games here yet. Install some, then choose Settings → Library → Refresh."
      : "No games yet. Sign in to Steam, Epic, GOG or Amazon in Settings → Accounts, and your games appear here.";
    $("#grid").style.transform = "translateY(0)";
  }

  function renderDetail() {
    const g = byId(S.detailId);
    if (!g) return;
    const sys = g.platformLabel || (SYSTEMS[g.system] || {}).label || g.system;
    const art = g.hero || g.header;
    $("#detail").innerHTML = `
      <div>
        <div class="eyebrow">SELECTED GAME · ${esc(String(sys).toUpperCase())}</div>
        <h1>${esc(g.title)}${g.favorite ? `<span class="favmark">♥</span>` : ""}</h1>
        ${g.subtitle ? `<div class="sub">${esc(g.subtitle)}</div>` : ""}
        <div class="rule"></div>
        <div class="desc">${esc(g.description || "No description yet. Scrape metadata or play to write your own story.")}</div>
        <div class="facts">
          <div class="fact">${window.icon("compass")}<div class="k">GENRE</div><div class="v">${esc(g.genre || "—")}</div></div>
          <div class="fact">${window.icon("tower")}<div class="k">DEVELOPER</div><div class="v">${esc(g.developer || "—")}</div></div>
          <div class="fact">${window.icon("shield")}<div class="k">RELEASE</div><div class="v">${esc(g.release || "—")}</div></div>
          <div class="fact">${window.icon("star")}<div class="k">RATING</div><div class="v">${esc(g.rating || "—")}</div></div>
        </div>
        <div class="play-btn" data-focus data-key="play" data-action="launch" data-arg="${esc(g.id)}">
          <svg viewBox="0 0 24 24"><path d="M6 4 L20 12 L6 20 Z"/></svg>PLAY GAME
        </div>
        <div class="detail-links">
          <span><span class="btn-glyph">Y</span>${g.favorite ? "UNFAVORITE" : "FAVORITE"}</span>
          <span><span class="btn-glyph">B</span>LIBRARY</span>
        </div>
      </div>
      <div class="frame">
        <div class="inner ${art ? "" : "mono"}" style='${bg(art)}'>${art ? "" : esc(monogram(g.title))}</div>
      </div>`;
  }

  function card(key, action, arg, ic, title, blurb) {
    return `<div class="card" data-focus data-key="${key}" data-action="${action}" data-arg="${esc(arg)}">
      ${window.icon(ic)}<h3>${esc(title)}</h3><p>${esc(blurb)}</p></div>`;
  }

  function renderGames() {
    const counts = {};
    S.games.forEach((g) => (counts[g.system] = (counts[g.system] || 0) + 1));
    const favs = S.games.filter((g) => g.favorite).length;
    const order = ["all", "recent", "fav", "steam", "epic", "gog", "amazon", "lutris", "ports", "retro"];
    $("#platforms").innerHTML = order
      .filter((k) => k === "all" || k === "recent" || (k === "fav" ? favs : counts[k]))
      .map((k) => {
        const n = k === "all" ? S.games.length : k === "recent" ? recentGames().length : k === "fav" ? favs : counts[k];
        return card("plat-" + k, "filterOpen", k, SYSTEMS[k].icon, SYSTEMS[k].label, `${n} ${n === 1 ? "game" : "games"} · ${SYSTEMS[k].blurb}`);
      }).join("");
  }

  function renderMedia() {
    let h = S.apps.map((a) => card("app-" + a.id, "launch", a.id, a.icon || "stream", a.title, a.blurb || "")).join("");
    if (!S.apps.some((a) => a.id === "app-discord")) h += card("app-getdiscord", "fn", fn(() => installDiscord()), "chat", "Get Discord", "Installs it from Arch (kept up to date)");
    h += card("app-add", "fn", fn(() => addProgram()), "plus", "Add a program", "A launcher, PC port or tool you downloaded");
    h += `<div class="apps-note">Firefox and Files are for mouse and keyboard: close them with Ctrl+Q, or hold the Guide button. Manage your programs in Settings → Library.</div>`;
    $("#apps").innerHTML = h;
  }

  function renderAll() {
    renderTabs(); renderHome(); renderLibrary(); renderGames(); renderMedia(); renderSettingsCats();
    if (S.detailId) renderDetail();
  }

  // ------------------------------------------------------------------ settings
  function renderSettingsCats() {
    $("#setCats").innerHTML = CATS.map(([k, label, ic]) =>
      `<div class="cat ${k === S.cat ? "on" : ""}" data-focus data-key="cat-${k}" data-cat="${k}" data-action="enterPane">${window.icon(ic)}${label.toUpperCase()}</div>`).join("");
  }

  const row = (key, label, value, onPick, opts) => {
    opts = opts || {};
    const sub = opts.sub ? `<small>${esc(opts.sub)}</small>` : "";
    const val = opts.html ? value : esc(value ?? "");
    if (!onPick) return `<div class="row info"><span class="rl">${esc(label)}${sub}</span><span class="rv">${val}</span></div>`;
    return `<div class="row ${opts.danger ? "danger" : ""}" data-focus data-key="r-${esc(key)}" data-action="fn" data-arg="${fn(onPick)}">
      <span class="rl">${esc(label)}${sub}</span><span class="rv">${val}</span></div>`;
  };
  const onOff = (b) => (b ? `<span class="pill-on">On</span>` : "Off");
  const bars = (sig) => `<span class="sig">${[20, 40, 60, 80].map((t, i) => `<i class="${sig >= t ? "on" : ""}" style="height:${5 + i * 4}px"></i>`).join("")}</span>`;

  let paneSeq = 0;
  async function renderPane(cat, keepKey) {
    S.cat = cat;
    $$(".cat").forEach((c) => c.classList.toggle("on", c.dataset.cat === cat));
    const my = ++paneSeq;
    const pane = $("#setPane");
    if (!keepKey) pane.innerHTML = `<div class="note"><span class="spin"></span>Loading…</div>`;
    let html = "";
    try { html = await PANES[cat](); } catch (e) { html = `<div class="note">Couldn't load this: ${esc(e.message)}</div>`; }
    if (my !== paneSeq) return;          // user already moved on
    pane.innerHTML = html;
    pane.scrollTop = 0;
    if (keepKey && !S.modals.length && S.screen === "settings") {
      const el = $(`#setPane [data-key="${CSS.escape(keepKey)}"]`) || $("#setPane [data-focus]");
      if (el) focus(el); else focus($(`.cat[data-cat="${cat}"]`));
    }
  }
  const rerenderPane = () => {
    const inPane = S.focused && $("#setPane").contains(S.focused);
    return renderPane(S.cat, inPane ? S.focused.dataset.key : null);
  };

  const PANES = {
    async network() {
      const w = await api("/api/wifi");
      if (!w.available) return `<h3>NETWORK</h3><div class="note">${esc(w.error || "Networking unavailable")}</div>`;
      let h = `<h3>NETWORK</h3>`;
      h += row("ip", "Connection", w.wired ? `Wired · ${w.ip || "…"}` : (w.networks || []).find((n) => n.active) ? `Wi-Fi · ${w.ip || "…"}` : "Not connected");
      h += row("wifi", "Wi-Fi", onOff(w.enabled), async () => { await api("/api/wifi/radio", { on: !w.enabled }); rerenderPane(); }, { html: true });
      if (w.enabled) {
        h += row("scan", "Search for networks", "", async (el) => {
          el.querySelector(".rv").innerHTML = `<span class="spin"></span>Searching`;
          await api("/api/wifi?rescan=1"); rerenderPane();
        });
        for (const n of w.networks || []) {
          const status = n.active ? `<span class="pill-on">Connected</span>` : n.saved ? "Saved" : n.secure ? "🔒" : "Open";
          h += row("net-" + n.ssid, n.ssid, `${bars(n.signal)}${status}`, () => pickNetwork(n), { html: true });
        }
        if (!(w.networks || []).length) h += `<div class="note">No networks found yet.</div>`;
      }
      return h;
    },

    async bluetooth() {
      const b = await api("/api/bt");
      if (!b.available) return `<h3>BLUETOOTH</h3><div class="note">${esc(b.error)}</div>`;
      let h = `<h3>BLUETOOTH</h3>`;
      h += row("bt", "Bluetooth", onOff(b.powered), async () => { await api("/api/bt/radio", { on: !b.powered }); rerenderPane(); }, { html: true });
      h += row("btscan", "Search for devices", "", (el) => btScan(el), { sub: "Put your controller in pairing mode first" });
      for (const d of b.devices || []) {
        const st = d.connected ? `<span class="pill-on">Connected</span>` : d.paired ? "Paired" : "Available";
        h += row("dev-" + d.mac, d.name, st, () => pickDevice(d), { html: true, sub: d.icon && d.icon.includes("gaming") ? "Controller" : d.icon || "" });
      }
      if (!(b.devices || []).length) h += `<div class="note">No devices yet. Choose Search, then pair.</div>`;
      return h;
    },

    async audio() {
      const a = await api("/api/audio");
      if (!a.available) return `<h3>AUDIO</h3><div class="note">${esc(a.error)}</div>`;
      const def = (a.sinks || []).find((s) => s.default);
      let h = `<h3>AUDIO</h3>`;
      h += row("out", "Output", def ? def.name : "—", () => choose("Sound output",
        (a.sinks || []).map((s) => ({ label: s.name, hint: s.default ? "current" : "", value: s.id })),
        async (id) => { await api("/api/audio", { sink: id }); rerenderPane(); }));
      h += row("vol", "Volume", a.volume === null ? "—" : a.volume + "%", () => choose("Volume",
        [100, 90, 80, 70, 60, 50, 40, 30, 20, 10, 0].map((v) => ({ label: v + "%", value: v, hint: v === a.volume ? "current" : "" })),
        async (v) => { await api("/api/audio", { volume: v }); rerenderPane(); }, { focusValue: Math.round((a.volume || 0) / 10) * 10 }));
      h += row("mute", "Mute", onOff(a.muted), async () => { await api("/api/audio", { mute: !a.muted }); rerenderPane(); }, { html: true });
      return h;
    },

    async display() {
      const d = await api("/api/display");
      let h = `<h3>DISPLAY</h3><div class="note">Changes apply when the interface restarts (a few seconds; games close).</div>`;
      h += row("res", "Resolution", d.res === "auto" ? "Auto (TV native)" : d.res, () => choose("Resolution",
        [{ label: "Auto (TV native)", value: "auto" }].concat(d.modes.map((m) => ({ label: m, value: m }))),
        async (v) => { await api("/api/display", { res: v }); rerenderPane(); }, { focusValue: d.res }));
      h += row("hz", "Refresh rate", d.refresh === "auto" ? "Auto" : d.refresh + " Hz", () => choose("Refresh rate",
        [{ label: "Auto", value: "auto" }].concat(d.refreshes.map((r) => ({ label: r + " Hz", value: String(r) }))),
        async (v) => { await api("/api/display", { refresh: v }); rerenderPane(); }, { focusValue: String(d.refresh) }));
      h += row("hdr", "HDR", onOff(d.hdr), async () => { await api("/api/display", { hdr: !d.hdr }); rerenderPane(); }, { html: true, sub: "Only if your TV supports HDR" });
      h += row("vrr", "Variable refresh (VRR)", onOff(d.vrr), async () => { await api("/api/display", { vrr: !d.vrr }); rerenderPane(); }, { html: true, sub: "FreeSync / G-SYNC Compatible" });
      const RENDER = { auto: d.nvidia ? "Auto (software on NVIDIA)" : "Auto (GPU)", software: "Software", safe: "GPU, safe mode", gpu: "GPU, fastest" };
      h += row("render", "Menu rendering", RENDER[d.render] || d.render, () => choose("Menu rendering", [
        { label: RENDER.auto, value: "auto" },
        { label: "Software", value: "software", hint: "most reliable; menu only, games always use the GPU" },
        { label: "GPU, safe mode", value: "safe", hint: "smoother menu; try this if Software feels slow" },
        { label: "GPU, fastest", value: "gpu", hint: "fine on AMD and Intel; can show green blocks on NVIDIA" },
      ], async (v) => { await api("/api/display", { render: v }); rerenderPane(); },
        { focusValue: d.render, note: "How the Foxhaven menu itself is drawn. If you ever see blocks or garbage over the menu, pick Software. Applies when the interface restarts." }),
        { sub: "Only the menu; games are unaffected" });
      h += row("apply", "Apply and restart interface", "", () => confirmThen("Restart the interface?", "Running games will close.", async () => {
        await api("/api/session/restart", {}); toast("Restarting…", 6000);
      }));
      if (d.connector) h += row("conn", "Connected output", d.connector);
      return h;
    },

    async controllers() {
      await pollPlayers();
      let h = `<h3>CONTROLLERS &amp; PLAYERS</h3>`;
      h += row("who", "Who's playing", "", () => openPlayers(), { sub: "Each controller picks its player number (1–8). Shortcut: Select" });
      const pads = S.pads;
      if (!pads.length) h += `<div class="note">No controllers yet. Turn one on, or pair one below.</div>`;
      for (const p of pads) {
        const val = p.connected ? `${p.name}${p.battery != null ? ` · ${p.battery}%` : ""}` : "Not connected";
        h += row("pad-" + p.key, `Player ${p.slot} · ${playerName(p.slot)}`, val, () => pickPad(p), { sub: p.connected ? "" : p.name });
      }
      h += row("names", "Player names", S.names.slice(0, 2).join(", ") + "…", pickName);
      h += row("order", "Keep player order in games", onOff(S.padOrder), async () => {
        await api("/api/pads/order", { on: !S.padOrder }); S.padOrder = !S.padOrder; rerenderPane();
      }, { html: true, sub: "Emulators and non-Steam games. Steam games follow Steam's own controller order." });
      h += row("pair", "Pair a Bluetooth controller", "", async () => {
        S.cat = "bluetooth"; await renderPane("bluetooth");
        renderSettingsCats();
        const el = $('#setPane [data-key="r-btscan"]'); if (el) { focus(el); btScan(el); }
      });
      h += row("quit", "Quit a game", "Hold Select + Start");
      h += row("nav", "In menus", "A select · B back · Y favorite · Select players");
      return h;
    },

    async library() {
      const sys = await api("/api/system");
      let h = `<h3>LIBRARY</h3>`;
      h += row("refresh", "Refresh library", `${S.games.length} games`, (el) => doRefresh(el), { sub: "Rescan Steam, Epic, GOG, Amazon, Lutris and ROMs" });
      h += row("fe", "Front end", { foxhaven: "Foxhaven", "es-de": "ES-DE", "steam -gamepadui": "Steam Big Picture" }[sys.frontend] || sys.frontend,
        () => choose("Front end", [
          { label: "Foxhaven", value: "foxhaven", hint: "this one" },
          { label: "ES-DE", value: "es-de", hint: "retro-focused" },
          { label: "Steam Big Picture", value: "steam", hint: "Steam only" },
        ], (v) => confirmThen("Switch front end?", "The interface restarts. To come back, pick Foxhaven in that front end's settings, or edit couchos.conf.", async () => {
          await api("/api/frontend", { name: v }); toast("Switching…", 6000);
        })));
      h += row("roms", "Where ROMs go", "~/ROMs/<system>", null);
      // ---- programs you added yourself
      const c = await api("/api/custom");
      h += `<h3 style="margin-top:22px">YOUR PROGRAMS</h3>`;
      h += row("addprog", "Add a program", "", () => addProgram(),
        { sub: "AppImages, Linux programs, scripts, Windows .exe (Proton) and launchers like Hookshot" });
      if (!c.entries.length) h += `<div class="note">Nothing added yet. Download with Firefox (Apps), then add it here or right-click it in Files → "Add to Foxhaven".</div>`;
      for (const e of c.entries) {
        const what = { appimage: "AppImage", native: "Linux program", script: "Script", windows: "Windows (Proton)", desktop: "Installed app" }[e.run] || e.run;
        h += row("cus-" + e.id, e.title, e.exists ? (e.kind === "game" ? "Library" : "Apps") : "Missing", () => manageProgram(e),
          { sub: e.exists ? `${what} · ${e.where}` : "The file was moved or deleted. Put it back, or remove this." });
      }
      h += row("discord", c.discord ? "Remove Discord" : "Install Discord", c.discord ? "Installed" : "",
        () => (c.discord ? confirmThen("Remove Discord?", "Your Discord account and servers aren't affected.", async () => {
          toast("Removing Discord…", 30000);
          try { await api("/api/apps/discord", { install: false }); toast("Discord removed."); } catch (e) { toast(e.message, 6000); }
          await refreshLibraryView(); rerenderPane();
        }) : installDiscord()), { sub: "From Arch's own repositories, updated with the system" });
      return h;
    },

    async accounts() {
      const a = await api("/api/accounts");
      let h = `<h3>STORE ACCOUNTS</h3>`;
      h += `<div class="note">Sign in once and your games show up in the Library by themselves. Sign-in pages are easiest with a keyboard; you only do this once.</div>`;
      const steamApp = S.apps.find((x) => x.id === "app-steam-big-picture");
      const heroicApp = S.apps.find((x) => x.id === "app-heroic");
      h += row("steam", "Steam", a.steam.signedIn ? `Signed in${a.steam.name ? " as " + a.steam.name : ""}` : "Not signed in",
        steamApp ? () => openStore("steam", a.steam.signedIn) : null,
        { sub: steamApp ? (a.steam.signedIn ? "Opens Steam to switch accounts, shop or manage downloads" : "Opens Steam's sign-in") : "Steam isn't installed" });
      const heroicRow = (key, name, st) => row(key, name, st.signedIn ? `Signed in${st.name ? " as " + st.name : ""}` : "Not signed in",
        heroicApp ? () => openStore(key, st.signedIn) : null,
        { sub: heroicApp ? "Through Heroic" : "Heroic isn't installed" });
      h += heroicRow("epic", "Epic Games", a.epic);
      h += heroicRow("gog", "GOG", a.gog);
      h += heroicRow("amazon", "Amazon Games", a.amazon);
      h += `<div class="note">Back in Foxhaven, choose Settings → Library → Refresh if new games don't appear straight away.</div>`;
      return h;
    },
    async system() {
      const s = await api("/api/system");
      let h = `<h3>SYSTEM</h3>`;
      if (s.rebootPending) h += row("rb", "Restart to finish updating", "", () => ACTIONS.sys("reboot"),
        { danger: true, sub: "A new kernel, driver or graphics update is waiting" });
      if (s.live) {
        h += row("install", "Install CouchOS to a drive", "", () => installWizard(),
          { sub: "You're running from the USB stick. Installing gives you updates, backups and saved games" });
      } else {
        const u = S.updates || {};
        const val = u.checking ? "Checking…" : u.error ? "Couldn't check" : u.count ? `${u.count} available` : u.time ? "Up to date" : "Not checked yet";
        const when = s.lastUpdate ? `Last updated ${new Date(s.lastUpdate * 1000).toLocaleDateString()}` : "Never updated";
        h += row("upd", "System updates", val, (el) => offerUpdate(el), { sub: when });
      }
      h += row("kern", "Start with", s.kernelChoice === "backup" ? "Backup kernel" : "Main kernel", () => choose("Start with", [
        { label: "Main kernel", value: "main", hint: "recommended" },
        { label: "Backup kernel (LTS)", value: "backup", hint: "if the main one misbehaves" },
      ], async (v) => { await api("/api/kernel", { choice: v }); toast(`Takes effect next restart.`); rerenderPane(); }, { focusValue: s.kernelChoice }),
      { sub: s.kernelAuto ? "Switched automatically: the graphics driver didn't build for the main kernel" : "Applies from the next restart" });
      h += row("tz", "Time zone", s.timezone || "—", pickTimezone);
      h += row("restart", "Restart interface", "", () => confirmThen("Restart the interface?", "Running games will close.", async () => {
        await api("/api/session/restart", {}); toast("Restarting…", 6000);
      }));
      h += row("v", "Version", `${S.config.brand || "Foxhaven"} ${s.version}`);
      h += row("gpu", "Graphics", s.gpu || "—", null);
      h += row("drv", "Graphics driver", s.driver || "—");
      if (s.gpuMode === "basic") h += row("basic", "Graphics mode", "Basic (nouveau)", null, { sub: "This NVIDIA card needs its own driver: install to disk to get it" });
      if (s.bc250) h += row("bc250", "BC-250 GPU governor", s.bc250Governor === "running" ? "Running" : s.bc250Governor === "missing" ? "Not installed (GPU fixed at 1500 MHz)" : "Not running");
      h += row("ip", "IP address", s.ip || "—");
      h += row("disk", "Storage free", `${s.diskFreeGB} of ${s.diskTotalGB} GB`);
      h += row("k", "Kernel", s.kernel, null, s.backupKernel ? { sub: "Backup kernel: the main one failed to start. A system update usually fixes it." } : {});
      if (s.powerProfile) h += row("pp", "Power profile", s.powerProfile, null, { sub: "Switches to performance while a game runs" });
      h += row("up", "Up for", `${s.uptimeH} h`);
      return h;
    },

    async backups() {
      const b = await api("/api/backups");
      const gb = (n) => (n / 1073741824).toFixed(n >= 10737418240 ? 0 : 1);
      const day = (t) => new Date(t * 1000).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
      const age = (t) => { const d = Math.floor((Date.now() / 1000 - t) / 86400); return d === 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`; };
      let h = `<h3>SYSTEM BACKUPS</h3>`;
      if (b.live) return h + `<div class="note">Backups start once CouchOS is installed to a drive (Settings → System → Install CouchOS to a drive).</div>`;
      h += `<div class="note">The system, drivers and CouchOS settings (players, names, library history). Games and saves aren't included; they can be downloaded again.</div>`;
      if (!b.ready) {
        return h + row("setup", "Set up backup space", "20 GB", async () => {
          try { await api("/api/backups", { action: "size", gb: 20 }); toast("Backup space ready."); } catch (e) { toast(e.message, 6000); }
          rerenderPane();
        });
      }
      const total = Math.round(b.sizeBytes / 1073741824);
      h += row("space", "Backup space", `${gb(b.usedBytes)} of ${total} GB used`, () => choose("Backup space",
        [10, 15, 20, 30, 40, 60, 80].map((n) => ({ label: `${n} GB`, value: n, hint: n === total ? "current" : n === 20 ? "recommended" : "" })),
        async (n) => {
          toast("Resizing backup space…", 20000);
          try { await api("/api/backups", { action: "size", gb: n }); toast(`Backup space is now ${n} GB.`); } catch (e) { toast(e.message, 7000); }
          rerenderPane();
        }, { focusValue: total, note: "Each backup only stores what changed since the one before, so 20 GB keeps plenty." }));
      h += row("auto", "Automatic weekly backups", onOff(b.auto), async () => { await api("/api/backups", { action: "auto", on: !b.auto }); rerenderPane(); },
        { html: true, sub: "Plus one before every system update. Only taken while everything is working." });
      h += row("now", "Back up now", b.running ? `<span class="spin"></span>Working` : "", () => backupNow(), { html: true });
      if (b.snapshots.length) h += `<div class="note">Always kept: the newest, the one before the last update, and one that has worked for 14+ days (only replaced once a newer one has too).</div>`;
      if (!b.snapshots.length) h += `<div class="note">No backups yet. The first one is made automatically within a day of installing.</div>`;
      for (const s of b.snapshots) {
        const tags = [s.reason === "pre-update" ? "before an update" : s.reason, s.pinned ? "pinned" : "", s.proven ? "proven" : ""].filter(Boolean).join(" · ");
        h += row("bk-" + s.id, `${day(s.created)} · ${age(s.created)}`, s.proven ? `<span class="pill-on">✓ Proven</span>` : "", () => pickBackup(s),
          { html: true, sub: `${tags}${s.keep ? ` — kept: ${s.keep}` : ""}` });
      }
      return h;
    },

    async power() {
      let h = `<h3>POWER</h3>`;
      const mins = (m) => (m === 0 ? "Never" : m >= 60 ? `${m / 60} h` : `${m} min`);
      h += row("dim", "Dim the screen after", mins(S.idleDim), () => choose("Dim the screen after",
        [5, 10, 15, 30, 0].map((m) => ({ label: mins(m), value: m, hint: m === S.idleDim ? "current" : "" })),
        async (m) => { const r = await api("/api/idle", { dim: m }); S.idleDim = r.idleDim; rerenderPane(); }, { focusValue: S.idleDim }),
        { sub: "On the menus only. Any button wakes it." });
      h += row("autosleep", "Sleep after", mins(S.idleSleep), () => choose("Sleep after",
        [30, 60, 120, 240, 0].map((m) => ({ label: mins(m), value: m, hint: m === S.idleSleep ? "current" : "" })),
        async (m) => { const r = await api("/api/idle", { sleep: m }); S.idleSleep = r.idleSleep; rerenderPane(); }, { focusValue: S.idleSleep }),
        { sub: "Waits for games, downloads and updates to finish. Wake it with a controller or the power button." });
      h += row("sleep", "Sleep", "", () => ACTIONS.sys("suspend"));
      h += row("reboot", "Restart", "", () => confirmThen("Restart the console?", "", () => ACTIONS.sys("reboot")));
      h += row("off", "Shut down", "", () => confirmThen("Shut down the console?", "", () => ACTIONS.sys("poweroff")), { danger: true });
      return h;
    },
  };

  async function pickNetwork(n) {
    if (n.active) {
      return choose(n.ssid, [{ label: "Forget this network", value: "forget" }, { label: "Cancel", value: null }], async (v) => {
        if (v === "forget") { await api("/api/wifi/forget", { ssid: n.ssid }); rerenderPane(); }
      });
    }
    const connect = async (password) => {
      toast(`Connecting to ${n.ssid}…`, 30000);
      try { await api("/api/wifi/connect", { ssid: n.ssid, password }); toast(`Connected to ${n.ssid}.`); }
      catch (e) { toast(e.message || "Couldn't connect.", 5000); }
      rerenderPane();
    };
    if (n.secure && !n.saved) keyboard(`Password for ${n.ssid}`, "", { secret: true }, (pw) => connect(pw));
    else connect("");
  }

  async function btScan(el) {
    const rv = el && el.querySelector(".rv");
    if (rv) rv.innerHTML = `<span class="spin"></span>Searching (12 s)`;
    try { await api("/api/bt/scan", {}); } catch (e) { toast(e.message); }
    rerenderPane();
  }

  function pickDevice(d) {
    const opts = d.connected ? [{ label: "Remove", value: "remove" }, { label: "Cancel", value: null }]
      : [{ label: d.paired ? "Connect" : "Pair and connect", value: "pair" }, { label: "Remove", value: "remove" }, { label: "Cancel", value: null }];
    choose(d.name, opts, async (v) => {
      if (v === "pair") {
        toast(`Pairing ${d.name}…`, 40000);
        try { await api("/api/bt/pair", { mac: d.mac }); toast(`${d.name} connected.`); }
        catch (e) { toast(e.message, 6000); }
      } else if (v === "remove") {
        await api("/api/bt/remove", { mac: d.mac });
      }
      rerenderPane();
    });
  }

  function pickPad(p) {
    const opts = [];
    for (let n = 1; n <= 8; n++) opts.push({ label: `Player ${n} · ${playerName(n)}`, value: "slot:" + n, hint: n === p.slot ? "current" : "" });
    if (p.connected) opts.push({ label: "Rumble to find it", value: "rumble" });
    else opts.push({ label: "Forget this controller", value: "forget" });
    opts.push({ label: "Cancel", value: null });
    choose(p.name, opts, async (v) => {
      if (v === "rumble") { const r = await api("/api/pads/identify", { key: p.key }); toast(r.ok ? "Bzzt! That's the one." : "This controller can't rumble."); }
      else if (v === "forget") await api("/api/pads/forget", { key: p.key });
      else if (String(v).startsWith("slot:")) await api("/api/pads/assign", { key: p.key, slot: Number(v.slice(5)) });
      rerenderPane();
    }, { focusValue: "slot:" + p.slot });
  }

  function pickName() {
    const opts = [];
    for (let n = 1; n <= 8; n++) opts.push({ label: `Player ${n}`, hint: playerName(n), value: n });
    choose("Rename a player", opts, (n) => keyboard(`Name for player ${n}`, playerName(n).startsWith("Player ") ? "" : playerName(n), {}, async (name) => {
      const r = await api("/api/players/name", { slot: n, name });
      S.names = r.names || S.names; renderPlayerBadges(); rerenderPane();
    }));
  }

  function pickBackup(s) {
    const when = new Date(s.created * 1000).toLocaleString([], { weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });
    const opts = [{ label: "Restore this backup", value: "restore" },
      s.pinned ? { label: "Unpin", value: "unpin" } : { label: "Pin (keep forever)", value: "pin" }];
    if (!s.keep) opts.push({ label: "Delete", value: "delete" });
    opts.push({ label: "Cancel", value: null });
    choose(when, opts, async (v) => {
      if (v === "restore") {
        return confirmThen("Restore this backup?",
          `The console restarts, puts the system and CouchOS settings back to how they were on ${when}, then restarts again (a few minutes). Games and saves aren't touched.`,
          async () => {
            try { await api("/api/backups", { action: "restore", id: s.id }); toast("Restarting to restore…", 30000); }
            catch (e) { toast(e.message, 6000); }
          });
      }
      try { await api("/api/backups", { action: v, id: s.id }); } catch (e) { toast(e.message, 6000); }
      rerenderPane();
    }, { note: s.keep ? `Kept automatically: ${s.keep}.` : "" });
  }

  async function backupNow() {
    try { await api("/api/backups", { action: "now" }); } catch (e) { return toast(e.message, 5000); }
    $("#progTitle").textContent = "BACKING UP";
    $("#progPhase").textContent = "Copying what changed since the last backup…";
    $("#progClose").textContent = "Hide (keeps running)";
    $("#progRestart").hidden = true;
    openModal("progress");
    const tick = async () => {
      if (!S.modals.some((m) => m.id === "progress")) return;
      let j;
      try { j = await api("/api/backups/job"); } catch { return setTimeout(tick, 3000); }
      $("#progLog").textContent = (j.log || []).join("\n");
      if (j.running) return setTimeout(tick, 2000);
      $("#progTitle").textContent = j.rc === 0 ? "BACKUP COMPLETE" : "BACKUP DIDN'T FINISH";
      $("#progPhase").textContent = j.rc === 0 ? "Your system is safe." : "Nothing was changed. The reason is in the log above.";
      $("#progClose").textContent = "Close";
      if (S.cat === "backups") rerenderPane();
    };
    tick();
  }

  async function pickTimezone(onPick) {
    const zones = (await api("/api/timezones")).zones || [];
    const regions = [...new Set(zones.map((z) => z.split("/")[0]))];
    choose("Region", regions.map((r) => ({ label: r.replace(/_/g, " "), value: r })), (region) => {
      const cities = zones.filter((z) => z.startsWith(region + "/"));
      choose(region.replace(/_/g, " "), cities.map((z) => ({ label: z.slice(region.length + 1).replace(/_/g, " "), value: z })), async (tz) => {
        if (typeof onPick === "function") return onPick(tz);
        try { await api("/api/timezone", { tz }); toast(`Time zone set to ${tz}.`); } catch (e) { toast(e.message, 5000); }
        rerenderPane();
      });
    });
  }

  async function doRefresh(el) {
    const rv = el && el.querySelector(".rv");
    if (rv) rv.innerHTML = `<span class="spin"></span>Scanning`;
    try { await api("/api/refresh", {}); await refreshLibraryView(); toast(`Library refreshed: ${S.games.length} games.`); }
    catch { toast("Refresh failed. Check sync.log."); }
    if (S.screen === "settings") rerenderPane();
  }

  async function offerUpdate(el) {
    const rv = el && el.querySelector(".rv");
    if (rv) rv.innerHTML = `<span class="spin"></span>Checking`;
    let u;
    try { u = await api("/api/updates/check", {}); } catch (e) { toast(e.message, 5000); return rerenderPane(); }
    S.updates = u;
    if (u.error) { toast(`Couldn't check for updates: ${u.error}`, 6000); return rerenderPane(); }
    if (!u.count) { toast("Already up to date."); return rerenderPane(); }
    rerenderPane();
    const news = (u.news || []).map((n) => `• ${n.title} (${new Date(n.date * 1000).toLocaleDateString()})`).join("\n");
    const note = news
      ? `Arch news since your last update. If a post mentions manual steps, read it on archlinux.org/news first:\n${news}`
      : "Downloads and installs everything. Keep the console on until it finishes; it can't sleep or shut down meanwhile.";
    choose(`Install ${u.count} updates?`, [
      { label: "Install updates", value: 1 },
      ...(news ? [{ label: "Not now (read the news first)", value: null }] : [{ label: "Not now", value: null }]),
    ], () => runUpdate(), { note });
  }

  async function runUpdate(opts) {
    opts = opts || {};
    try { await api(opts.path || "/api/update", opts.body || {}); } catch (e) { if (!/already/.test(e.message)) return toast(e.message, 5000); }
    $("#progTitle").textContent = opts.title || "UPDATING";
    $("#progPhase").textContent = "Starting…";
    $("#progClose").textContent = "Hide (keeps running)";
    $("#progRestart").hidden = true;
    openModal("progress");
    const tick = async () => {
      if (!S.modals.some((m) => m.id === "progress")) return;
      let u;
      try { u = await api("/api/update"); } catch { return setTimeout(tick, 3000); }
      $("#progLog").textContent = (u.log || []).join("\n");
      if (u.running) { $("#progPhase").textContent = u.phase ? `${u.phase}…` : "Working…"; return setTimeout(tick, 2000); }
      const ok = u.rc === 0;
      $("#progTitle").textContent = opts.path
        ? (ok ? (opts.doneTitle || "INSTALLED") : "INSTALL DIDN'T FINISH")
        : (ok ? "UPDATE COMPLETE" : "UPDATE DIDN'T FINISH");
      $("#progPhase").textContent = ok
        ? (u.needsReboot ? `${u.changed} packages updated. Restart to finish.` : `${u.changed} packages updated.`)
        : "Nothing was broken: anything not updated stays as it was. Try again later.";
      $("#progClose").textContent = ok && u.needsReboot ? "Later" : "Close";
      if (ok && u.needsReboot) {
        const r = $("#progRestart");
        r.hidden = false; r.dataset.arg = fn(() => ACTIONS.sys("reboot"));
        focus(r);
      }
      S.updates = ok ? { time: Date.now() / 1000, count: 0 } : null;
      if (ok && opts.path) refreshLibraryView();
    };
    tick();
  }

  // ------------------------------------------------------------------ store sign-in
  function openStore(which, signedIn) {
    const steam = which === "steam";
    const name = { steam: "Steam", epic: "Epic Games", gog: "GOG", amazon: "Amazon Games" }[which];
    const how = steam
      ? (signedIn
        ? "Steam opens in Big Picture mode. Your Steam games are already in the Library."
        : "Steam opens in Big Picture mode. Sign in by scanning the QR code with the Steam app on your phone, or type your account name and password. The first start downloads a Steam update, which takes a few minutes.")
      : (signedIn
        ? `Heroic opens. Your ${name} games are already in the Library; install more from Heroic's Library page.`
        : `Heroic opens. Choose Manage Accounts in its left-hand menu, then log in to ${name}. Its sign-in page needs a mouse and keyboard.`);
    choose(signedIn ? `Open ${steam ? "Steam" : "Heroic"}` : `Sign in to ${name}`, [
      { label: `Open ${steam ? "Steam" : "Heroic"}`, value: "go" }, { label: "Cancel", value: null }],
      () => launch(steam ? "app-steam-big-picture" : "app-heroic"),
      { note: how + " To come back, hold the Guide button (or press Ctrl+Q in Heroic)." });
  }

  // ------------------------------------------------------------------ install from the live USB
  async function installWizard() {
    let info;
    try { info = await api("/api/install/disks"); } catch (e) { return toast(e.message, 5000); }
    if (!info.online) {
      return choose("Connect to the internet first", [
        { label: "Open network settings", value: "net" }, { label: "Cancel", value: null }],
        () => { S.cat = "network"; show("settings"); },
        { note: "Installing downloads the latest packages (about 3 GB), so CouchOS needs a connection. Wi-Fi you set up now carries over to the installed system." });
    }
    const usable = info.disks.filter((d) => d.ok);
    const label = (d) => `${d.model} · ${d.sizeGB} GB${d.tran ? " · " + d.tran : ""}`;
    const opts = info.disks.map((d) => ({ label: label(d), value: d,
      hint: !d.ok ? d.reason : d.windows ? "has Windows on it: it would be erased"
        : d.fs.length ? `has data on it (${d.fs.join(", ")}): it would be erased` : "empty" }));
    opts.push({ label: "Cancel", value: null });
    choose("Install CouchOS to…", opts, (d) => {
      if (!d.ok) return toast(d.reason, 5000);
      const plan = { disk: d, backupGb: 20, tz: info.timezone };
      pickInstallBackup(plan);
    }, { note: usable.length
      ? "Pick the drive the console will start from. The whole drive is used: everything on it is erased."
      : "No drive can take CouchOS: it needs one of at least 40 GB that isn't the USB stick." });
  }

  function pickInstallBackup(plan) {
    choose("Space for system backups", [10, 20, 30, 50].map((gb) => ({ label: `${gb} GB`, value: gb,
      hint: gb === 20 ? "recommended: keeps at least two working versions" : gb === 10 ? "tight: fewer older versions" : "" })),
      (gb) => { plan.backupGb = gb; pickInstallTz(plan); },
      { focusValue: 20, note: `Set aside on ${plan.disk.model} so CouchOS can roll itself back if an update ever breaks something. You can change it later in Settings → Backups.` });
  }

  function pickInstallTz(plan) {
    choose("Time zone", [
      { label: `Keep ${plan.tz.replace(/_/g, " ")}`, value: "keep" },
      { label: "Choose another", value: "pick" }], (v) => {
      if (v === "pick") return pickTimezone((tz) => { plan.tz = tz; askInstallPassword(plan); });
      askInstallPassword(plan);
    });
  }

  function askInstallPassword(plan, retry) {
    keyboard("Maintenance password", "", { secret: true }, (pw1) => {
      if ((pw1 || "").length < 4) { toast("Use at least 4 characters.", 4000); return askInstallPassword(plan, true); }
      keyboard("Type it again", "", { secret: true }, (pw2) => {
        if (pw1 !== pw2) { toast("Those didn't match. Let's try again.", 4000); return askInstallPassword(plan, true); }
        plan.password = pw1;
        confirmInstall(plan);
      });
    });
    if (!retry) toast("Only needed for the repair shell (Ctrl+Alt+F2). Write it down somewhere safe.", 6000);
  }

  function confirmInstall(plan) {
    const d = plan.disk;
    const what = d.windows ? "Windows and everything else on it" : d.fs.length ? "everything on it" : "the drive";
    choose(`Erase ${d.model}?`, [
      { label: "Don't install", value: null },
      { label: `Erase ${d.sizeGB} GB drive and install`, value: "go" }],
      () => runInstall(plan),
      { focusValue: null, note: `${label2(d)}: ${what} will be erased and CouchOS installed with ${plan.backupGb} GB of backup space, time zone ${plan.tz}. This takes 10 to 30 minutes and can't be undone.` });
  }
  const label2 = (d) => `${d.model} (${d.sizeGB} GB${d.tran ? ", " + d.tran : ""})`;

  async function runInstall(plan) {
    try {
      await api("/api/install", { disk: plan.disk.path, backupGb: plan.backupGb, tz: plan.tz, password: plan.password });
    } catch (e) { return toast(e.message, 7000); }
    plan.password = "";
    $("#progTitle").textContent = "INSTALLING COUCHOS";
    $("#progPhase").textContent = "Starting…";
    $("#progClose").textContent = "Hide (keeps running)";
    $("#progRestart").hidden = true;
    openModal("progress");
    const tick = async () => {
      let j;
      try { j = await api("/api/install/job"); } catch { return setTimeout(tick, 3000); }
      $("#progLog").textContent = (j.log || []).join("\n");
      if (j.running) { $("#progPhase").textContent = j.phase ? `${j.phase}…` : "Working…"; return setTimeout(tick, 2500); }
      if (!S.modals.some((m) => m.id === "progress")) openModal("progress");
      const ok = j.rc === 0;
      $("#progTitle").textContent = ok ? "COUCHOS IS INSTALLED" : "INSTALL DIDN'T FINISH";
      $("#progPhase").textContent = ok
        ? "Restart, and take out the USB stick while the screen is dark. CouchOS then starts from the drive."
        : "The last lines below say what went wrong. You can fix it and try again; the drive may need installing again from the start.";
      $("#progClose").textContent = ok ? "Later" : "Close";
      if (ok) {
        const r = $("#progRestart");
        r.hidden = false; r.dataset.arg = fn(() => ACTIONS.sys("reboot"));
        focus(r);
      }
    };
    tick();
  }

  // ------------------------------------------------------------------ your own programs
  const RUN_NAME = { appimage: "AppImage", native: "Linux program", script: "Script", windows: "Windows .exe",
    desktop: "Installed app", archive: "Archive" };
  const ago = (t) => { if (!t) return ""; const d = Math.floor((Date.now() / 1000 - t) / 86400); return d <= 0 ? "today" : d === 1 ? "yesterday" : `${d} days ago`; };

  async function addProgram() {
    let c;
    try { c = await api("/api/custom/candidates"); } catch (e) { return toast(e.message, 5000); }
    const opts = [];
    for (const f of c.files) {
      if (f.run === "archive") opts.push({ label: `Unpack ${f.name}`, value: f, hint: `${f.where} · ${ago(f.mtime)}` });
      else opts.push({ label: f.title, value: f, hint: `${f.added ? "added · " : ""}${RUN_NAME[f.run]} · ${f.where} · ${ago(f.mtime)}` });
    }
    for (const a of c.apps) opts.push({ label: a.title, value: a, hint: `${a.added ? "added · " : ""}Installed app` });
    opts.push({ label: "Open Firefox to download something", value: "firefox" });
    opts.push({ label: "Open Files to look around", value: "files" });
    opts.push({ label: "Cancel", value: null });
    choose("Add a program", opts, (v) => {
      if (v === "firefox") return launch("app-firefox");
      if (v === "files") return launch("app-files");
      if (v.run === "archive") return unpack(v);
      addFlow(v);
    }, { note: c.files.length || c.apps.length
      ? "Newest downloads first (Downloads, Programs, Games). Zips and other archives can be unpacked here."
      : "Nothing found yet. Download a program with Firefox, then come back. Files saved to Downloads, Programs or Games show up here." });
  }

  function unpack(f) {
    confirmThen(`Unpack ${f.name}?`, "It goes into its own folder in ~/Programs. The download itself stays where it is.", async () => {
      try { await api("/api/custom", { action: "extract", path: f.path }); } catch (e) { return toast(e.message, 6000); }
      toast("Unpacking…", 600000);
      let j;
      do { await sleep(700); j = await api("/api/custom/job"); } while (j.running);
      const r = j.result || {};
      if (r.error) return toast(r.error, 7000);
      toast(`Unpacked into ${r.where}.`);
      if (!r.found.length) return choose("Nothing to run inside", [{ label: "Open the folder in Files", value: 1 }, { label: "Close", value: null }],
        () => launch("app-files"), { note: "No AppImage, Linux program, script or .exe was found. Some ports need their game files added first: check the folder." });
      if (r.found.length === 1) return addFlow(r.found[0]);
      choose("Which one starts it?", [...r.found.map((x) => ({ label: x.name, value: x, hint: `${RUN_NAME[x.run]} · ${x.where}` })), { label: "Cancel", value: null }],
        (x) => addFlow(x), { note: "Usually the one named after the game, or a launcher." });
    });
  }

  function addFlow(f) {
    const note = f.run === "windows"
      ? "Runs through Proton. The first start downloads Proton (needs internet) and takes a minute. Installers and the programs they install share one Windows C: drive."
      : f.run === "desktop" ? "An app that's already installed." : `${RUN_NAME[f.run]} in ${f.where}.`;
    choose(`Add ${f.title}`, [
      { label: "As a game (Library → PC Ports)", value: "game" },
      { label: "As an app (Apps menu)", value: "app", hint: "launchers, tools, chat" },
      { label: "Cancel", value: null },
    ], (kind) => keyboard("Name it", f.title, {}, async (title) => {
      try {
        const r = await api("/api/custom", { action: "add", path: f.path, kind, title: title.trim() || f.title });
        await refreshLibraryView();
        toast(`${r.entry.title} is in ${kind === "game" ? "the Library (PC Ports)" : "Apps"}.`, 4000);
        if (S.screen === "settings") rerenderPane();
      } catch (e) { toast(e.message, 7000); }
    }), { note, focusValue: /launcher|builder|setup|install/i.test(f.name) ? "app" : "game" });
  }

  function manageProgram(e) {
    const opts = [];
    if (e.exists) opts.push({ label: "Start it", value: "start" });
    opts.push({ label: "Rename", value: "rename" });
    opts.push({ label: e.kind === "game" ? "Move to Apps" : "Move to Library (PC Ports)", value: "kind" });
    if (e.kind === "game") opts.push({ label: "Cover picture", value: "art", hint: e.art ? "set" : "" });
    if (e.exists) opts.push({ label: "Open its folder in Files", value: "open" });
    opts.push({ label: "Remove from the menu", value: "remove", hint: "the file stays" });
    opts.push({ label: "Cancel", value: null });
    const done = async (body, msg) => {
      try { await api("/api/custom", { id: e.id, ...body }); await refreshLibraryView(); if (msg) toast(msg); }
      catch (err) { toast(err.message, 6000); }
      if (S.screen === "settings") rerenderPane();
    };
    choose(e.title, opts, (v) => {
      if (v === "start") return launch(e.id);
      if (v === "rename") return keyboard("Rename", e.title, {}, (t) => done({ action: "rename", title: t }));
      if (v === "kind") return done({ action: "kind", kind: e.kind === "game" ? "app" : "game" }, e.kind === "game" ? "Moved to Apps." : "Moved to the Library.");
      if (v === "art") return pickArt(e, done);
      if (v === "open") return api("/api/custom", { action: "open", id: e.id }).catch((err) => toast(err.message, 5000));
      if (v === "remove") return confirmThen(`Remove ${e.title}?`, "Only the menu entry goes. The program's files stay in your folders.",
        () => done({ action: "remove" }, "Removed from the menu."));
    }, { note: e.file });
  }

  async function pickArt(e, done) {
    const r = await api("/api/custom/images");
    const opts = r.images.map((i) => ({ label: i.name, value: i.path, hint: `${i.where} · ${ago(i.mtime)}` }));
    if (e.art) opts.unshift({ label: "No picture", value: "" });
    opts.push({ label: "Cancel", value: null });
    choose("Cover picture", opts, (p) => done({ action: "art", path: p || null }, p ? "Cover picture set." : "Picture removed."),
      { note: r.images.length ? "Pictures from Downloads, Pictures, Programs and Games. A wide image (like a Steam banner) looks best."
        : "No pictures found. Save one from Firefox (right-click → Save Image) into Downloads first." });
  }

  function installDiscord() {
    confirmThen("Install Discord?", "Installed from Arch's own repositories, as part of a normal system update (so everything stays in step). It's then updated with the system.",
      () => runUpdate({ path: "/api/apps/discord", body: { install: true }, title: "INSTALLING DISCORD", doneTitle: "DISCORD INSTALLED" }));
  }

  // ------------------------------------------------------------------ chooser / confirm / keyboard
  function choose(title, options, onPick, opts) {
    opts = opts || {};
    $("#chooserTitle").textContent = title.toUpperCase();
    $("#chooserNote").textContent = opts.note || "";
    const box = $("#chooserOpts");
    box.scrollTop = 0;
    box.innerHTML = options.map((o, i) => `<div class="opt" data-focus data-key="o${i}" data-action="fn" data-arg="${fn(() => {
      closeModal(); if (o.value !== null && o.value !== undefined) onPick(o.value);
    })}"><span>${esc(o.label)}</span><span class="h">${esc(o.hint || "")}</span></div>`).join("");
    openModal("chooser");
    if (opts.focusValue !== undefined) {
      const i = options.findIndex((o) => String(o.value) === String(opts.focusValue));
      if (i >= 0) focus($(`#chooserOpts [data-key="o${i}"]`));
    }
  }

  function confirmThen(title, note, action) {
    choose(title, [{ label: "Yes", value: 1 }, { label: "Cancel", value: null }], () => action(), { note });
  }

  const KB = {
    lower: ["1234567890", "qwertyuiop", "asdfghjkl@", "zxcvbnm-_."],
    upper: ["1234567890", "QWERTYUIOP", "ASDFGHJKL@", "ZXCVBNM-_."],
    sym: ["!#$%^&*()=", "~`+[]{}\\|/", ";:'\",<>?€£", "§°¥¢©®™¿¡ "],
  };
  const OSK = { text: "", mode: "lower", secret: false, show: false, onDone: null, physical: false };

  function keyboard(title, initial, opts, onDone) {
    opts = opts || {};
    Object.assign(OSK, { text: initial || "", mode: "lower", secret: !!opts.secret, show: false, onDone, physical: false });
    $("#oskTitle").textContent = title.toUpperCase();
    renderKeys();
    openModal("osk");
    focus($('#oskKeys [data-key="k-q"]') || $("#oskKeys [data-focus]"));
  }
  function renderKeys() {
    const keyFocus = S.focused && $("#oskKeys").contains(S.focused) ? S.focused.dataset.key : null;
    const rows = KB[OSK.mode].map((r) => `<div class="krow">${[...r].map((ch) =>
      ch === " " ? "" : `<div class="key" data-focus data-key="k-${esc(ch)}" data-action="key" data-arg="${esc(ch)}">${esc(ch)}</div>`).join("")}</div>`).join("");
    const special = `<div class="krow">
      <div class="key wide ${OSK.mode === "upper" ? "on" : ""}" data-focus data-key="k-shift" data-action="key" data-arg="{shift}">SHIFT</div>
      <div class="key wide ${OSK.mode === "sym" ? "on" : ""}" data-focus data-key="k-sym" data-action="key" data-arg="{sym}">#+=</div>
      <div class="key wide space" data-focus data-key="k-space" data-action="key" data-arg="{space}">SPACE</div>
      <div class="key wide" data-focus data-key="k-bksp" data-action="key" data-arg="{bksp}">DELETE</div>
      ${OSK.secret ? `<div class="key wide" data-focus data-key="k-show" data-action="key" data-arg="{show}">${OSK.show ? "HIDE" : "SHOW"}</div>` : ""}
      <div class="key wide" data-focus data-key="k-done" data-action="key" data-arg="{done}">DONE</div></div>`;
    $("#oskKeys").innerHTML = rows + special;
    if (keyFocus) focus($(`#oskKeys [data-key="${CSS.escape(keyFocus)}"]`) || $("#oskKeys [data-focus]"));
    renderOskText();
  }
  function renderOskText() {
    $("#oskText").textContent = OSK.secret && !OSK.show ? "•".repeat(OSK.text.length) : OSK.text;
  }
  function oskKey(k) {
    if (k === "{shift}") { OSK.mode = OSK.mode === "upper" ? "lower" : "upper"; return renderKeys(); }
    if (k === "{sym}") { OSK.mode = OSK.mode === "sym" ? "lower" : "sym"; return renderKeys(); }
    if (k === "{show}") { OSK.show = !OSK.show; return renderKeys(); }
    if (k === "{space}") OSK.text += " ";
    else if (k === "{bksp}") OSK.text = OSK.text.slice(0, -1);
    else if (k === "{done}") { const t = OSK.text, cb = OSK.onDone; closeModal(); if (cb) cb(t); return; }
    else OSK.text += k;
    renderOskText();
  }

  // ------------------------------------------------------------------ screens & focus
  function show(screen, opts) {
    opts = opts || {};
    if (!opts.noHistory && S.screen !== screen) S.history.push({ screen: S.screen, focusKey: S.focused && S.focused.dataset.key });
    S.screen = screen;
    document.body.dataset.screen = screen;
    $$(".screen").forEach((s) => s.classList.toggle("active", s.id === "s-" + screen));
    renderTabs(); renderPlayerBadges();
    if (screen === "settings" && !opts.keepPane) { renderSettingsCats(); renderPane(S.cat); }
    const key = opts.focusKey;
    const first = {
      home: '[data-key="orb-play"]', library: ".tile", detail: '[data-key="play"]',
      games: ".card", media: ".card", settings: `.cat[data-cat="${S.cat}"]`,
    }[screen];
    const target = (key && $(`#s-${screen} [data-key="${CSS.escape(key)}"]`)) || $(`#s-${screen} ${first}`) || $(`#s-${screen} [data-focus]`);
    focus(target);
  }

  function back() {
    if (S.modals.length) return closeModal();
    if (S.screen === "settings" && S.focused && $("#setPane").contains(S.focused)) return focus($(`.cat[data-cat="${S.cat}"]`));
    if (S.screen === "home") return;
    const prev = S.history.pop() || { screen: "home" };
    show(prev.screen, { noHistory: true, focusKey: prev.focusKey, keepPane: true });
  }

  function restoreFocus() {
    if (S.modals.length) return;
    const key = S.focused && S.focused.dataset.key;
    const el = key && $(`#s-${S.screen} [data-key="${CSS.escape(key)}"]`);
    if (el) focus(el); else show(S.screen, { noHistory: true, keepPane: true });
  }

  function focusables() {
    const top = S.modals[S.modals.length - 1];
    const root = top ? $("#" + top.id) : $("#s-" + S.screen);
    return $$("[data-focus]", root).filter((el) => el.offsetParent !== null);
  }

  let catTimer = null;
  function focus(el) {
    if (!el) return;
    if (S.focused) S.focused.classList.remove("focused");
    S.focused = el;
    el.classList.add("focused");
    if (el.classList.contains("tile")) scrollGrid(el);
    else keepVisible(el);
    if (el.dataset.cat && el.dataset.cat !== S.cat) {
      clearTimeout(catTimer);
      const c = el.dataset.cat;
      $$(".cat").forEach((x) => x.classList.toggle("on", x.dataset.cat === c));
      catTimer = setTimeout(() => renderPane(c), 160);
    }
  }

  function scrollGrid(tile) {
    const wrap = $(".grid-wrap"), grid = $("#grid");
    const max = Math.max(0, grid.scrollHeight - wrap.clientHeight);
    const y = Math.min(max, Math.max(0, tile.offsetTop + tile.offsetHeight / 2 - wrap.clientHeight / 2));
    grid.style.transform = `translateY(${-y}px)`;
  }

  // Scroll overflow-hidden panes (settings, chooser lists) so the focused row is visible
  function keepVisible(el) {
    const v = el.closest(".pane, .opts, .panel-grid");
    if (!v) return;
    const er = el.getBoundingClientRect(), vr = v.getBoundingClientRect(), k = S.scale || 1;
    if (er.bottom > vr.bottom - 16) v.scrollTop += (er.bottom - vr.bottom) / k + 30;
    else if (er.top < vr.top + 16) v.scrollTop -= (vr.top - er.top) / k + 30;
  }

  // Spatial navigation: pick the nearest focusable in the pressed direction.
  function move(dir) {
    const cur = S.focused;
    const items = focusables();
    if (!cur || !items.includes(cur)) return focus(items[0]);
    // From a settings row, Left always returns to the current category
    if (dir === "left" && !S.modals.length && $("#setPane").contains(cur)) { focus($(`.cat[data-cat="${S.cat}"]`)); return sfx(); }
    const a = cur.getBoundingClientRect();
    const ax = a.left + a.width / 2, ay = a.top + a.height / 2;
    let best = null, bestScore = Infinity;
    for (const el of items) {
      if (el === cur) continue;
      const b = el.getBoundingClientRect();
      const bx = b.left + b.width / 2, by = b.top + b.height / 2;
      const dx = bx - ax, dy = by - ay;
      let main, cross;
      if (dir === "left") { main = -dx; cross = Math.abs(dy); }
      else if (dir === "right") { main = dx; cross = Math.abs(dy); }
      else if (dir === "up") { main = -dy; cross = Math.abs(dx); }
      else { main = dy; cross = Math.abs(dx); }
      if (main <= 4) continue;
      const score = main + cross * 2.2;
      if (score < bestScore) { bestScore = score; best = el; }
    }
    if (best) { focus(best); sfx(); }
  }

  function cycleTab(delta) {
    if (S.modals.length || S.screen === "home") return;
    const cur = S.screen === "detail" ? "library" : S.screen;
    const i = TABS.findIndex(([k]) => k === cur);
    const next = TABS[(i + delta + TABS.length) % TABS.length][0];
    S.history = [{ screen: "home" }];
    show(next, { noHistory: true });
  }

  // ------------------------------------------------------------------ actions
  const ACTIONS = {
    nav(arg) {
      if (arg === "play") {
        const last = recentGames()[0];
        return last ? launch(last.id) : show("library");
      }
      show(arg);
    },
    detail(id) { S.detailId = id; renderDetail(); show("detail"); },
    launch(id) { launch(id); },
    filter(k) { S.filter = k; renderLibrary(); focus($(`[data-key="chip-${k}"]`)); },
    filterOpen(k) { S.filter = k; S.query = ""; renderLibrary(); show("library"); },
    search() {
      keyboard("Search library", S.query, {}, (t) => {
        S.query = t.trim(); renderLibrary();
        focus($("#s-library .tile") || $('[data-key="chip-search"]'));
      });
    },
    power() { openModal("powerMenu"); },
    close() { closeModal(); },
    async sys(action) {
      if (S.modals.length && S.modals[S.modals.length - 1].id === "powerMenu") closeModal();
      try { await api("/api/power", { action }); } catch (e) { toast(e.message || "Couldn't do that. Check the logs.", 5000); }
      if (S.demo) toast(`Demo: the console would ${action === "suspend" ? "sleep" : action === "reboot" ? "restart" : "shut down"} now.`);
    },
    enterPane() { const el = $("#setPane [data-focus]"); if (el) focus(el); },
    fn(k, el) { const f = FN.get(k); if (f) f(el); },
    key(k) { oskKey(k); },
    async padIdentify(key) {
      const r = await api("/api/pads/identify", { key });
      if (!r.ok) toast("This controller can't rumble.");
    },
  };

  function activate(el) {
    if (!el) return;
    const f = ACTIONS[el.dataset.action];
    if (f) { sfx(true); f(el.dataset.arg, el); }
  }

  async function toggleFavorite() {
    let id = null;
    if (S.screen === "detail") id = S.detailId;
    else if (S.focused && S.focused.classList.contains("tile")) id = S.focused.dataset.arg;
    if (!id) return;
    const g = byId(id);
    const r = await api("/api/favorite", { id });
    if (g) g.favorite = r.favorite;
    toast(r.favorite ? `♥ ${g ? g.title : ""} added to favorites` : `Removed from favorites`);
    const key = S.focused && S.focused.dataset.key;
    renderLibrary(); renderGames();
    if (S.screen === "detail") { renderDetail(); focus($('[data-key="play"]')); }
    else focus($(`#s-library [data-key="${CSS.escape(key)}"]`) || $("#s-library .tile"));
  }

  async function launch(id) {
    const g = byId(id) || S.apps.find((a) => a.id === id);
    $("#launchTitle").textContent = g ? g.title : "";
    showOverlay("launchOverlay");
    try {
      await api("/api/launch", { id });
      setTimeout(() => hideOverlay("launchOverlay"), S.demo ? 2400 : 45000);
      if (S.demo) setTimeout(() => toast("Demo: your game would be running now."), 2400);
    } catch (e) {
      hideOverlay("launchOverlay");
      toast(e.body && e.body.error === "already running" ? `${e.body.title} is still running.` : "That one wouldn't start. Check launch.log.");
    }
  }

  function showOverlay(id) { $("#" + id).classList.add("show"); }
  function hideOverlay(id) { $("#" + id).classList.remove("show"); }
  function openModal(id) {
    const existing = S.modals.findIndex((m) => m.id === id);
    if (existing >= 0) S.modals.splice(existing, 1);   // reopening (chooser→chooser): keep the original return focus
    S.modals.push({ id, ret: existing >= 0 ? S._modalRet : S.focused });
    S._modalRet = S.modals[S.modals.length - 1].ret;
    showOverlay(id);
    focus($(`#${id} [data-focus]`));
  }
  function closeModal() {
    const m = S.modals.pop();
    if (!m) return;
    if (m.id === "playersScreen") onPlayersClosed();
    if (!S.modals.some((x) => x.id === m.id)) hideOverlay(m.id);
    let ret = m.ret && document.body.contains(m.ret) ? m.ret : null;
    // The element we came from may have been redrawn meanwhile: find its replacement by key
    if (!ret && m.ret && m.ret.dataset && m.ret.dataset.key && !S.modals.length) {
      ret = $(`#s-${S.screen} [data-key="${CSS.escape(m.ret.dataset.key)}"]`);
    }
    if (ret) focus(ret); else if (!S.modals.length) restoreFocus();
  }

  // Tiny UI sound using WebAudio: a soft tick. Silent if audio is unavailable.
  let actx = null;
  function sfx(confirm) {
    try {
      actx = actx || new (window.AudioContext || window.webkitAudioContext)();
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = "sine"; o.frequency.value = confirm ? 660 : 420;
      g.gain.setValueAtTime(0.0001, actx.currentTime);
      g.gain.exponentialRampToValueAtTime(confirm ? 0.05 : 0.025, actx.currentTime + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + 0.12);
      o.connect(g).connect(actx.destination); o.start(); o.stop(actx.currentTime + 0.13);
    } catch { /* no audio, no problem */ }
  }

  // ------------------------------------------------------------------ input
  function topModal() { return S.modals.length ? S.modals[S.modals.length - 1].id : null; }

  // Steam running in the background can mirror a controller as a second virtual pad, and its
  // desktop layout can turn buttons into key presses. Either way one press arrives twice;
  // drop the copy.
  const lastCmd = { cmd: null, t: 0, src: null };
  let lastPadInput = 0;
  function isDuplicate(cmd, src) {
    const t = performance.now();
    if (src === "key" && t - lastPadInput < 150) return true;          // key echo of a pad press
    const dup = cmd === lastCmd.cmd && t - lastCmd.t < 70 && src === "pad" && lastCmd.src === "pad";
    if (src === "pad") lastPadInput = t;
    Object.assign(lastCmd, { cmd, t, src });
    return dup;
  }

  function input(cmd, src, repeat) {
    // Any button wakes a dimmed screen and does nothing else
    if (wakeFromIdle()) return;
    if (!repeat && isDuplicate(cmd, src)) return;
    if (S.running || performance.now() < S.inputLockUntil) return;
    if ($("#launchOverlay").classList.contains("show")) return;
    const modal = topModal();
    if (modal === "playersScreen") {
      // Controllers move *themselves* (handled by couch-ui per controller), so ignore their
      // D-pad here; the keyboard moves whichever card is highlighted.
      if (cmd === "b" || cmd === "start" || cmd === "select") return closeModal();
      if (src === "pad") return;
      if (cmd === "left") return movePadBy(-1);
      if (cmd === "right") return movePadBy(1);
      if (cmd === "up" || cmd === "down") {
        const cards = focusables(); const i = cards.indexOf(S.focused);
        return focus(cards[(i + (cmd === "down" ? 1 : -1) + cards.length) % cards.length]);
      }
      if (cmd === "a") return activate(S.focused);
      return;
    }
    if (cmd === "select") { if (!modal) openPlayers(); return; }
    if (modal === "osk") {
      if (cmd === "x") return oskKey("{bksp}");
      if (cmd === "y") return oskKey("{space}");
      if (cmd === "start") return oskKey("{done}");
      if (cmd === "lb") { OSK.mode = OSK.mode === "upper" ? "lower" : "upper"; return renderKeys(); }
    }
    switch (cmd) {
      case "up": case "down": case "left": case "right": move(cmd); break;
      case "a": activate(S.focused); break;
      case "b": back(); break;
      case "x":
        if (!modal && S.screen === "library") { S.sort = S.sort === "az" ? "recent" : "az"; renderLibrary(); focus($("#s-library .tile")); }
        break;
      case "y": if (!modal && (S.screen === "library" || S.screen === "detail")) toggleFavorite(); break;
      case "lb": cycleTab(-1); break;
      case "rb": cycleTab(1); break;
      case "start": if (!modal) openModal("powerMenu"); break;
    }
  }

  const KEYS = { ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right", Enter: "a",
    Escape: "b", Backspace: "b", x: "x", y: "y", q: "lb", e: "rb", p: "start", Tab: "select" };
  document.addEventListener("keydown", (e) => {
    // A real keyboard types straight into the on-screen keyboard
    if (topModal() === "osk") {
      if (e.key.length === 1) { e.preventDefault(); OSK.physical = true; OSK.text += e.key; return renderOskText(); }
      if (e.key === "Backspace") { e.preventDefault(); OSK.physical = true; return oskKey("{bksp}"); }
      // Enter finishes when typing on a real keyboard; otherwise it presses the highlighted key
      if (e.key === "Enter" && (OSK.physical || !S.focused?.classList.contains("key"))) { e.preventDefault(); return oskKey("{done}"); }
    }
    const c = e.key === " " ? "a" : KEYS[e.key];
    if (c) { e.preventDefault(); document.body.classList.remove("mouse"); input(c, "key"); }
  });
  // Hover only steals focus right after the pointer really moved, so a redraw under a resting
  // mouse (or a synthetic move with the same coordinates) never yanks focus off the controller's row.
  let lastMouse = { x: -1, y: -1, t: 0 };
  document.addEventListener("mousemove", (e) => {
    if (e.clientX === lastMouse.x && e.clientY === lastMouse.y) return;
    lastMouse = { x: e.clientX, y: e.clientY, t: performance.now() };
    document.body.classList.add("mouse"); wakeFromIdle();
  });
  document.addEventListener("mouseover", (e) => {
    const el = e.target.closest("[data-focus]");
    if (!el || !document.body.classList.contains("mouse") || performance.now() - lastMouse.t > 200) return;
    if (focusables().includes(el)) focus(el);
  });
  document.addEventListener("click", (e) => { const el = e.target.closest("[data-focus]"); if (el && focusables().includes(el)) activate(el); });
  window.addEventListener("gamepadconnected", () => {
    setTimeout(pollPlayers, 600);   // couch-ui announces who joined as which player
  });

  // Gamepad (standard mapping): A0 B1 X2 Y3 LB4 RB5 Back8 Start9 Dpad12-15, left stick
  const BTN = { 0: "a", 1: "b", 2: "x", 3: "y", 4: "lb", 5: "rb", 8: "select", 9: "start", 12: "up", 13: "down", 14: "left", 15: "right" };
  const held = {};
  function pollPads(t) {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const active = {};
    for (const p of pads) {
      if (!p) continue;
      for (const [i, cmd] of Object.entries(BTN)) if (p.buttons[i] && p.buttons[i].pressed) active[cmd] = true;
      const [x, y] = p.axes;
      if (x < -0.55) active.left = true; if (x > 0.55) active.right = true;
      if (y < -0.55) active.up = true; if (y > 0.55) active.down = true;
    }
    for (const cmd of Object.keys(held)) if (!active[cmd]) delete held[cmd];
    for (const cmd of Object.keys(active)) {
      const h = held[cmd];
      const repeats = ["up", "down", "left", "right", "x"].includes(cmd) && (cmd !== "x" || topModal() === "osk");
      if (!h) { held[cmd] = { next: t + 380 }; document.body.classList.remove("mouse"); input(cmd, "pad"); }
      else if (repeats && t >= h.next) { h.next = t + 110; input(cmd, "pad", true); }
    }
    requestAnimationFrame(pollPads);
  }

  // ------------------------------------------------------------------ idle: dim, then sleep
  function wakeFromIdle() {
    S.lastActivity = performance.now();
    if (!document.body.classList.contains("idle")) return false;
    document.body.classList.remove("idle");
    return true;
  }

  let sleeping = false;
  async function idleTick() {
    const now = performance.now();
    if (S.running || topModal() === "progress") { S.lastActivity = now; return; }
    const mins = (now - S.lastActivity) / 60000;
    $("#idleClock").textContent = $("#clock").textContent;
    if (S.idleDim > 0 && mins >= S.idleDim) document.body.classList.add("idle");
    if (S.idleSleep > 0 && mins >= S.idleSleep && !sleeping) {
      const busy = S.status && S.status.busy;
      if (busy) {
        // Never cut off a download or update; try again once it's finished
        document.body.classList.add("idle");
        $("#idleMsg").textContent = `${busy}… sleeping once it's finished`;
        return;
      }
      sleeping = true;
      $("#idleMsg").textContent = "Going to sleep…";
      try { await api("/api/power", { action: "suspend" }); } catch { /* stay awake */ }
      S.slept = (S.slept || 0) + 1;
      // On wake-up the clock jumps; start counting again from now
      setTimeout(() => { sleeping = false; S.lastActivity = performance.now(); document.body.classList.remove("idle");
        $("#idleMsg").textContent = "Press any button"; }, 5000);
    } else if (!S.status || !S.status.busy) {
      $("#idleMsg").textContent = "Press any button";
    }
  }

  // ------------------------------------------------------------------ embers
  function embers() {
    const c = $("#embers"), ctx = c.getContext("2d");
    c.width = 1920; c.height = 1080;
    const sprite = document.createElement("canvas"); sprite.width = sprite.height = 32;
    const sg = sprite.getContext("2d"), grd = sg.createRadialGradient(16, 16, 0, 16, 16, 16);
    grd.addColorStop(0, "rgba(255,190,140,1)"); grd.addColorStop(0.25, "rgba(255,90,60,.8)"); grd.addColorStop(1, "rgba(200,30,40,0)");
    sg.fillStyle = grd; sg.fillRect(0, 0, 32, 32);
    const N = 70, P = [];
    const spawn = (p, init) => {
      const side = Math.random() < 0.82;
      p.x = side ? (Math.random() < 0.5 ? Math.random() * 520 : 1400 + Math.random() * 520) : 520 + Math.random() * 880;
      p.y = init ? Math.random() * 1080 : 1090 + Math.random() * 60;
      p.vy = 0.25 + Math.random() * 0.7; p.ph = Math.random() * 6.28; p.s = 4 + Math.random() * 12; p.a = 0.25 + Math.random() * 0.6;
    };
    for (let i = 0; i < N; i++) { const p = {}; spawn(p, true); P.push(p); }
    let frame = 0;
    (function tick() {
      requestAnimationFrame(tick);
      if (S.running || document.hidden || (frame++ & 1)) return;
      ctx.clearRect(0, 0, 1920, 1080);
      ctx.globalCompositeOperation = "lighter";
      for (const p of P) {
        p.y -= p.vy * 2; p.ph += 0.02; p.x += Math.sin(p.ph) * 0.5;
        if (p.y < -20) spawn(p, false);
        ctx.globalAlpha = p.a * Math.min(1, p.y / 700);
        ctx.drawImage(sprite, p.x - p.s / 2, p.y - p.s / 2, p.s, p.s);
      }
    })();
  }

  // ------------------------------------------------------------------ layout & boot
  function fit() {
    S.scale = Math.min(innerWidth / 1920, innerHeight / 1080);
    $("#stage").style.transform = `translate(-50%, -50%) scale(${S.scale})`;
    $("#stage").style.transformOrigin = "50% 50%";
  }

  function clock() {
    $("#clock").textContent = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  }

  async function boot() {
    fit(); addEventListener("resize", fit);
    clock(); setInterval(clock, 10000);
    await loadAll();
    renderChrome();
    renderAll();
    show("home", { noHistory: true });
    await pollStatus(); setInterval(pollStatus, 2000);
    await pollPlayers(); setInterval(() => { if (topModal() !== "playersScreen") pollPlayers(); }, 2500);
    // A gentle nudge when updates are waiting (checked in the background; never installed automatically)
    // Gentle nudges wait until no window (keyboard, chooser, progress) is open, so they never
    // cover a message the person is reading
    const nudge = (text, ms) => {
      if (topModal() || $("#toast").classList.contains("show")) return setTimeout(() => nudge(text, ms), 15000);
      toast(text, ms);
    };
    // Running from the USB stick: point at the installer once
    setTimeout(async () => {
      try { if ((await api("/api/system")).live) nudge("Running from the USB stick. To install: Settings → System → Install CouchOS to a drive", 8000); } catch { /* fine */ }
    }, 3000);
    setTimeout(async () => {
      try { S.updates = await api("/api/updates"); } catch { return; }
      if (S.updates && S.updates.count) nudge(`${S.updates.count} system updates available · Settings → System`, 5000);
    }, 8000);
    embers();
    requestAnimationFrame(pollPads);
    setInterval(idleTick, 5000);
    window.couch = { S, show, input, focus, openPlayers, idleTick, renderAll };   // handy for debugging from devtools
  }
  boot();
})();
