// ApplyPilot options page: profile, answer memory, applications and settings.
// The first-run setup and the person switcher are in setup.js, which also starts the page.
(function () {
  const AP = globalThis.AP;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const I = (name, size, cls) => AP.icon(name, size, cls);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
  const hid = (s) => { let h = 2166136261; for (const ch of String(s)) h = Math.imul(h ^ ch.codePointAt(0), 16777619) >>> 0; return h.toString(36); };

  // <span data-icon="name" data-size="18"> becomes the icon itself (or gets it inside, if it has an id or class).
  function hydrateIcons(root = document) {
    for (const el of root.querySelectorAll("[data-icon]")) {
      const svg = I(el.dataset.icon, +el.dataset.size || 16);
      if (el.id || el.className) { el.innerHTML = svg; el.removeAttribute("data-icon"); }
      else el.outerHTML = svg;
    }
  }
  hydrateIcons();

  // ---- Fields (shared with the setup in setup.js) ----------------------------------
  const LABEL = Object.fromEntries(AP.PROFILE_FIELDS.flatMap(([, f]) => f));
  const LONG = new Set(["summary", "resumeText", "workAuthorization", "skills"]);
  const CHOICES = { needsSponsorship: ["Yes", "No"], willingToRelocate: ["Yes", "No"] };
  const PH = {
    personName: "Your full name", email: "you@example.com", phone: "Without the country code", phoneCountryCode: "+91",
    pronouns: "e.g. she/her", linkedin: "linkedin.com/in/your-name", github: "github.com/your-name", portfolio: "your-site.com",
    yearsExperience: "e.g. 3", skills: "Comma separated, e.g. Python, SQL, React", graduationDate: "e.g. June 2027", gpa: "e.g. 8.6 / 10",
    workAuthorization: "e.g. Citizen of India, no visa needed to work there", noticePeriod: "e.g. 30 days", startDate: "e.g. Immediately",
    expectedSalary: "e.g. 12 LPA or $90,000", currentSalary: "Optional",
    summary: "Two or three lines about you and what you do best.", resumeText: "Paste the full text of your resume.",
  };
  const INPUTMODE = { email: "email", phone: "tel", phoneCountryCode: "tel", yearsExperience: "decimal", linkedin: "url", github: "url", portfolio: "url" };
  const url = (v) => (/^(https?:\/\/)?[\w-]+(\.[\w-]+)+(\/\S*)?$/i.test(v) ? "" : "That doesn't look like a web address.");
  const CHECK = {
    email: (v) => (/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v) ? "" : "That doesn't look like an email address."),
    phone: (v) => ((v.match(/\d/g) || []).length >= 6 && /^[\d\s()-]+$/.test(v) ? "" : "Use digits only, without the country code."),
    phoneCountryCode: (v) => (/^\+\d{1,4}$/.test(v) ? "" : "Write it like +91 or +1."),
    yearsExperience: (v) => (/^\d{1,2}(\.\d)?$/.test(v) ? "" : "Write a number, like 2 or 3.5."),
    linkedin: url, github: url, portfolio: url,
  };

  // "Phone (national number)" -> label "Phone"; long notes in brackets become a hint under the box.
  function meta(k) {
    let label = LABEL[k] || k, note = "";
    let m = label.match(/^(.*?)\s*\((.*)\)\s*$/);
    if (m) [, label, note] = m;
    m = label.match(/^(.*?),\s*e\.g\..*$/);
    if (m) label = m[1];
    const hint = note.length > 30 ? note[0].toUpperCase() + note.slice(1) + "." : "";
    return { label, ph: PH[k] || "", hint };
  }
  const picked = (c, v) => new RegExp(`^${c}\\b`, "i").test(String(v || "").trim());

  function fieldHtml(k, v, o = {}) {
    const m = meta(k);
    const label = o.label || m.label;
    const id = `${o.prefix || "f"}-${k}`;
    const req = o.req ? `<em aria-hidden="true">*</em>` : "";
    const cls = `field${o.wide ? " wide" : ""}${o.half ? " half" : ""}`;
    const tail = `<div class="f-err" aria-live="polite"><span></span></div>${m.hint ? `<p class="hint">${esc(m.hint)}</p>` : ""}`;
    const choices = o.choices || CHOICES[k];
    if (choices) {
      return `<div class="${cls}" data-k="${k}"><span class="lbl" id="${id}-l">${esc(label)}${req}</span>
        <div class="choice" role="radiogroup" aria-labelledby="${id}-l">${choices.map((c) => `<button type="button" role="radio" aria-checked="${picked(c, v)}" data-v="${esc(c)}">${I("check", 14)}${esc(c)}</button>`).join("")}</div>
        <input type="hidden" name="${k}" value="${esc(v)}">${tail}</div>`;
    }
    const ph = esc(o.ph || m.ph);
    const aria = o.req ? ' aria-required="true"' : "";
    const ctl = o.long || LONG.has(k)
      ? `<textarea id="${id}" name="${k}" placeholder="${ph}"${o.tall ? ' class="tall"' : ""}${aria}>${esc(v)}</textarea>`
      : `<input id="${id}" name="${k}" value="${esc(v)}" placeholder="${ph}" autocomplete="off"${INPUTMODE[k] ? ` inputmode="${INPUTMODE[k]}"` : ""}${aria}>`;
    return `<div class="${cls}" data-k="${k}"><label for="${id}">${esc(label)}${req}</label><div class="ctl">${ctl}${CHECK[k] ? `<span class="ok-ic">${I("check-circle", 16)}</span>` : ""}</div>${tail}</div>`;
  }

  function setFieldState(f, msg, good) {
    f.classList.toggle("bad", !!msg);
    f.classList.toggle("good", !msg && !!good);
    const s = f.querySelector(".f-err > span");
    if (s) s.innerHTML = msg ? `${I("alert-circle", 13)}<span>${esc(msg)}</span>` : "";
    const ctl = f.querySelector("input:not([type=hidden]), textarea, .choice");
    if (ctl) ctl.setAttribute("aria-invalid", msg ? "true" : "false");
  }
  // Check one field. soft: only show the green tick, never an error (used while typing).
  function checkField(f, { req = false, soft = false } = {}) {
    const k = f.dataset.k, el = f.querySelector("[name]");
    const v = el ? el.value.trim() : "";
    const msg = !v ? (req ? "Required." : "") : CHECK[k] ? CHECK[k](v) : "";
    setFieldState(f, soft ? "" : msg, !!(v && CHECK[k] && !msg));
    return msg;
  }

  // Yes / No buttons: they write into the hidden input next to them.
  document.addEventListener("click", (e) => {
    const b = e.target.closest(".choice [role=radio]");
    if (!b) return;
    for (const x of b.parentElement.children) x.setAttribute("aria-checked", x === b ? "true" : "false");
    const input = b.closest(".field").querySelector("input[type=hidden]");
    input.value = b.dataset.v;
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });

  // ---- Small UI pieces ----------------------------------------------------------------
  let pillT = 0;
  function savePill(state) {
    const pill = $("#savePill");
    clearTimeout(pillT);
    pill.className = `savepill show${state === "saving" ? " saving" : ""}`;
    pill.innerHTML = state === "saving" ? `<span class="spinner"></span>Saving…` : `${I("check", 14)}Saved`;
    if (state !== "saving") pillT = setTimeout(() => pill.classList.remove("show"), 1800);
  }
  const empty = (icon, title, text, tone = "") =>
    `<div class="card empty"><span class="ic ${tone}">${I(icon, 28)}</span><h3>${esc(title)}</h3><p>${esc(text)}</p></div>`;
  function flashField(k, scroll) {
    const f = $(`#profileForm .field[data-k="${k}"]`);
    if (!f) return;
    if (scroll) {
      f.scrollIntoView({ behavior: AP.reducedMotion() ? "auto" : "smooth", block: "center" });
      const el = f.querySelector("input:not([type=hidden]), textarea, .choice button");
      if (el) setTimeout(() => el.focus({ preventScroll: true }), scroll === true ? 350 : 0);
    }
    AP.play(f, "flash");
  }

  // A confirmation dialog. Resolves true when the red button is clicked.
  function confirmDialog({ title, body, ok = "Delete", icon = "trash" }) {
    return new Promise((resolve) => {
      const prev = document.activeElement;
      const back = document.createElement("div");
      back.className = "dlg-back";
      back.innerHTML = `<div class="dlg" role="alertdialog" aria-modal="true" aria-labelledby="dlgT" aria-describedby="dlgB">
        <span class="ic bad">${I(icon, 20)}</span><h3 id="dlgT"></h3><p id="dlgB"></p>
        <div class="actions"><button class="btn ghost" type="button" data-v="0">Cancel</button><button class="btn solid-bad" type="button" data-v="1"></button></div></div>`;
      $("#dlgT", back).textContent = title;
      $("#dlgB", back).textContent = body;
      $('[data-v="1"]', back).textContent = ok;
      const btns = $$("button", back);
      const done = (v) => {
        document.removeEventListener("keydown", onKey, true);
        back.classList.add("out");
        setTimeout(() => back.remove(), 180);
        if (prev && prev.focus) prev.focus({ preventScroll: true });
        resolve(v);
      };
      const onKey = (e) => {
        if (e.key === "Escape") { e.preventDefault(); done(false); }
        if (e.key === "Tab") { // keep focus inside the dialog
          e.preventDefault();
          const i = btns.indexOf(document.activeElement);
          btns[(i + (e.shiftKey ? btns.length - 1 : 1)) % btns.length].focus();
        }
      };
      back.addEventListener("click", (e) => {
        const b = e.target.closest("[data-v]");
        if (b) done(b.dataset.v === "1");
        else if (e.target === back) done(false);
      });
      document.addEventListener("keydown", onKey, true);
      document.body.appendChild(back);
      btns[0].focus(); // the safe choice
    });
  }

  // ---- Tabs ---------------------------------------------------------------------------
  const TABS = {
    profile: ["Your profile", "Filled into application forms. The AI helper only uses facts written here."],
    tailor: ["Tailor your resume", "Summarize the job, check its keywords against your resume, and approve edits one by one."],
    memory: ["Answer memory", "Answers you approved on earlier forms, reused when the same question comes up again."],
    ledger: ["Application history", "Every application you approved or added: its status, your notes, how your resume matched and the answers you sent."],
    settings: ["Settings", "The AI helper, backups and the people using ApplyPilot in this browser."],
  };
  let tab = "profile";
  function moveInk(instant) {
    const b = $(`#nav [data-tab="${tab}"]`), ink = $("#navInk");
    if (!b || !b.offsetWidth) return;
    if (instant) ink.style.transition = "none";
    ink.style.width = `${b.offsetWidth}px`;
    ink.style.height = `${b.offsetHeight}px`;
    ink.style.transform = `translate(${b.offsetLeft}px, ${b.offsetTop}px)`;
    if (instant) requestAnimationFrame(() => requestAnimationFrame(() => (ink.style.transition = "")));
  }
  function showTab(name, { focus } = {}) {
    if (!TABS[name]) name = "profile";
    const first = !$("#navInk").style.width;
    tab = name;
    for (const b of $$("#nav [role=tab]")) {
      const on = b.dataset.tab === name;
      b.setAttribute("aria-selected", on ? "true" : "false");
      b.tabIndex = on ? 0 : -1;
    }
    for (const s of $$(".sec")) s.classList.toggle("on", s.id === name);
    $("#title").textContent = TABS[name][0];
    $("#subtitle").textContent = TABS[name][1];
    moveInk(first);
    if (name === "memory") renderMemory();
    if (name === "ledger") renderLedger();
    if (name === "settings") moveSeg(true);
    if (name === "tailor" && window.APTailor) window.APTailor.show();
    if (history.replaceState) history.replaceState(null, "", `#${name}`);
    if (focus) $(`#nav [data-tab="${name}"]`).focus();
  }
  $("#nav").addEventListener("click", (e) => { const b = e.target.closest("[role=tab]"); if (b) showTab(b.dataset.tab); });
  $("#nav").addEventListener("keydown", (e) => {
    const order = Object.keys(TABS), i = order.indexOf(tab);
    const to = { ArrowDown: i + 1, ArrowRight: i + 1, ArrowUp: i - 1, ArrowLeft: i - 1, Home: 0, End: order.length - 1 }[e.key];
    if (to == null) return;
    e.preventDefault();
    showTab(order[(to + order.length) % order.length], { focus: true });
  });
  window.addEventListener("resize", () => { moveInk(true); moveSeg(true); });

  // ---- Profile ------------------------------------------------------------------------
  const GROUPS = {
    Identity: { icon: "user", title: "Identity", desc: "Your name and how employers reach you." },
    Location: { icon: "map-pin", title: "Location", desc: "Where you live now." },
    Links: { icon: "link", title: "Links", desc: "Profiles that show your work." },
    Work: { icon: "briefcase", title: "Work", desc: "Your current role and experience." },
    Education: { icon: "cap", title: "Education", desc: "Your highest or most recent degree." },
    Eligibility: { icon: "shield", title: "Eligibility", desc: "High stakes: ApplyPilot asks you to check these on every form.", tone: "warn" },
    Voluntary: { icon: "heart", title: "Voluntary self-identification", desc: "Optional. Leave a box blank and you answer it yourself on each form." },
    About: { icon: "sparkle", title: "About you", desc: "The AI helper only uses facts written here and above.", tone: "ai" },
  };
  const KEY_FIELDS = ["firstName", "lastName", "email", "phone", "phoneCountryCode", "city", "country", "linkedin", "currentTitle",
    "yearsExperience", "skills", "school", "degree", "workAuthorization", "needsSponsorship", "willingToRelocate", "summary", "resumeText"];
  const filledIn = (p, k) => !!String(p[k] || "").trim();
  function completeness(p) {
    const missing = [...(p.resumeFile ? [] : ["resumeFile"]), ...KEY_FIELDS.filter((k) => !filledIn(p, k))];
    const total = KEY_FIELDS.length + 1;
    return { pct: Math.round(((total - missing.length) / total) * 100), missing };
  }

  let profile = {};
  function readForm() {
    const out = {};
    new FormData($("#profileForm")).forEach((v, k) => (out[k] = String(v).trim()));
    return out;
  }

  function buildForm(p) {
    $("#profileForm").innerHTML = AP.PROFILE_FIELDS.map(([group, fields], gi) => {
      const g = GROUPS[group.split(/\s/)[0]] || { icon: "user", title: group, desc: "" };
      return `<div class="card" data-group="${gi}" style="--i:${gi + 2}">
        <div class="card-h"><span class="ic ${g.tone || ""}">${I(g.icon, 19)}</span><div class="grow"><h2>${esc(g.title)}</h2><p>${esc(g.desc)}</p></div>
          <span class="group-progress" aria-hidden="true"><span class="mini-bar"><i style="transform:scaleX(0)"></i></span><span class="pill"></span></span></div>
        <div class="grid">${fields.map(([k]) => fieldHtml(k, p[k] || "", { wide: LONG.has(k) })).join("")}</div></div>`;
    }).join("");
    for (const f of $$("#profileForm .field")) if (CHECK[f.dataset.k]) checkField(f, { soft: true });
  }

  function drawGroups() {
    AP.PROFILE_FIELDS.forEach(([, fields], gi) => {
      const card = $(`#profileForm [data-group="${gi}"]`);
      if (!card) return;
      const n = fields.filter(([k]) => filledIn(profile, k)).length;
      $(".mini-bar i", card).style.transform = `scaleX(${n / fields.length})`;
      const pill = $(".group-progress .pill", card);
      pill.textContent = `${n}/${fields.length}`;
      pill.classList.toggle("ok", n === fields.length);
    });
  }

  let lastMissing = null;
  function drawMeter() {
    const { pct, missing } = completeness(profile);
    const done = pct === 100;
    const box = $("#complete");
    if (!box.dataset.built) {
      box.innerHTML = `<span class="ic" id="cIc"></span><div class="grow"><h2 id="cT"></h2><div class="bigbar"><i id="cBar" style="transform:scaleX(0)"></i></div><div class="missing" id="cMiss"></div></div>`;
      box.dataset.built = "1";
    }
    $("#cIc").className = `ic${done ? " ok" : ""}`;
    $("#cIc").innerHTML = I(done ? "check-circle" : "target", 19);
    $("#cT").textContent = done ? "Your profile is complete" : `Your profile is ${pct}% complete`;
    $("#cBar").style.transform = `scaleX(${pct / 100})`;
    const sig = missing.join();
    if (sig !== lastMissing) {
      lastMissing = sig;
      $("#cMiss").innerHTML = done
        ? `<span class="hint">The AI helper has what it needs to write good answers.</span>`
        : missing.slice(0, 6).map((k) => `<button type="button" data-k="${k}">${I("plus", 12)}${esc(k === "resumeFile" ? "Resume PDF" : meta(k).label)}</button>`).join("")
          + (missing.length > 6 ? `<span class="hint" style="align-self:center">and ${missing.length - 6} more</span>` : "");
    }
    // The ring in the sidebar
    const C = 131.95;
    $("#ringVal").style.strokeDashoffset = String(C * (1 - pct / 100));
    $("#ringPct").textContent = `${pct}%`;
    $("#ringHint").textContent = done ? "Complete. Nice work." : `${plural(missing.length, "detail")} to add`;
  }
  $("#complete").addEventListener("click", (e) => {
    const b = e.target.closest("button[data-k]");
    if (!b) return;
    if (b.dataset.k === "resumeFile") { $("#drop").scrollIntoView({ behavior: "smooth", block: "center" }); AP.play($("#drop"), "over"); $("#drop").focus({ preventScroll: true }); return; }
    flashField(b.dataset.k, true);
  });
  $("#meter").addEventListener("click", () => { showTab("profile"); $("#complete").scrollIntoView({ behavior: "smooth", block: "start" }); });

  async function loadProfile() {
    ({ profile = {} } = await AP.get("profile"));
    buildForm(profile);
    renderResume();
    $("#resumeStatus").textContent = "";
    requestAnimationFrame(() => requestAnimationFrame(() => { drawMeter(); drawGroups(); }));
  }

  // Autosave: a moment after you stop typing.
  let pending = false, saveT = 0;
  function queueSave() {
    pending = true;
    clearTimeout(saveT);
    savePill("saving");
    saveT = setTimeout(flush, 600);
  }
  async function flush() {
    clearTimeout(saveT);
    if (!pending) return;
    pending = false;
    const { profile: stored = {} } = await AP.get("profile");
    profile = { ...stored, ...readForm() };
    await AP.set({ profile });
    savePill("saved");
  }
  const form = $("#profileForm");
  form.addEventListener("submit", (e) => e.preventDefault());
  form.addEventListener("input", (e) => {
    const f = e.target.closest(".field");
    if (f && CHECK[f.dataset.k]) checkField(f, { soft: !f.classList.contains("bad") });
    profile = { ...profile, ...readForm() };
    drawMeter();
    drawGroups();
    queueSave();
  });
  form.addEventListener("focusout", (e) => {
    const f = e.target.closest(".field");
    if (f && e.target.matches("input, textarea") && e.target.value.trim()) checkField(f);
  });
  document.addEventListener("visibilitychange", () => { if (document.hidden) flush(); });
  window.addEventListener("pagehide", () => { flush(); });

  // ---- Resume -------------------------------------------------------------------------
  const isPdf = (f) => f && (f.type === "application/pdf" || /\.pdf$/i.test(f.name));
  const fmtSize = (b64) => { const b = Math.round((String(b64 || "").length * 3) / 4); return b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`; };
  function fileToB64(file) {
    return new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(String(r.result).split(",")[1]);
      r.onerror = rej;
      r.readAsDataURL(file);
    });
  }
  // A drop zone that also opens the file picker on click, Enter or Space.
  function makeDrop(drop, input, onFile) {
    drop.addEventListener("click", (e) => { if (e.target !== input) input.click(); });
    drop.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); input.click(); } });
    input.addEventListener("change", () => { if (input.files[0]) onFile(input.files[0]); });
    let depth = 0;
    drop.addEventListener("dragenter", (e) => { e.preventDefault(); depth++; drop.classList.add("over"); });
    drop.addEventListener("dragover", (e) => { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; });
    drop.addEventListener("dragleave", () => { if (--depth <= 0) { depth = 0; drop.classList.remove("over"); } });
    drop.addEventListener("drop", (e) => {
      e.preventDefault();
      depth = 0;
      drop.classList.remove("over");
      const f = e.dataTransfer.files[0];
      if (f) onFile(f);
    });
  }
  // A file dropped next to the zone shouldn't open in the tab instead.
  window.addEventListener("dragover", (e) => e.preventDefault());
  window.addEventListener("drop", (e) => e.preventDefault());

  function renderResume() {
    const f = profile.resumeFile;
    $("#drop").classList.toggle("has", !!f);
    $("#dropIc").innerHTML = I(f ? "file-text" : "upload", 22);
    $("#dropTitle").textContent = f ? f.name : "Drop your resume PDF here";
    $("#dropSub").textContent = f ? `${fmtSize(f.dataBase64)} · Click or drop a new PDF to replace it` : "or click to choose a file";
    $("#extract").disabled = !f;
    $("#removeResume").hidden = !f;
  }
  makeDrop($("#drop"), $("#resume"), async (file) => {
    if (!isPdf(file)) { AP.toast("Please choose a PDF file.", { tone: "warn" }); return; }
    await flush();
    const dataBase64 = await fileToB64(file);
    const { profile: stored = {} } = await AP.get("profile");
    profile = { ...stored, ...readForm(), resumeFile: { name: file.name, type: file.type || "application/pdf", dataBase64 } };
    await AP.set({ profile });
    renderResume();
    drawMeter();
    AP.play($("#dropIc"), "pop");
    $("#resumeStatus").textContent = "";
    AP.toast(`Resume saved: ${file.name}`, { tone: "success" });
  });
  $("#removeResume").addEventListener("click", async () => {
    await flush();
    const { profile: stored = {} } = await AP.get("profile");
    const old = stored.resumeFile;
    delete stored.resumeFile;
    profile = { ...stored, ...readForm() };
    delete profile.resumeFile;
    await AP.set({ profile });
    renderResume();
    drawMeter();
    AP.toast("Resume removed.", { tone: "info", action: { label: "Undo", icon: "undo", onClick: async () => {
      const { profile: now = {} } = await AP.get("profile");
      profile = { ...now, resumeFile: old };
      await AP.set({ profile });
      renderResume();
      drawMeter();
    } } });
  });

  $("#extract").addEventListener("click", async () => {
    const btn = $("#extract"), status = $("#resumeStatus");
    if (!profile.resumeFile) { status.textContent = "Add your resume first."; return; }
    await flush();
    const label = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = `<span class="spinner"></span>${esc(aiNow.name)} is reading your resume…`;
    status.textContent = "";
    try {
      // Only Claude reads the PDF itself; other services read the resume text in the profile.
      const text = readForm().resumeText || profile.resumeText || "";
      const res = await chrome.runtime.sendMessage({ type: "AP_AI_PARSE_RESUME", dataBase64: profile.resumeFile.dataBase64, text }).catch((e) => ({ ok: false, error: String(e) }));
      if (!res || !res.ok) {
        status.textContent = `${aiNow.name} couldn't read it: ${res ? res.error : "no reply"}`;
        AP.toast(`${aiNow.name} couldn't read your resume.`, { tone: "error" });
        return;
      }
      // Only fill blanks: never overwrite what you typed yourself.
      const { profile: stored = {} } = await AP.get("profile");
      const merged = { ...stored, ...readForm() };
      const filled = [];
      for (const [k, v] of Object.entries(res)) {
        if (k === "ok" || !v) continue;
        if (!merged[k]) { merged[k] = v; filled.push(k); }
      }
      await AP.set({ profile: merged });
      profile = merged;
      buildForm(profile);
      drawMeter();
      drawGroups();
      filled.forEach((k, i) => setTimeout(() => flashField(k), 80 + i * 70));
      status.textContent = filled.length ? `Filled ${filled.length} empty ${filled.length === 1 ? "box" : "boxes"} from your resume. Check them below.` : `Every box ${aiNow.name} found was already filled. Nothing changed.`;
      AP.toast(filled.length ? `${aiNow.name} filled ${filled.length} empty boxes. Check them.` : "Nothing new to fill.", { tone: filled.length ? "success" : "info" });
    } finally {
      btn.innerHTML = label;
      btn.disabled = !profile.resumeFile;
    }
  });

  // ---- Answer memory ------------------------------------------------------------------
  let memCache = [];
  const srcPill = (from) => from === "you"
    ? `<span class="pill brand src">${I("user", 12)}Typed by you</span>`
    : `<span class="pill ai src">${I("sparkle", 12)}AI answer you approved</span>`;
  function autosize(ta) {
    if (!ta.offsetParent) return;
    ta.style.height = "auto";
    ta.style.height = `${ta.scrollHeight + 3}px`;
  }
  async function renderMemory({ quiet = false, flip = false } = {}) {
    const { memory = [] } = await AP.get("memory");
    memCache = memory;
    $("#memNav").textContent = memory.length;
    const list = $("#memList");
    const draw = () => {
      list.classList.toggle("quiet", quiet);
      if (!memory.length) {
        list.innerHTML = empty("book", "No saved answers yet", "When you approve a form, ApplyPilot remembers your answers here and reuses them the next time the same question comes up.");
        return;
      }
      const rows = memory.map((m, i) => ({ m, i })).sort((a, b) => (b.m.updatedAt || 0) - (a.m.updatedAt || 0));
      list.innerHTML = rows.map(({ m, i }, n) => `
        <div class="card mem" data-i="${i}" data-id="${hid(m.q)}" style="--i:${Math.min(n, 8)}">
          <div class="mem-q"><span class="qi">Q</span><span>${esc(m.q)}</span></div>
          <textarea class="ans" rows="1" aria-label="Answer to: ${esc(m.q)}">${esc(m.a)}</textarea>
          <div class="mem-f">${srcPill(m.from)}<span>${m.updatedAt ? new Date(m.updatedAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : ""}</span>
            <span class="grow"></span><span class="saved">${I("check", 13)}Saved</span>
            <button class="icon-btn del" type="button" aria-label="Delete this answer" title="Delete">${I("trash", 16)}</button></div>
        </div>`).join("") + `<div class="empty" id="memNone" hidden><h3>No answers match</h3><p>Try another word.</p></div>`;
      $$(".ans", list).forEach(autosize);
    };
    if (flip) AP.flip(list, draw); else draw();
    filterMemory();
  }
  function filterMemory() {
    const q = $("#memSearch").value.trim().toLowerCase();
    let shown = 0;
    for (const c of $$("#memList .mem")) {
      const m = memCache[+c.dataset.i];
      const hit = !q || `${m.q} ${m.a}`.toLowerCase().includes(q);
      c.hidden = !hit;
      if (hit) shown++;
    }
    const n = memCache.length;
    $("#memCount").textContent = !n ? "" : q ? `${shown} of ${n}` : plural(n, "saved answer");
    const none = $("#memNone");
    if (none) none.hidden = shown > 0;
  }
  $("#memSearch").addEventListener("input", filterMemory);

  async function saveAnswer(card) {
    card._t = 0;
    const item = memCache[+card.dataset.i];
    const a = $(".ans", card).value;
    if (!item || a === item.a) return;
    const { memory = [] } = await AP.get("memory");
    const at = memory.findIndex((m) => m.q === item.q);
    if (at < 0) return;
    Object.assign(memory[at], { a, updatedAt: Date.now(), from: "you" });
    Object.assign(item, { a, updatedAt: memory[at].updatedAt, from: "you" });
    await AP.set({ memory });
    $(".src", card).outerHTML = srcPill("you");
    const s = $(".saved", card);
    s.classList.add("show");
    clearTimeout(s._t);
    s._t = setTimeout(() => s.classList.remove("show"), 1600);
  }
  $("#memList").addEventListener("input", (e) => {
    const ta = e.target.closest(".ans");
    if (!ta) return;
    autosize(ta);
    const card = ta.closest(".mem");
    clearTimeout(card._t);
    card._t = setTimeout(() => saveAnswer(card), 700);
  });
  $("#memList").addEventListener("focusout", (e) => {
    const ta = e.target.closest(".ans");
    if (!ta) return;
    const card = ta.closest(".mem");
    if (card._t) { clearTimeout(card._t); saveAnswer(card); }
  });
  $("#memList").addEventListener("click", async (e) => {
    const del = e.target.closest(".del");
    if (!del) return;
    const card = del.closest(".mem");
    const item = memCache[+card.dataset.i];
    clearTimeout(card._t);
    card.classList.add("leaving");
    await wait(280);
    const { memory = [] } = await AP.get("memory");
    const at = memory.findIndex((m) => m.q === item.q);
    if (at >= 0) memory.splice(at, 1);
    await AP.set({ memory });
    await renderMemory({ quiet: true, flip: true });
    AP.toast("Answer deleted.", { tone: "info", action: { label: "Undo", icon: "undo", onClick: async () => {
      const { memory: now = [] } = await AP.get("memory");
      if (!now.some((m) => m.q === item.q)) now.splice(Math.min(Math.max(at, 0), now.length), 0, item);
      await AP.set({ memory: now });
      renderMemory({ quiet: true, flip: true });
    } } });
  });

  // ---- Application history ------------------------------------------------------------
  // Every form you approved (and any you add by hand), with its status, notes, match and answers.
  let appCache = [];
  const openApps = new Set();
  let appFilter = "all";
  const SRC = { profile: "from your profile", memory: "from answer memory", ai: "written by the AI helper", you: "typed by you", site: "pre-filled by the site" };
  const STATUS = {
    applied: { label: "Applied", icon: "send" },
    interview: { label: "Interviewing", icon: "message" },
    offer: { label: "Offer", icon: "award" },
    rejected: { label: "Rejected", icon: "x-circle" },
    noreply: { label: "No reply", icon: "clock" },
  };
  const STATUS_KEYS = Object.keys(STATUS);
  const DAY = 86400000;
  const idOf = (a) => String(a.id || a.at);
  const statusOf = (a) => (STATUS[a.status] ? a.status : "applied");
  const matchTone = (s) => (s >= 70 ? "ok" : s >= 45 ? "warn" : "bad");
  const pad2 = (n) => String(n).padStart(2, "0");
  const isoDay = (t) => { const d = new Date(t); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
  const shortDate = (t) => new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short", year: new Date(t).getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
  function ago(t) {
    const s = (Date.now() - t) / 1000;
    if (s < 60) return "just now";
    if (s < 3600) return `${Math.round(s / 60)} min ago`;
    if (s < 86400) return `${Math.round(s / 3600)} h ago`;
    const d = Math.round(s / 86400);
    if (d < 7) return d === 1 ? "yesterday" : `${d} days ago`;
    return new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  }
  // Date headings for the list: Today, Yesterday, This week, Earlier this month, then month by month.
  function dateGroup(t, now = Date.now()) {
    const today = new Date(now);
    today.setHours(0, 0, 0, 0);
    const t0 = today.getTime();
    if (t >= t0) return "Today";
    if (t >= t0 - DAY) return "Yesterday";
    if (t >= t0 - 6 * DAY) return "This week";
    const d = new Date(t);
    if (d.getFullYear() === today.getFullYear() && d.getMonth() === today.getMonth()) return "Earlier this month";
    return d.toLocaleDateString(undefined, { month: "long", year: "numeric" });
  }

  function appHtml(a, n) {
    const job = a.job || {}, company = job.company || "Unknown company", id = idOf(a), open = openApps.has(id);
    const st = statusOf(a), S = STATUS[st];
    const gaps = (a.fit && a.fit.gaps) || [];
    const answers = a.answers || [];
    const ai = answers.filter((x) => x.source === "ai").length;
    const m = a.match && typeof a.match.score === "number" ? a.match : null;
    const events = a.events && a.events.length ? a.events : [{ status: "applied", at: a.at }];
    const where = [company, !a.manual && a.site && !AP.norm(company).includes(AP.norm(a.site).split(".")[0]) ? a.site : ""].filter(Boolean).join(" · ");
    const chips = (list, cls) => (list && list.length ? `<div class="chips">${list.map((t) => `<span class="chip ${cls}">${esc(t)}</span>`).join("")}</div>` : "");
    return `<div class="card appc st-${st}${open ? " open" : ""}" data-id="${esc(id)}" style="--i:${Math.min(n, 8)}">
      <button class="app-head" type="button" aria-expanded="${open}">
        <span class="co" style="--h:${AP.hue(company)}">${esc(AP.initials(company).slice(0, 1))}</span>
        <span class="app-t"><b>${esc(job.title || "Untitled job")}</b><span>${esc(where)} · ${esc(ago(a.at))}</span></span>
        <span class="app-m">
          ${m ? `<span class="pill mt ${matchTone(m.score)}" title="Keyword match when you applied">${I("target", 11)}${m.score}%</span>` : ""}
          ${a.resume && a.resume.tailored ? `<span class="pill ok tl" title="Sent with a resume tailored for this job">${I("wand", 11)}Tailored</span>` : ""}
          <span class="spill">${I(S.icon, 12)}${S.label}</span>
        </span>${I("chevron-right", 18, "chev")}
      </button>
      <div class="app-body"${open ? "" : " inert"}><div class="app-inner"><div class="app-pad">
        <div class="st-row" role="radiogroup" aria-label="Status of this application">${STATUS_KEYS.map((k) => `<button type="button" role="radio" class="stb st-${k}" data-st="${k}" aria-checked="${k === st}">${I(STATUS[k].icon, 14)}${STATUS[k].label}</button>`).join("")}</div>
        <ol class="tline" aria-label="Status changes">${events.map((e) => `<li class="st-${STATUS[e.status] ? e.status : "applied"}"><span class="dot"></span><b>${esc((STATUS[e.status] || STATUS.applied).label)}</b><span>${esc(shortDate(e.at))}</span></li>`).join("")}</ol>
        <div class="field notes"><label for="note-${esc(id)}">Notes</label><textarea id="note-${esc(id)}" data-note placeholder="Interview dates, who you spoke to, what to follow up on…">${esc(a.notes || "")}</textarea></div>
        ${a.summary ? `<p class="app-sum">${I("briefcase", 14)}<span>${esc(a.summary)}</span></p>` : ""}
        ${m ? `<div class="app-match"><div class="am-h"><span class="pill mt ${matchTone(m.score)}">${I("target", 11)}${m.score}% keyword match</span><span class="hint">when you applied${m.ai ? ", keywords read by the AI helper" : ""}</span></div>
          ${chips(m.found, "resume")}${chips(m.missing, "missing")}</div>` : ""}
        ${a.resume ? `<div class="app-res${a.resume.tailored ? " tl" : ""}">${I(a.resume.tailored ? "file-check" : "file-text", 15)}<span>${a.resume.tailored ? `Sent with your tailored resume${a.resume.name ? ` <b>${esc(a.resume.name)}</b>` : ""}` : "Sent with your main resume"}</span></div>` : ""}
        <div class="links">${job.url ? `<a href="${esc(job.url)}" target="_blank" rel="noreferrer">${I("external", 13)}Job post</a>` : ""}${a.pageUrl ? `<a href="${esc(a.pageUrl)}" target="_blank" rel="noreferrer">${I("external", 13)}Application page</a>` : ""}<span class="hint">${a.manual ? "Added by hand · " : ""}${esc(new Date(a.at).toLocaleString())}</span></div>
        ${gaps.length ? `<div class="callout">${I("alert", 16)}<span><b>Prepare for:</b> ${gaps.map(esc).join("; ")}</span></div>` : ""}
        ${answers.length ? `<details class="jd"><summary>${plural(answers.length, "answer")} you sent${ai ? `, ${ai} written by the AI helper` : ""}</summary><div class="qa">${answers.map((x) => `<div><b>${esc(x.q)}</b><span>${esc(x.a)}</span> <small>(${esc(SRC[x.source] || x.source || "")})</small></div>`).join("")}</div></details>` : ""}
        ${job.description ? `<details class="jd"><summary>Job description</summary><pre>${esc(job.description)}</pre></details>` : ""}
        <div class="app-actions"><button class="btn danger" type="button" data-del>${I("trash", 15)}Delete record</button></div>
      </div></div></div></div>`;
  }

  async function renderLedger({ quiet = false, flip = false, focus = null } = {}) {
    await flushNotes();
    const { ledger = [] } = await AP.get("ledger");
    appCache = ledger;
    $("#appNav").textContent = ledger.length;
    const now = Date.now();
    const count = (s) => ledger.filter((a) => statusOf(a) === s).length;
    const stats = $("#stats");
    stats.hidden = !ledger.length;
    stats.classList.toggle("quiet", quiet);
    stats.innerHTML = [["clipboard", "", ledger.length, "Applications"], ["clock", "ai", ledger.filter((a) => now - a.at < 7 * DAY).length, "In the last 7 days"],
      ["message", "warn", count("interview"), "Interviewing"], ["award", "ok", count("offer"), count("offer") === 1 ? "Offer" : "Offers"]]
      .map(([icon, tone, n, label], i) => `<div class="card stat" style="--i:${i}"><span class="ic ${tone}">${I(icon, 19)}</span><div><b data-n="${n}">0</b><span>${label}</span></div></div>`).join("");
    for (const b of $$("b[data-n]", stats)) quiet ? (b.textContent = b.dataset.n) : AP.countUp(b, +b.dataset.n);

    // Status filters, with how many applications each has.
    const n = { all: ledger.length };
    for (const a of ledger) n[statusOf(a)] = (n[statusOf(a)] || 0) + 1;
    if (appFilter !== "all" && !n[appFilter]) appFilter = "all";
    $("#appFilters").innerHTML = ledger.length
      ? [["all", "All"], ...STATUS_KEYS.map((k) => [k, STATUS[k].label])].filter(([k]) => k === "all" || n[k])
        .map(([k, l]) => `<button type="button" class="fchip${k === "all" ? "" : ` st-${k}`}" data-f="${k}" aria-pressed="${appFilter === k}">${k === "all" ? "" : `<span class="dot"></span>`}${l}<b>${n[k]}</b></button>`).join("")
      : "";

    const list = $("#appList");
    const draw = () => {
      list.classList.toggle("quiet", quiet);
      if (!ledger.length) {
        list.innerHTML = empty("inbox", "No applications yet", "When you approve a form, it's saved here with its status, the answers you sent and how your resume matched the job. You can also add applications by hand.");
        return;
      }
      const sorted = ledger.slice().sort((x, y) => y.at - x.at);
      let html = "", group = null, i = 0;
      for (const a of sorted) {
        const g = dateGroup(a.at, now);
        if (g !== group) {
          if (group !== null) html += "</div>";
          html += `<div class="dgrp" data-g="${esc(g)}"><h3 class="dgroup">${I("calendar", 14)}<span>${esc(g)}</span><span class="n"></span></h3>`;
          group = g;
        }
        html += appHtml(a, i++);
      }
      list.innerHTML = `${html}</div><div class="empty" id="appNone" hidden><h3>No applications match</h3><p>Try another word, or show all statuses.</p></div>`;
    };
    if (flip) AP.flip(list, draw); else draw();
    filterApps();
    if (focus) { const el = $(focus); if (el) el.focus({ preventScroll: true }); }
  }
  function filterApps() {
    const q = $("#appSearch").value.trim().toLowerCase();
    let shown = 0;
    for (const c of $$("#appList .appc")) {
      const a = appCache.find((x) => idOf(x) === c.dataset.id);
      if (!a) continue;
      const job = a.job || {};
      const text = `${job.title || ""} ${job.company || ""} ${job.location || ""} ${a.site || ""} ${a.notes || ""} ${STATUS[statusOf(a)].label}`.toLowerCase();
      const hit = (!q || text.includes(q)) && (appFilter === "all" || statusOf(a) === appFilter);
      c.hidden = !hit;
      if (hit) shown++;
    }
    // A date heading shows how many of its applications are listed, and hides when none are.
    for (const g of $$("#appList .dgrp")) {
      const k = $$(".appc:not([hidden])", g).length;
      g.hidden = !k;
      $(".dgroup .n", g).textContent = k;
    }
    const none = $("#appNone");
    if (none) none.hidden = shown > 0;
    for (const b of $$("#appFilters .fchip")) b.setAttribute("aria-pressed", String(b.dataset.f === appFilter));
  }

  // Change one application in storage, by its id.
  async function updateApp(id, mutate) {
    const { ledger = [] } = await AP.get("ledger");
    const a = ledger.find((x) => idOf(x) === id);
    if (!a) return null;
    mutate(a);
    await AP.set({ ledger });
    appCache = ledger;
    return a;
  }
  async function setStatus(id, st) {
    let changed = false;
    await updateApp(id, (a) => {
      if (statusOf(a) === st) return;
      changed = true;
      a.events = a.events && a.events.length ? a.events : [{ status: "applied", at: a.at }];
      const ev = a.events, prev = ev[ev.length - 2];
      // Clicking straight back to the status you just left undoes the change instead of logging it.
      if (ev.length > 1 && Date.now() - ev[ev.length - 1].at < 120000 && prev.status === st) ev.pop();
      else ev.push({ status: st, at: Date.now() });
      a.events = ev.slice(-20);
      a.status = st;
    });
    if (!changed) return;
    const sel = `#appList .appc[data-id="${CSS.escape(id)}"] [data-st="${st}"]`;
    await renderLedger({ quiet: true, flip: true, focus: sel });
    const b = $(sel);
    if (st === "offer") {
      if (b) { const r = b.getBoundingClientRect(); AP.confetti(null, { x: r.left + r.width / 2, y: r.top }); }
      AP.toast("An offer! Congratulations. It's marked in your history.", { tone: "success" });
    } else {
      if (b) AP.play(b, "pop");
      AP.toast(`Marked as ${STATUS[st].label.toLowerCase()}.`, { tone: "info" });
    }
  }

  // Notes save themselves while you type.
  const noteTimers = new Map();
  async function saveNote(id, text) {
    noteTimers.delete(id);
    savePill("saving");
    await updateApp(id, (a) => { a.notes = text.slice(0, 4000); });
    savePill();
  }
  async function flushNotes() {
    const waiting = [...noteTimers.entries()];
    noteTimers.clear();
    for (const [id, { t, text }] of waiting) { clearTimeout(t); await saveNote(id, text); }
  }
  $("#appList").addEventListener("input", (e) => {
    const ta = e.target.closest("textarea[data-note]");
    if (!ta) return;
    const id = ta.closest(".appc").dataset.id;
    const old = noteTimers.get(id);
    if (old) clearTimeout(old.t);
    noteTimers.set(id, { text: ta.value, t: setTimeout(() => saveNote(id, ta.value), 700) });
  });

  $("#appSearch").addEventListener("input", filterApps);
  $("#appFilters").addEventListener("click", (e) => {
    const b = e.target.closest(".fchip");
    if (!b) return;
    appFilter = b.dataset.f;
    AP.flip($("#appList"), filterApps);
  });
  $("#appList").addEventListener("click", async (e) => {
    const head = e.target.closest(".app-head");
    if (head) {
      const c = head.closest(".appc"), id = c.dataset.id;
      const open = !c.classList.contains("open");
      c.classList.toggle("open", open);
      head.setAttribute("aria-expanded", String(open));
      $(".app-body", c).inert = !open;
      open ? openApps.add(id) : openApps.delete(id);
      return;
    }
    const sb = e.target.closest("[data-st]");
    if (sb) { setStatus(sb.closest(".appc").dataset.id, sb.dataset.st); return; }
    const del = e.target.closest("[data-del]");
    if (!del) return;
    const card = del.closest(".appc"), id = card.dataset.id;
    await flushNotes();
    card.classList.add("leaving");
    await wait(280);
    const { ledger = [] } = await AP.get("ledger");
    const at = ledger.findIndex((a) => idOf(a) === id);
    if (at < 0) return;
    const [item] = ledger.splice(at, 1);
    await AP.set({ ledger });
    await renderLedger({ quiet: true, flip: true });
    AP.toast("Application record deleted.", { tone: "info", action: { label: "Undo", icon: "undo", onClick: async () => {
      const { ledger: now = [] } = await AP.get("ledger");
      if (!now.some((a) => idOf(a) === id)) now.splice(Math.min(at, now.length), 0, item);
      await AP.set({ ledger: now });
      renderLedger({ quiet: true, flip: true });
    } } });
  });

  // ---- Adding an application by hand --------------------------------------------------
  function addFormHtml() {
    const today = isoDay(Date.now());
    return `<div class="card addapp" role="region" aria-labelledby="addAppH">
      <div class="card-h"><span class="ic">${I("plus", 19)}</span><div class="grow"><h2 id="addAppH">Add an application</h2><p>For jobs you applied to without ApplyPilot, so your history is complete.</p></div></div>
      <form id="addForm" novalidate><div class="grid">
        ${fieldHtml("title", "", { prefix: "aa", label: "Job title", req: true, ph: "Data Scientist" })}
        ${fieldHtml("company", "", { prefix: "aa", label: "Company", req: true, ph: "Northwind Analytics" })}
        ${fieldHtml("url", "", { prefix: "aa", label: "Link to the job", ph: "https://…" })}
        <div class="field" data-k="date"><label for="aa-date">Date applied</label><div class="ctl"><input id="aa-date" name="date" type="date" value="${today}" max="${today}"></div><div class="f-err" aria-live="polite"><span></span></div></div>
        <div class="field" data-k="status"><label for="aa-status">Status</label><div class="ctl"><select id="aa-status" name="status">${STATUS_KEYS.map((k) => `<option value="${k}">${STATUS[k].label}</option>`).join("")}</select></div></div>
        ${fieldHtml("notes", "", { prefix: "aa", label: "Notes", long: true, wide: true, ph: "Who you spoke to, next steps…" })}
      </div>
      <div class="actions"><button class="btn primary" type="submit">${I("plus", 16)}Add application</button><button class="btn ghost" type="button" data-cancel>Cancel</button></div></form></div>`;
  }
  function openAddForm() {
    const box = $("#addApp");
    if (!box.firstElementChild) box.innerHTML = addFormHtml();
    box.firstElementChild.scrollIntoView({ behavior: AP.reducedMotion() ? "auto" : "smooth", block: "nearest" });
    $("#aa-title").focus({ preventScroll: true });
    $("#addAppBtn").setAttribute("aria-expanded", "true");
  }
  async function closeAddForm() {
    const box = $("#addApp"), card = box.firstElementChild;
    $("#addAppBtn").setAttribute("aria-expanded", "false");
    if (!card) return;
    card.classList.add("leaving");
    await wait(260);
    box.innerHTML = "";
  }
  $("#addAppBtn").addEventListener("click", () => ($("#addApp").firstElementChild ? closeAddForm() : openAddForm()));
  $("#addApp").addEventListener("click", (e) => { if (e.target.closest("[data-cancel]")) { closeAddForm(); $("#addAppBtn").focus(); } });
  $("#addApp").addEventListener("keydown", (e) => { if (e.key === "Escape") { closeAddForm(); $("#addAppBtn").focus(); } });
  $("#addApp").addEventListener("input", (e) => {
    const f = e.target.closest(".field");
    if (f && f.classList.contains("bad")) setFieldState(f, "", false);
  });
  $("#addApp").addEventListener("submit", async (e) => {
    e.preventDefault();
    const form = e.target;
    if (form.dataset.busy) return; // already saving: a second click must not add it twice
    const val = (k) => (form.elements[k] ? form.elements[k].value.trim() : "");
    const bad = [];
    for (const k of ["title", "company"]) {
      const f = $(`.field[data-k="${k}"]`, form);
      const msg = val(k) ? "" : "Required.";
      setFieldState(f, msg, false);
      if (msg) bad.push(f);
    }
    let url = val("url");
    if (url) {
      try {
        if (/\s/.test(url)) throw new Error("space");
        const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(url) ? url : `https://${url}`);
        if (!/^https?:$/.test(u.protocol) || !/^[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i.test(u.hostname)) throw new Error("not a web link");
        url = u.href;
      } catch { const f = $('.field[data-k="url"]', form); setFieldState(f, "That doesn't look like a web link.", false); bad.push(f); }
    }
    const d = val("date");
    const [y, mo, da] = d ? d.split("-").map(Number) : [];
    let at = y ? new Date(y, mo - 1, da, 12).getTime() : Date.now();
    if (!y || isoDay(at) === isoDay(Date.now())) at = Date.now();
    if (at > Date.now()) { const f = $('.field[data-k="date"]', form); setFieldState(f, "That date is in the future.", false); bad.push(f); }
    if (bad.length) {
      AP.play(form.closest(".card"), "shake");
      const first = bad[0].querySelector("input, textarea");
      if (first) first.focus();
      return;
    }
    const status = STATUS[val("status")] ? val("status") : "applied";
    form.dataset.busy = "1";
    $("[type=submit]", form).disabled = true;
    const now = Date.now();
    let site = "";
    try { site = url ? new URL(url).hostname.replace(/^www\./, "") : ""; } catch { /* no link */ }
    const item = {
      id: `m${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      at, manual: true, site, status,
      events: [{ status: "applied", at }, ...(status === "applied" ? [] : [{ status, at: Math.max(now, at) }])],
      job: { title: val("title"), company: val("company"), url }, answers: [], notes: val("notes").slice(0, 4000),
    };
    const { ledger = [] } = await AP.get("ledger");
    ledger.push(item);
    await AP.set({ ledger: ledger.slice(-500) });
    await closeAddForm();
    if (appFilter !== "all" && appFilter !== status) appFilter = "all";
    $("#appSearch").value = "";
    await renderLedger({ quiet: true, flip: true });
    const card = $(`#appList .appc[data-id="${CSS.escape(item.id)}"]`);
    if (card) { card.scrollIntoView({ behavior: AP.reducedMotion() ? "auto" : "smooth", block: "center" }); AP.play(card, "fresh"); }
    AP.toast(`Added ${item.job.title} at ${item.job.company} to your history.`, { tone: "success" });
  });

  // ---- Exports ------------------------------------------------------------------------
  // Spreadsheet-safe: a cell that starts like a formula gets a leading apostrophe.
  function csvCell(v) {
    let s = v == null ? "" : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }
  function historyCsv(list) {
    const head = ["Date applied", "Job title", "Company", "Location", "Status", "Status changed", "Keyword match %", "Keywords found", "Keywords missing", "Resume sent", "Site", "Job link", "Application page", "Notes", "Answers sent", "Added by hand"];
    const rows = list.slice().sort((x, y) => y.at - x.at).map((a) => {
      const j = a.job || {}, ev = a.events || [], m = a.match;
      return [isoDay(a.at), j.title, j.company, j.location, STATUS[statusOf(a)].label, ev.length > 1 ? isoDay(ev[ev.length - 1].at) : "",
        m ? m.score : "", m ? (m.found || []).join("; ") : "", m ? (m.missing || []).join("; ") : "",
        a.resume ? (a.resume.tailored ? `Tailored: ${a.resume.name || "PDF"}` : "Main resume") : "",
        a.site || "", j.url || "", a.pageUrl || "", a.notes || "", (a.answers || []).length, a.manual ? "Yes" : ""];
    });
    return `\ufeff${[head, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n")}\r\n`;
  }

  // ---- Backup -------------------------------------------------------------------------
  function download(name, obj) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  async function slug() {
    const { active } = await AP.people();
    return ((active && active.name) || "me").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "me";
  }
  function downloadText(name, text, type) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  $("#exportLedger").addEventListener("click", async () => {
    await flushNotes();
    download(`applypilot-applications-${await slug()}.json`, (await AP.get("ledger")).ledger || []);
    AP.toast("Application history exported as JSON.", { tone: "success" });
  });
  $("#exportCsv").addEventListener("click", async () => {
    await flushNotes();
    const { ledger = [] } = await AP.get("ledger");
    if (!ledger.length) { AP.toast("There are no applications to export yet.", { tone: "info" }); return; }
    downloadText(`applypilot-applications-${await slug()}-${isoDay(Date.now())}.csv`, historyCsv(ledger), "text/csv;charset=utf-8");
    AP.toast(`Exported ${plural(ledger.length, "application")} as a spreadsheet (CSV).`, { tone: "success" });
  });
  $("#exportAll").addEventListener("click", async () => {
    await flush();
    download(`applypilot-backup-${await slug()}.json`, await AP.get(["profile", "memory", "ledger", "tailor"]));
    AP.toast("Backup downloaded. It doesn't include your API key.", { tone: "success" });
  });
  $("#importAll").addEventListener("change", async (ev) => {
    const f = ev.target.files[0];
    ev.target.value = "";
    if (!f) return;
    let data;
    try { data = JSON.parse(await f.text()); } catch { AP.toast("That file isn't a valid ApplyPilot backup.", { tone: "error" }); return; }
    const ok = {};
    if (data && typeof data.profile === "object" && !Array.isArray(data.profile)) ok.profile = data.profile;
    if (data && Array.isArray(data.memory)) ok.memory = data.memory;
    if (data && Array.isArray(data.ledger)) ok.ledger = data.ledger;
    if (data && data.tailor && typeof data.tailor === "object" && !Array.isArray(data.tailor)) ok.tailor = data.tailor;
    if (!Object.keys(ok).length) { AP.toast("Nothing to import in that file.", { tone: "warn" }); return; }
    pending = false;
    await AP.set(ok);
    await Promise.all([loadProfile(), renderMemory(), renderLedger()]);
    const { active } = await AP.people();
    AP.toast(`Imported into ${active ? active.name : "this person"}'s data.`, { tone: "success" });
  });

  // ---- Settings -----------------------------------------------------------------------
  let effort = "medium";
  function moveSeg(instant) {
    const b = $(`#effort [data-v="${effort}"]`), ink = $("#effort .seg-ink");
    if (!b || !b.offsetWidth) return;
    if (instant) ink.style.transition = "none";
    ink.style.width = `${b.offsetWidth}px`;
    ink.style.transform = `translateX(${b.offsetLeft - 4}px)`;
    if (instant) requestAnimationFrame(() => requestAnimationFrame(() => (ink.style.transition = "")));
  }
  function setEffort(v) {
    effort = ["low", "medium", "high"].includes(v) ? v : "medium";
    for (const b of $$("#effort [role=radio]")) {
      const on = b.dataset.v === effort;
      b.setAttribute("aria-checked", on ? "true" : "false");
      b.tabIndex = on ? 0 : -1;
    }
    moveSeg();
  }
  $("#effort").addEventListener("click", (e) => { const b = e.target.closest("[role=radio]"); if (b) setEffort(b.dataset.v); });
  $("#effort").addEventListener("keydown", (e) => {
    const order = ["low", "medium", "high"], i = order.indexOf(effort);
    const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    setEffort(order[Math.min(2, Math.max(0, i + d))]);
    $(`#effort [data-v="${effort}"]`).focus();
  });
  // ---- AI service ---------------------------------------------------------------------
  // The picker is shared with the setup steps (setup.js). Keys and models are kept per service,
  // so switching back and forth loses nothing.
  const PROV_ORDER = ["gemini", "groq", "openrouter", "ollama", "anthropic"];
  const TAG = { gemini: "Recommended free option", groq: "Free and very fast", openrouter: "Free models from many makers", ollama: "Free, nothing leaves your PC", anthropic: "Paid per use" };
  function providerHtml(sel) {
    return PROV_ORDER.map((id) => {
      const p = AP.AI_PROVIDERS[id], on = id === sel;
      return `<button type="button" role="radio" aria-checked="${on}" tabindex="${on ? 0 : -1}" data-v="${id}"><span class="pv-top"><b>${esc(p.label)}</b><span class="pill ${p.price === "Paid" ? "warn" : "ok"}">${esc(p.price)}</span></span><span class="pv-sub">${esc(TAG[id])}</span></button>`;
    }).join("");
  }
  function markRadio(group, v) {
    for (const b of group.querySelectorAll("[role=radio]")) { const on = b.dataset.v === v; b.setAttribute("aria-checked", on ? "true" : "false"); b.tabIndex = on ? 0 : -1; }
  }
  // Click or arrow keys, as in the effort control.
  function wireRadios(group, onPick) {
    group.addEventListener("click", (e) => { const b = e.target.closest("[role=radio]"); if (b) onPick(b.dataset.v); });
    group.addEventListener("keydown", (e) => {
      const d = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
      if (!d) return;
      e.preventDefault();
      const bs = [...group.querySelectorAll("[role=radio]")], i = bs.findIndex((b) => b.getAttribute("aria-checked") === "true");
      const next = bs[(i + d + bs.length) % bs.length];
      onPick(next.dataset.v);
      const b = group.querySelector(`[data-v="${next.dataset.v}"]`);
      if (b) b.focus();
    });
  }
  const linkTo = (url, text) => `<a href="${esc(url)}" target="_blank" rel="noreferrer">${esc(text || url.replace(/^https:\/\//, ""))}</a>`;
  const keyHintHtml = (p) => (p.noKey ? "" : `Get ${p.price === "Paid" ? "one" : "a free one"} at ${linkTo(p.keyUrl)}. It's stored only in this browser and sent only to ${esc(p.company)}. Everyone using ApplyPilot in this browser shares it.`);
  const provNoteHtml = (p) => `${esc(p.note)}${p.noKey ? ` ${linkTo(p.keyUrl, "Get Ollama")}` : ""}`;
  // A sensible model from a service's list, for services without a default.
  const PREFER = [/gpt-oss-120b/, /llama-3\.3-70b|llama-4/, /qwen3?.*(32b|30b|235b)/, /kimi/, /gemma/, /llama/, /qwen/, /mistral/];
  function pickModel(ai, models) {
    if (!models.length) return "";
    if (ai.model && models.includes(ai.model)) return ai.model;
    for (const re of PREFER) { const m = models.find((x) => re.test(x)); if (m) return m; }
    return models[0];
  }
  // Lists the service's models; this also checks the key, except on OpenRouter, whose list is public.
  async function checkService(ai) {
    const res = await chrome.runtime.sendMessage({ type: "AP_AI_MODELS", settings: { provider: ai.id, keys: { [ai.id]: ai.key }, models: { [ai.id]: ai.model } } }).catch((e) => ({ ok: false, error: String(e) }));
    return res || { ok: false, error: "no reply from the extension" };
  }
  function checkMessage(ai, res, model) {
    const n = res.models.length;
    if (!n) return ai.id === "ollama" ? "Ollama is running, but no model is downloaded yet. Run: ollama pull llama3.2" : `${ai.name} offers no models ApplyPilot can use${ai.freeOnly ? " for free" : ""}.`;
    const pick = model ? ` Using ${model}.` : "";
    if (ai.id === "ollama") return `Ollama is running with ${plural(n, "model")}.${pick}`;
    if (!res.checked) return `Found ${plural(n, "free model")}.${pick} Your key is checked on the first real request.`;
    return `Key works. ${plural(n, "model")} available.${pick}`;
  }

  let aiNow = AP.ai({}), saved = {}, draft = { provider: "gemini", keys: {}, models: {} };
  const lists = {};
  const draftAI = () => AP.ai({ ...saved, provider: draft.provider, keys: draft.keys, models: draft.models });
  function keyBadge(ai) {
    const b = $("#keyBadge");
    b.classList.toggle("on", ai.ready);
    $("span:last-child", b).textContent = ai.ready ? `${ai.name} ready` : "Not set up";
  }
  function stash() {
    draft.keys[draft.provider] = $("#apiKey").value.trim();
    draft.models[draft.provider] = $("#model").value.trim();
  }
  function drawProvider() {
    const ai = draftAI(), p = AP.AI_PROVIDERS[ai.id];
    markRadio($("#provider"), ai.id);
    $("#provNote").innerHTML = provNoteHtml(p);
    $("#keyField").hidden = !!p.noKey;
    $("#keyLbl").textContent = `${p.label} API key`;
    $("#apiKey").placeholder = p.keyHint || "";
    $("#apiKey").value = draft.keys[ai.id] || "";
    $("#keyHint").innerHTML = keyHintHtml(p);
    $("#model").value = draft.models[ai.id] || "";
    $("#model").placeholder = p.model || "Click Check and load models";
    $("#models").innerHTML = (lists[ai.id] || (p.model ? [p.model] : [])).map((m) => `<option value="${esc(m)}">`).join("");
    $("#modelHint").textContent = p.model ? "" : `Choose one of ${p.name}'s models after you click Check and load models.`;
    $("#effortField").hidden = !p.effort;
    $("#checkStatus").textContent = "";
    requestAnimationFrame(() => moveSeg(true));
  }
  async function loadSettings() {
    const { settings = {} } = await AP.get("settings");
    saved = settings;
    aiNow = AP.ai(settings);
    const keys = { ...(settings.keys || {}) }, models = { ...(settings.models || {}) };
    if (settings.apiKey && !keys.anthropic) keys.anthropic = settings.apiKey; // saved before there was a choice
    if (settings.model && !models.anthropic) models.anthropic = settings.model;
    draft = { provider: aiNow.id, keys, models };
    if (!$("#provider").children.length) $("#provider").innerHTML = providerHtml(draft.provider);
    setEffort(settings.effort || "medium");
    drawProvider();
    keyBadge(aiNow);
    const x = $("#extract .lbl");
    if (x) x.textContent = `Fill empty boxes with ${aiNow.name}`;
  }
  wireRadios($("#provider"), (v) => { if (v === draft.provider) return; stash(); draft.provider = v; drawProvider(); });
  $("#apiKey").addEventListener("input", () => { $("#checkStatus").textContent = ""; });
  $("#eye").addEventListener("click", () => {
    const k = $("#apiKey"), show = k.type === "password";
    k.type = show ? "text" : "password";
    $("#eye").innerHTML = I(show ? "eye-off" : "eye", 16);
    $("#eye").setAttribute("aria-label", show ? "Hide key" : "Show key");
    $("#eye").title = show ? "Hide key" : "Show key";
  });
  $("#checkKey").addEventListener("click", async () => {
    stash();
    const ai = draftAI();
    if (!ai.noKey && !ai.key) { $("#checkStatus").textContent = `Paste your ${ai.label} API key first.`; $("#apiKey").focus(); return; }
    const btn = $("#checkKey"), label = btn.innerHTML;
    btn.disabled = true;
    btn.innerHTML = `<span class="spinner"></span>Checking…`;
    try {
      const res = await checkService({ ...ai, id: ai.id });
      if (!res.ok) { $("#checkStatus").textContent = res.error; AP.toast(res.error, { tone: "error" }); return; }
      lists[ai.id] = res.models;
      if (!draft.models[ai.id]) draft.models[ai.id] = pickModel(ai, res.models);
      drawProvider();
      const model = draft.models[ai.id];
      let msg = checkMessage(ai, res, model);
      if (model && res.models.length && !res.models.includes(model)) msg += ` "${model}" isn't in ${ai.name}'s list: pick another one.`;
      $("#checkStatus").textContent = msg;
      AP.toast(msg, { tone: res.models.length ? "success" : "warn" });
    } finally {
      btn.disabled = false;
      btn.innerHTML = label;
    }
  });
  $("#saveSettings").addEventListener("click", async () => {
    stash();
    const { settings = {} } = await AP.get("settings");
    const { apiKey, model, ...rest } = settings; // moved into keys and models
    const keys = Object.fromEntries(Object.entries(draft.keys).filter(([, v]) => v));
    const models = Object.fromEntries(Object.entries(draft.models).filter(([, v]) => v));
    const next = { ...rest, provider: draft.provider, keys, models, effort };
    await AP.set({ settings: next });
    saved = next;
    aiNow = AP.ai(next);
    keyBadge(aiNow);
    const x = $("#extract .lbl");
    if (x) x.textContent = `Fill empty boxes with ${aiNow.name}`;
    AP.play($("#keyBadge"), "pop");
    const ai = aiNow;
    if (!ai.ready) AP.toast(`Saved. Add your ${ai.label} API key to use it.`, { tone: "warn" });
    else if (!ai.model) AP.toast(`Saved. Now pick a ${ai.name} model: click Check and load models.`, { tone: "warn" });
    else AP.toast(`Saved. ApplyPilot will use ${ai.label}${ai.price === "Paid" ? "" : `, ${ai.price.toLowerCase()}`}.`, { tone: "success" });
  });

  // ---- Start --------------------------------------------------------------------------
  async function loadAll({ keepTab = false } = {}) {
    await Promise.all([loadProfile(), loadSettings(), renderMemory(), renderLedger()]);
    let want = keepTab ? tab : location.hash.slice(1) || "profile";
    // A button on an application page ("Tailor my resume") asked for a section.
    const { optionsJump } = await AP.get("optionsJump");
    if (optionsJump && TABS[optionsJump.tab] && Date.now() - optionsJump.at < 20000) { want = optionsJump.tab; AP.set({ optionsJump: null }); }
    showTab(want);
  }
  // This page may already be open when that happens, or when LinkedIn picks up a new job.
  if (globalThis.chrome && chrome.storage && chrome.storage.onChanged) {
    chrome.storage.onChanged.addListener((ch, area) => {
      if (area !== "local" || document.body.classList.contains("setup") || document.body.classList.contains("loading")) return;
      const jump = ch.optionsJump && ch.optionsJump.newValue;
      if (jump && TABS[jump.tab]) { showTab(jump.tab); AP.set({ optionsJump: null }); return; }
      if (ch.activeJob && tab === "tailor" && window.APTailor) window.APTailor.show({ external: true });
    });
  }
  document.addEventListener("visibilitychange", () => {
    if (document.hidden || document.body.classList.contains("setup")) return;
    if (tab === "memory" && !$("#memList").contains(document.activeElement)) renderMemory({ quiet: true });
    if (tab === "ledger" && !$("#ledger").contains(document.activeElement)) renderLedger({ quiet: true });
  });

  window.APOptions = {
    loadAll, loadProfile, loadSettings, renderMemory, renderLedger, showTab, flush, fileToB64, flashField, ago,
    confirm: confirmDialog, fieldHtml, checkField, setFieldState, meta, makeDrop, isPdf, fmtSize, hydrateIcons,
    providerHtml, markRadio, wireRadios, keyHintHtml, provNoteHtml, pickModel, checkService,
  };
})();
