// Shared UI pieces for the review panel, the toast and the options page:
// icons, motion helpers, confetti and a toast. Loaded right after shared.js.
// Every animation is skipped when the system asks for reduced motion.
(function (root) {
  const AP = root.AP;
  if (!AP || AP.__ui) return;
  AP.__ui = true;

  // ---- Icons (24x24, stroked) ------------------------------------------------
  const P = {
    plane: '<path d="M22 2 11 13"/><path d="M22 2 15 22l-4-9-9-4z"/>',
    refresh: '<path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 4v5h-5"/>',
    minus: '<path d="M5 12h14"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    x: '<path d="M18 6 6 18M6 6l12 12"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    "check-circle": '<circle cx="12" cy="12" r="10"/><path d="m8 12.5 2.8 2.8L16.5 9.5"/>',
    "alert-circle": '<circle cx="12" cy="12" r="10"/><path d="M12 7.5v5M12 16.5h.01"/>',
    "minus-circle": '<circle cx="12" cy="12" r="10"/><path d="M8 12h8"/>',
    alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
    eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    "eye-off": '<path d="m3 3 18 18"/><path d="M10.6 5.1A10.9 10.9 0 0 1 12 5c6.5 0 10 7 10 7a17.6 17.6 0 0 1-3.2 4.2M6.6 6.6C3.9 8.4 2 12 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
    sparkle: '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M19 15.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    users: '<circle cx="9" cy="8" r="4"/><path d="M1.5 21a7.5 7.5 0 0 1 15 0"/><path d="M16 3.5a4 4 0 0 1 0 9M22.5 21a7 7 0 0 0-4-6.3"/>',
    "user-plus": '<circle cx="9" cy="8" r="4"/><path d="M1.5 21a7.5 7.5 0 0 1 15 0M19 8v6M16 11h6"/>',
    book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>',
    clipboard: '<rect x="8" y="2" width="8" height="4" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/>',
    sliders: '<path d="M4 21v-7M4 10V3M12 21v-9M12 8V3M20 21v-5M20 12V3M1 14h6M9 8h6M17 16h6"/>',
    briefcase: '<rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2M2 13h20"/>',
    "map-pin": '<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0z"/><circle cx="12" cy="10" r="3"/>',
    link: '<path d="M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7"/><path d="M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7"/>',
    cap: '<path d="M22 10 12 5 2 10l10 5 10-5z"/><path d="M6 12v5c3 2 9 2 12 0v-5"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
    "shield-check": '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="m9 12 2 2 4-4"/>',
    heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z"/>',
    file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
    "file-text": '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h6"/>',
    upload: '<path d="M12 16V4M6 10l6-6 6 6"/><path d="M4 20h16"/>',
    download: '<path d="M12 4v12M6 10l6 6 6-6"/><path d="M4 20h16"/>',
    search: '<circle cx="11" cy="11" r="7.5"/><path d="m21 21-4.6-4.6"/>',
    trash: '<path d="M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>',
    "chevron-down": '<path d="m6 9 6 6 6-6"/>',
    "chevron-right": '<path d="m9 6 6 6-6 6"/>',
    "arrow-right": '<path d="M5 12h14M13 5l7 7-7 7"/>',
    "arrow-left": '<path d="M19 12H5M11 19l-7-7 7-7"/>',
    "arrow-up": '<path d="M12 19V5M5 12l7-7 7 7"/>',
    target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2.5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
    lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    unlock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.6-1.7"/>',
    layers: '<path d="m12 2 10 5-10 5L2 7z"/><path d="m2 17 10 5 10-5M2 12l10 5 10-5"/>',
    copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    globe: '<circle cx="12" cy="12" r="10"/><path d="M2 12h20M12 2a15 15 0 0 1 0 20M12 2a15 15 0 0 0 0 20"/>',
    key: '<circle cx="7.5" cy="15.5" r="4.5"/><path d="m10.7 12.3 9.8-9.8M17 6l3 3M14.5 8.5l2 2"/>',
    mail: '<rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 6-10 7L2 6"/>',
    "list-check": '<path d="M11 6h10M11 12h10M11 18h10"/><path d="m3 6 1.5 1.5L7 5M3 12l1.5 1.5L7 11M3 18l1.5 1.5L7 17"/>',
    keyboard: '<rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/>',
    external: '<path d="M15 3h6v6M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
    clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
    undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>',
    inbox: '<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5.1 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.5-6.9A2 2 0 0 0 16.7 4H7.3a2 2 0 0 0-1.8 1.1z"/>',
    message: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    zap: '<path d="M13 2 3 14h9l-1 8 10-12h-9z"/>',
    wand: '<path d="m21.6 3.6-1.2-1.2a1.2 1.2 0 0 0-1.7 0L2.4 18.6a1.2 1.2 0 0 0 0 1.7l1.2 1.3a1.2 1.2 0 0 0 1.7 0L21.6 5.4a1.2 1.2 0 0 0 0-1.8"/><path d="m14 7 3 3M5 6v4M19 14v4M10 2v2M7 8H3M21 16h-4M11 3H9"/>',
    tag: '<path d="M12.6 2.6A2 2 0 0 0 11.2 2H4a2 2 0 0 0-2 2v7.2a2 2 0 0 0 .6 1.4l8.7 8.7a2.4 2.4 0 0 0 3.4 0l6.6-6.6a2.4 2.4 0 0 0 0-3.4z"/><circle cx="7.5" cy="7.5" r="1.2"/>',
    star: '<path d="m12 2.5 2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5-4.8-4.6 6.6-.9z"/>',
    "x-circle": '<circle cx="12" cy="12" r="10"/><path d="m15 9-6 6M9 9l6 6"/>',
    calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    trend: '<path d="m22 7-8.5 8.5-5-5L2 17"/><path d="M16 7h6v6"/>',
    wallet: '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
    "file-check": '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="m9 15 2 2 4-4"/>',
    send: '<path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/>',
    award: '<circle cx="12" cy="8" r="6"/><path d="M15.5 12.9 17 22l-5-3-5 3 1.5-9.1"/>',
  };
  AP.icon = (name, size = 16, cls = "") =>
    `<svg class="i ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${P[name] || ""}</svg>`;

  // ---- Small helpers --------------------------------------------------------
  AP.reducedMotion = () => !!(root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches);
  AP.initials = (name) => String(name || "").trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "?";
  AP.hue = (s) => { let h = 7; for (const ch of String(s || "")) h = (h * 31 + ch.codePointAt(0)) >>> 0; return h % 360; };

  // The element to highlight on the page for a form field (radio groups: their box).
  AP.fieldBox = (e) => {
    const el = e && e.els && e.els[0];
    if (!el) return null;
    if (e.kind === "radio" || e.kind === "checkgroup") return el.closest("fieldset") || el.parentElement;
    return el.getClientRects().length ? el : el.parentElement;
  };

  // A soft glow on a page element, e.g. right after ApplyPilot fills it.
  const GLOW = { fill: "99,102,241", ai: "139,92,246", ok: "16,185,129", warn: "245,158,11", bad: "239,68,68" };
  AP.glow = (el, tone = "fill") => {
    if (!el || !el.animate || AP.reducedMotion()) return;
    const c = GLOW[tone] || GLOW.fill;
    el.animate(
      [{ boxShadow: `0 0 0 0 rgba(${c},0)` }, { boxShadow: `0 0 0 6px rgba(${c},.38)`, offset: 0.3 }, { boxShadow: `0 0 0 0 rgba(${c},0)` }],
      { duration: 950, easing: "cubic-bezier(.2,.8,.2,1)" },
    );
  };

  // Re-arrange or re-render a list and let items glide to their new places (FLIP).
  AP.flip = (container, mutate, selector = "[data-id]") => {
    const before = new Map();
    if (!AP.reducedMotion()) for (const el of container.querySelectorAll(selector)) { const r = el.getBoundingClientRect(); if (r.width || r.height) before.set(el.dataset.id, [r.left, r.top]); }
    mutate();
    if (!before.size) return;
    for (const el of container.querySelectorAll(selector)) {
      const at = before.get(el.dataset.id);
      if (!at || !el.animate) continue;
      const r = el.getBoundingClientRect();
      const dx = at[0] - r.left, dy = at[1] - r.top;
      if (Math.abs(dx) > 2 || Math.abs(dy) > 2) el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 380, easing: "cubic-bezier(.2,.8,.2,1)" });
    }
  };

  // Add a class that plays a CSS animation once, then remove it.
  AP.play = (el, cls) => {
    if (!el) return;
    el.classList.remove(cls);
    void el.offsetWidth;
    el.classList.add(cls);
    const done = (e) => {
      if (e && e.target !== el) return; // a child's animation ended, not ours
      el.classList.remove(cls);
      el.removeEventListener("animationend", done);
    };
    el.addEventListener("animationend", done);
    setTimeout(done, 1600);
  };

  // Numbers that count up when they appear.
  AP.countUp = (el, to, ms = 700) => {
    if (!el) return;
    if (AP.reducedMotion() || !to) { el.textContent = to; return; }
    const t0 = performance.now();
    const step = (t) => {
      const k = Math.min(1, (t - t0) / ms);
      el.textContent = Math.round(to * (1 - Math.pow(1 - k, 3)));
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };

  // A short confetti burst from a point on screen (for "you're done" moments).
  AP.confetti = (parent, origin) => {
    if (AP.reducedMotion() || typeof document === "undefined") return;
    const dpr = Math.min(2, root.devicePixelRatio || 1);
    const W = root.innerWidth, H = root.innerHeight;
    const cv = document.createElement("canvas");
    cv.setAttribute("aria-hidden", "true");
    cv.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:2147483647";
    cv.width = W * dpr;
    cv.height = H * dpr;
    (parent || document.body).appendChild(cv);
    const g = cv.getContext("2d");
    g.scale(dpr, dpr);
    const o = origin || { x: W / 2, y: H / 3 };
    const colors = ["#6366f1", "#8b5cf6", "#10b981", "#f59e0b", "#ec4899", "#06b6d4"];
    const parts = Array.from({ length: 90 }, () => {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 0.95;
      const v = 6 + Math.random() * 8;
      return { x: o.x, y: o.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: Math.random() * 6.28, vr: (Math.random() - 0.5) * 0.35, w: 5 + Math.random() * 6, h: 3 + Math.random() * 4, c: colors[(Math.random() * colors.length) | 0] };
    });
    const t0 = performance.now();
    const frame = (t) => {
      const k = (t - t0) / 1800;
      g.clearRect(0, 0, W, H);
      for (const p of parts) {
        p.vy += 0.26; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
        g.save();
        g.globalAlpha = Math.max(0, 1 - k * k);
        g.translate(p.x, p.y);
        g.rotate(p.r);
        g.fillStyle = p.c;
        g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        g.restore();
      }
      if (k < 1) requestAnimationFrame(frame);
      else cv.remove();
    };
    requestAnimationFrame(frame);
  };

  // ---- Toast ------------------------------------------------------------------
  // In its own shadow root, so no page's CSS can change it. Only one shows at a time.
  const TONES = { info: "info", success: "check-circle", warn: "alert", error: "alert-circle" };
  const TOAST_CSS = `
    :host{all:initial}
    .wrap{position:fixed;left:50%;bottom:22px;transform:translateX(-50%);z-index:2147483647;display:grid;justify-items:center;pointer-events:none;
      font:13px/1.45 Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased}
    .wrap.left{left:24px;transform:none;justify-items:start}
    .wrap.right{left:auto;right:24px;transform:none;justify-items:end}
    .toast{grid-area:1/1;position:relative;display:flex;align-items:center;gap:11px;min-width:260px;max-width:min(460px,calc(100vw - 32px));
      padding:10px 12px 12px;border-radius:16px;background:rgba(15,23,42,.96);color:#f8fafc;overflow:hidden;
      box-shadow:0 16px 40px rgba(15,23,42,.32),0 2px 6px rgba(15,23,42,.2),inset 0 0 0 1px rgba(255,255,255,.08);
      animation:tin .42s cubic-bezier(.34,1.56,.64,1) both}
    .toast.out{animation:tout .22s ease-in both}
    .ic{flex:none;display:grid;place-items:center;width:30px;height:30px;border-radius:10px}
    .info .ic{background:rgba(129,140,248,.2);color:#c7d2fe}.success .ic{background:rgba(52,211,153,.18);color:#6ee7b7}
    .warn .ic{background:rgba(251,191,36,.18);color:#fcd34d}.error .ic{background:rgba(248,113,113,.2);color:#fca5a5}
    .tx{flex:1;min-width:0}
    .tx small{display:block;font-size:10.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:#94a3b8;margin-bottom:1px}
    .act{pointer-events:auto;flex:none;display:inline-flex;align-items:center;gap:6px;background:rgba(255,255,255,.12);color:#fff;border:0;border-radius:10px;
      padding:7px 11px;font:inherit;font-weight:650;cursor:pointer;transition:background .2s}
    .act:hover{background:rgba(255,255,255,.22)}.act:focus-visible{outline:2px solid #a5b4fc;outline-offset:2px}
    .bar{position:absolute;left:0;bottom:0;height:3px;width:100%;transform-origin:left;animation:bar var(--dur) linear both}
    .info .bar{background:#818cf8}.success .bar{background:#34d399}.warn .bar{background:#fbbf24}.error .bar{background:#f87171}
    @keyframes tin{from{opacity:0;transform:translateY(18px) scale(.95)}to{opacity:1;transform:none}}
    @keyframes tout{to{opacity:0;transform:translateY(10px) scale(.97)}}
    @keyframes bar{from{transform:scaleX(1)}to{transform:scaleX(0)}}
    @media (prefers-reduced-motion:reduce){.toast,.toast.out,.bar{animation-duration:.01ms!important}}`;
  let tHost = null, tRoot = null;
  function guessTone(text) {
    if (/blocked|first|finish|still need|save your details|failed|couldn't/i.test(text)) return "warn";
    if (/captured|saved|inserted|copied|approved|unlocked/i.test(text)) return "success";
    return "info";
  }
  function dismiss(t) {
    if (!t || t.classList.contains("out")) return;
    t.classList.add("out");
    setTimeout(() => t.remove(), 240);
  }
  // AP.toast(text, { tone: "info"|"success"|"warn"|"error", action: { label, onClick }, duration })
  AP.toast = (text, opts = {}) => {
    if (typeof document === "undefined" || !document.documentElement) return;
    if (!tHost || !tHost.isConnected) {
      tHost = document.createElement("div");
      tHost.id = "apply-pilot-toast";
      tRoot = tHost.attachShadow({ mode: "open" });
      tRoot.innerHTML = `<style>${TOAST_CSS}</style><div class="wrap"></div>`;
      document.documentElement.appendChild(tHost);
    }
    const wrap = tRoot.querySelector(".wrap");
    // Keep clear of the review panel: show on the other side of the screen.
    const root = document.getElementById("apply-pilot-root");
    const panel = root && root.shadowRoot && root.shadowRoot.querySelector(".panel:not(.min)");
    wrap.className = `wrap${panel ? (panel.classList.contains("left") ? " right" : " left") : ""}`;
    [...wrap.children].forEach(dismiss);
    const tone = opts.tone || guessTone(text);
    const t = document.createElement("div");
    t.className = `toast ${tone}`;
    t.setAttribute("role", tone === "warn" || tone === "error" ? "alert" : "status");
    t.innerHTML = `<span class="ic">${AP.icon(TONES[tone] || "info", 17)}</span><div class="tx"><small>ApplyPilot</small><span></span></div>${opts.action ? `<button class="act">${opts.action.icon ? AP.icon(opts.action.icon, 14) : ""}<span></span></button>` : ""}<span class="bar"></span>`;
    t.querySelector(".tx span").textContent = String(text).replace(/^ApplyPilot:\s*/, "");
    const ms = opts.duration || (opts.action ? 6500 : 3800);
    t.style.setProperty("--dur", `${ms}ms`);
    if (opts.action) {
      const b = t.querySelector(".act");
      b.querySelector("span").textContent = opts.action.label;
      b.addEventListener("click", () => { dismiss(t); opts.action.onClick && opts.action.onClick(); });
    }
    wrap.appendChild(t);
    setTimeout(() => dismiss(t), ms);
    return t;
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
