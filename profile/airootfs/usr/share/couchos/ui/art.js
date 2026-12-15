/* Vector artwork: line-art kitsune, fox-fire, brand mark, icons.
   All original, drawn as SVG so it stays crisp at 720p, 1080p or 4K. */
(function () {
  // Seated fox facing RIGHT (the right-hand copy is mirrored in CSS).
  const FOX_LINES = [
    // ears
    "M190 130 C186 100 188 70 198 38 C214 62 226 86 233 104",
    "M228 102 C236 76 247 52 264 28 C272 62 271 92 262 118",
    // brow, long snout, nose, jaw
    "M233 104 C242 106 254 110 262 118 C281 134 301 152 325 170 C330 173 329 179 323 181 C305 187 285 191 266 193",
    // cheek ruff
    "M266 193 C258 205 246 213 231 217 C244 223 249 233 241 244",
    // back of head, neck, back, haunch
    "M190 130 C176 150 166 178 162 206 C150 262 140 322 146 382 C150 432 160 482 182 522 C210 562 230 612 222 662",
    // chest + front leg + paw
    "M241 244 C263 282 273 332 267 382 C263 412 257 442 259 472 C261 542 263 602 265 668 C279 670 291 674 295 680 L234 680",
    "M237 472 C237 542 239 612 241 672",
    // bushy tail rising behind like a flame
    "M196 676 C124 702 52 684 32 612 C12 540 42 470 82 420 C108 388 114 352 98 314 C124 330 140 362 136 400 C132 444 104 484 96 532 C90 582 112 628 162 650",
  ];
  const FOX_DETAIL = [
    // inner ears
    "M199 52 C204 74 212 90 224 102", "M261 44 C259 68 256 88 252 104",
    // mask line from eye to snout
    "M255 140 C278 146 300 158 318 172",
    // cheek and chest ruff
    "M218 220 C226 232 228 246 224 258", "M248 286 C256 304 256 322 250 340", "M240 306 C246 320 246 334 242 348",
    "M188 176 C200 194 204 212 200 230",
    // haunch curve
    "M176 520 C196 540 206 566 206 596",
    // tail tip band and fur
    "M90 388 C104 380 120 382 132 392",
    "M62 560 C72 522 92 500 112 492", "M52 612 C72 592 102 592 124 604", "M72 470 C84 450 98 440 114 438",
  ];
  const FLAMES = [
    "M70 300 C46 250 78 214 62 160 C100 200 112 252 88 300",
    "M20 420 C0 370 24 320 10 270 C50 310 58 372 40 420",
    "M128 250 C116 214 138 190 130 150 C156 180 158 222 144 250",
    "M10 640 C-14 590 10 540 -6 490 C36 530 44 594 28 640",
    "M300 700 C296 664 322 646 318 610 C340 638 342 676 324 700",
    "M140 740 C124 706 150 680 142 644 C168 672 176 716 160 740",
  ];

  function path(d, attrs) { return `<path d="${d}" ${attrs || ""}/>`; }

  window.foxSVG = function (id) {
    const lines = FOX_LINES.map((d) => path(d)).join("");
    const detail = FOX_DETAIL.map((d) => path(d)).join("");
    const flames = FLAMES.map((d) => path(d, 'class="flame"')).join("");
    return `
<svg viewBox="-20 0 380 740" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="gold-${id}" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#f0d4a0"/><stop offset=".5" stop-color="#c9a26a"/><stop offset="1" stop-color="#8a6a3c"/>
    </linearGradient>
    <linearGradient id="fire-${id}" x1="0" y1="1" x2="0" y2="0">
      <stop offset="0" stop-color="#ff6a3d" stop-opacity=".9"/><stop offset=".6" stop-color="#d3313a" stop-opacity=".6"/><stop offset="1" stop-color="#8e1820" stop-opacity="0"/>
    </linearGradient>
    <filter id="blur-${id}" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="7"/></filter>
    <filter id="soft-${id}" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2.2"/></filter>
  </defs>
  <g fill="none" stroke="url(#fire-${id})" stroke-width="2.2" stroke-linecap="round" filter="url(#soft-${id})">${flames}</g>
  <g fill="none" stroke="#b8222c" stroke-width="10" stroke-linecap="round" stroke-linejoin="round" opacity=".5" filter="url(#blur-${id})">${lines}</g>
  <g fill="none" stroke="url(#gold-${id})" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round">${lines}</g>
  <g fill="none" stroke="url(#gold-${id})" stroke-width="1.3" stroke-linecap="round" opacity=".75">${detail}</g>
  <path class="eye" d="M262 146 C272 139 284 140 292 148 C282 152 271 152 262 146 Z" fill="#ff5a4a" stroke="#f0d4a0" stroke-width="1"
        style="filter: drop-shadow(0 0 6px #ff3b30)"/>
</svg>`;
  };

  // Small fox-head emblem in a diamond, for the brand
  window.BRAND_MARK = `
    <defs><linearGradient id="bm" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f0d4a0"/><stop offset="1" stop-color="#a5814c"/></linearGradient></defs>
    <g fill="none" stroke="url(#bm)" stroke-width="1.6" stroke-linejoin="round">
      <path d="M32 3 L61 32 L32 61 L3 32 Z"/>
      <path d="M32 9 L55 32 L32 55 L9 32 Z" opacity=".5"/>
      <path d="M20 22 L24 34 L32 44 L40 34 L44 22 L36 29 L32 26 L28 29 Z"/>
    </g>
    <path d="M29.5 35 L31 36.5 M34.5 35 L33 36.5" stroke="#ff5a4a" stroke-width="1.6" stroke-linecap="round"/>`;

  // Line icons on a 48x48 grid
  window.ICONS = {
    library: '<path d="M10 18 L17 8 H31 L38 18 L24 41 Z"/><path d="M10 18 H38"/><path d="M17 8 L21 18 L24 41 L27 18 L31 8"/>',
    games: '<path d="M8 6 H22 V20 H8 Z"/><path d="M26 6 H40 V20 H26 Z"/><path d="M8 26 H22 V40 H8 Z"/><path d="M33 26 L40 33 L33 40 L26 33 Z"/>',
    play: '<path d="M7 34 L9 13 L17 23 L24 7 L31 23 L39 13 L41 34 Z"/><path d="M10 40 H38"/><circle cx="24" cy="7" r="1.6"/><circle cx="9" cy="13" r="1.3"/><circle cx="39" cy="13" r="1.3"/>',
    media: '<path d="M6 16 C12 10 18 22 24 16 S36 10 42 16"/><path d="M6 25 C12 19 18 31 24 25 S36 19 42 25"/><path d="M6 34 C12 28 18 40 24 34 S36 28 42 34"/>',
    settings: '<circle cx="24" cy="24" r="6.5"/><path d="M24 5 V11 M24 37 V43 M5 24 H11 M37 24 H43 M10.6 10.6 L14.8 14.8 M33.2 33.2 L37.4 37.4 M10.6 37.4 L14.8 33.2 M33.2 14.8 L37.4 10.6"/><circle cx="24" cy="24" r="14"/>',
    compass: '<circle cx="24" cy="24" r="17"/><path d="M24 4 V10 M24 38 V44 M4 24 H10 M38 24 H44"/><path d="M24 13 L28 24 L24 35 L20 24 Z"/>',
    tower: '<path d="M14 42 V18 H34 V42"/><path d="M12 18 H36 L34 12 H14 Z"/><path d="M14 12 V8 H18 V12 M22 12 V8 H26 V12 M30 12 V8 H34 V12"/><path d="M21 42 V32 A3 3 0 0 1 27 32 V42"/><path d="M8 42 H40"/>',
    shield: '<path d="M24 5 L39 10 V22 C39 32 32 39 24 43 C16 39 9 32 9 22 V10 Z"/><path d="M24 14 L27 21 L34 21 L28.5 25.5 L30.5 33 L24 28.5 L17.5 33 L19.5 25.5 L14 21 L21 21 Z"/>',
    star: '<path d="M24 5 L29.5 18.5 L44 19.5 L33 29 L36.5 43 L24 35.5 L11.5 43 L15 29 L4 19.5 L18.5 18.5 Z"/>',
    temp: '<path d="M20 28 V9 A4 4 0 0 1 28 9 V28 A8 8 0 1 1 20 28 Z"/><circle cx="24" cy="34" r="3"/><path d="M24 31 V16"/>',
    pulse: '<path d="M4 26 H14 L18 14 L24 38 L29 20 L32 26 H44"/>',
    fan: '<circle cx="24" cy="24" r="3"/><path d="M24 21 C20 13 26 5 31 9 C35 13 29 19 24 21 Z"/><path d="M27 24 C35 20 43 26 39 31 C35 35 29 29 27 24 Z"/><path d="M24 27 C28 35 22 43 17 39 C13 35 19 29 24 27 Z"/><path d="M21 24 C13 28 5 22 9 17 C13 13 19 19 21 24 Z"/>',
    stream: '<rect x="6" y="9" width="36" height="24" rx="2"/><path d="M18 41 H30 M24 33 V41"/><path d="M21 16 L29 21 L21 26 Z"/>',
    controller: '<path d="M14 15 H34 C40 15 43 22 44 30 C45 37 40 40 36 35 L32 31 H16 L12 35 C8 40 3 37 4 30 C5 22 8 15 14 15 Z"/><path d="M14 21 V27 M11 24 H17"/><circle cx="32" cy="22" r="1.4"/><circle cx="35.5" cy="25.5" r="1.4"/>',
    retro: '<rect x="11" y="5" width="26" height="38" rx="3"/><rect x="15" y="9" width="18" height="14"/><path d="M17 31 V37 M14 34 H20"/><circle cx="30" cy="32" r="1.6"/><circle cx="33" cy="36" r="1.6"/>',
    store: '<path d="M8 18 L11 8 H37 L40 18"/><path d="M8 18 C8 22 14 22 14 18 C14 22 21 22 21 18 C21 22 27 22 27 18 C27 22 34 22 34 18 C34 22 40 22 40 18"/><path d="M10 22 V40 H38 V22"/><path d="M20 40 V30 H28 V40"/>',
    web: '<circle cx="24" cy="24" r="18"/><path d="M6 24 H42"/><path d="M24 6 C17 12 17 36 24 42 C31 36 31 12 24 6"/>',
    folder: '<path d="M5 13 V38 H43 V17 H23 L19 12 H6 Z"/><path d="M5 20 H43"/>',
    chat: '<path d="M8 10 H40 V31 H22 L13 39 V31 H8 Z"/><circle cx="17" cy="21" r="1.5"/><circle cx="24" cy="21" r="1.5"/><circle cx="31" cy="21" r="1.5"/>',
    windows: '<path d="M7 11 L22 9 V23 H7 Z"/><path d="M26 8.5 L41 6.5 V23 H26 Z"/><path d="M7 27 H22 V39 L7 37 Z"/><path d="M26 27 H41 V41.5 L26 39.5 Z"/>',
    apps: '<rect x="8" y="8" width="13" height="13" rx="2"/><rect x="27" y="8" width="13" height="13" rx="2"/><rect x="8" y="27" width="13" height="13" rx="2"/><rect x="27" y="27" width="13" height="13" rx="2"/>',
    user: '<circle cx="24" cy="17" r="8"/><path d="M8 41 C9 31 16 27 24 27 C32 27 39 31 40 41"/>',
    plus: '<circle cx="24" cy="24" r="18"/><path d="M24 15 V33 M15 24 H33"/>',
    refresh: '<path d="M39 22 A15 15 0 1 0 36 33"/><path d="M40 12 V22 H30"/>',
    display: '<rect x="5" y="9" width="38" height="24" rx="2"/><path d="M18 41 H30 M24 33 V41"/>',
    power: '<path d="M24 6 V22"/><path d="M14 12 A15 15 0 1 0 34 12"/>',
    wifi: '<path d="M6 19 C16 9 32 9 42 19"/><path d="M12 25 C19 18 29 18 36 25"/><path d="M18 31 C21 28 27 28 30 31"/><circle cx="24" cy="37" r="1.8"/>',
    info: '<circle cx="24" cy="24" r="18"/><path d="M24 22 V34"/><circle cx="24" cy="15" r="1.5"/>',
    bluetooth: '<path d="M15 15 L33 33 L24 42 V6 L33 15 L15 33"/>',
    exit: '<path d="M20 8 H8 V40 H20"/><path d="M18 24 H42 M34 16 L42 24 L34 32"/>',
  };

  window.icon = function (name, cls) {
    return `<svg viewBox="0 0 48 48" class="${cls || ""}">${window.ICONS[name] || window.ICONS.star}</svg>`;
  };
})();
