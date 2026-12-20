// First-run setup, the person switcher, and page start.
// The setup moves to the next step only when you click Next, and only once that step's
// required boxes are filled. Each step is saved as you go.
(function () {
  const AP = globalThis.AP;
  const O = window.APOptions;
  const $ = (s, r = document) => r.querySelector(s);
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const I = (name, size, cls) => AP.icon(name, size, cls);
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  // [profile key, options]. req: must be filled. half: half width. Format checks come from options.js.
  const STEPS = [
    { icon: "users", title: "Who is applying?", intro: "ApplyPilot can be used by more than one person in this browser. Each person's details, saved answers and application history are kept separately.", fields: [["personName", { req: true, label: "Your name" }]] },
    { icon: "key", title: "Connect an AI helper", kind: "key", intro: "An AI helper writes answers to open questions like “Why do you want to work here?”, using only facts from your profile. Google Gemini and Groq have free tiers. This step is optional: without one, ApplyPilot still fills everything it knows from your profile." },
    { icon: "file-text", title: "Your resume", kind: "resume", intro: "Upload your resume as a PDF. It's attached to resume upload boxes on application forms." },
    { icon: "mail", title: "Contact details", intro: "How employers reach you.", fields: [["firstName", { req: true, half: true }], ["lastName", { req: true, half: true }], ["preferredName", { half: true }], ["email", { req: true, half: true }], ["phoneCountryCode", { req: true, half: true }], ["phone", { req: true, half: true }], ["city", { req: true, half: true }], ["state", { half: true }], ["country", { req: true }]] },
    { icon: "link", title: "Links", intro: "Leave out any you don't have.", fields: [["linkedin", {}], ["github", {}], ["portfolio", {}]] },
    { icon: "briefcase", title: "Work and education", fields: [["currentTitle", { half: true }], ["currentCompany", { half: true }], ["yearsExperience", { req: true, half: true }], ["skills", { long: true }], ["school", { half: true }], ["degree", { half: true }], ["fieldOfStudy", { half: true }], ["graduationDate", { half: true }]] },
    { icon: "shield-check", title: "Work eligibility", intro: "These answers decide whether you can be hired, so ApplyPilot always asks you to check them on every form.", fields: [["needsSponsorship", { req: true, half: true }], ["willingToRelocate", { req: true, half: true }], ["workAuthorization", { long: true }], ["noticePeriod", { half: true }], ["startDate", { half: true }]] },
    { icon: "sparkle", title: "About you", intro: "The AI helper only uses facts written here and in the earlier steps. Paste your full resume text so it has something real to work from.", fields: [["summary", { long: true }], ["resumeText", { long: true, tall: true }]] },
    { icon: "check", title: "All set", kind: "done" },
  ];

  let step = 0, profile = {}, person = null, settings = {}, cancelMode = null, prevId = null, busy = false, resumeWork = Promise.resolve();
  let wizProv = null; // the AI service picked in the key step, before it's saved
  const keyDraft = {}; // keys typed for each service in the key step
  const card = $("#stepCard"), obCard = $("#obCard");

  // ---- Person switcher ------------------------------------------------------------------
  const avatar = (p, cls = "") => `<span class="avatar ${cls}" style="--h:${AP.hue(p.name)}" aria-hidden="true">${esc(AP.initials(p.name))}</span>`;
  async function refreshPeople() {
    const { people, active } = await AP.people();
    person = active;
    if (!active) return { people, active };
    $("#personBtn").innerHTML = `${avatar(active)}<span class="pn"><small>Applying as</small><b>${esc(active.name)}</b></span>${I("chevron-down", 16)}`;
    $("#personBtn").setAttribute("aria-label", `Applying as ${active.name}. Switch person`);
    $("#personMenu").innerHTML = people.map((p) => `<button type="button" role="menuitemradio" aria-checked="${p.id === active.id}" data-id="${p.id}">${avatar(p, "sm")}<span class="nm">${esc(p.name)}</span>${p.setupDone ? "" : "<small>Setup not finished</small>"}${p.id === active.id ? I("check", 16, "check") : ""}</button>`).join("")
      + `<hr><button type="button" role="menuitem" class="add" data-add="1"><span class="ic">${I("user-plus", 14)}</span>Add a person</button>`;
    const one = people.length < 2;
    $("#removePerson").disabled = one;
    $("#removeLabel").textContent = `Remove ${active.name}`;
    $("#peopleNote").textContent = one
      ? "Only one person uses ApplyPilot here. Add someone from the switcher at the top of the sidebar."
      : `${people.length} people use ApplyPilot in this browser. Removing ${active.name} deletes their profile, saved answers and application history.`;
    return { people, active };
  }
  function menu(open) {
    const m = $("#personMenu");
    if (m.hidden === !open) return;
    m.hidden = !open;
    $("#personBtn").setAttribute("aria-expanded", String(open));
    if (open) (m.querySelector('[aria-checked="true"]') || m.querySelector("button")).focus();
  }
  $("#personBtn").addEventListener("click", () => menu($("#personMenu").hidden));
  document.addEventListener("click", (e) => { if (!e.target.closest(".person")) menu(false); });
  $("#personMenu").addEventListener("keydown", (e) => {
    const items = [...$("#personMenu").querySelectorAll("button")], i = items.indexOf(document.activeElement);
    if (e.key === "Escape") { e.preventDefault(); menu(false); $("#personBtn").focus(); }
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); items[(i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length].focus(); }
    if (e.key === "Tab") menu(false);
  });
  $("#personMenu").addEventListener("click", async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    menu(false);
    await O.flush();
    if (b.dataset.add) {
      const prev = person && person.id;
      await AP.addPerson("New person");
      await refreshPeople();
      return start({ cancel: "remove", prev });
    }
    if (b.dataset.id === person.id) return;
    const prev = person.id;
    await AP.switchPerson(b.dataset.id);
    const { active } = await refreshPeople();
    if (!active.setupDone) return start({ cancel: "back", prev });
    await O.loadAll({ keepTab: true });
    AP.toast(`Now applying as ${active.name}.`, { tone: "info" });
  });
  $("#removePerson").addEventListener("click", async () => {
    const ok = await O.confirm({ title: `Remove ${person.name}?`, body: "Their profile, saved answers and application history are deleted from this browser. This can't be undone.", ok: "Remove" });
    if (!ok) return;
    await O.flush();
    const gone = person.name;
    await AP.removePerson(person.id);
    const { active } = await refreshPeople();
    if (!active.setupDone) return start({});
    await O.loadAll({ keepTab: true });
    AP.toast(`Removed ${gone}. Now applying as ${active.name}.`, { tone: "info" });
  });

  // ---- Setup steps ----------------------------------------------------------------------
  const val = (k) => (k === "personName" ? (person && person.name !== "New person" ? person.name : "") : profile[k] || "");
  const reqOf = (k) => { const f = (STEPS[step].fields || []).find(([x]) => x === k); return !!(f && f[1].req); };

  function setNext() {
    const s = STEPS[step];
    let label = "Next", icon = "arrow-right";
    if (s.kind === "done") { label = "Finish setup"; icon = "check"; }
    else if (s.kind === "key" && !AP.ai(settings).ready && !AP.AI_PROVIDERS[wizProv || AP.ai(settings).id].noKey && !(($("[name=apiKey]", card) || {}).value || "").trim()) label = "Skip for now";
    else if (s.kind === "resume" && !profile.resumeFile) label = "Skip for now";
    $("#next").innerHTML = `<span class="lbl">${label}</span>${I(icon, 18)}`;
  }

  function stepBody(s) {
    let body = `<div class="st-ic">${I(s.icon, 24)}</div><h2 id="obTitle">${esc(s.title)}</h2>${s.intro ? `<p class="st-intro">${esc(s.intro)}</p>` : ""}`;
    if (s.fields) body += `<div class="st-fields">${s.fields.map(([k, o], i) => O.fieldHtml(k, val(k), { ...o, prefix: "w" }).replace('class="field', `style="--i:${i}" class="field`)).join("")}</div>`;
    if (s.kind === "key") {
      const ai = AP.ai(settings);
      body += ai.ready
        ? `<div class="keybox">${I("check-circle", 18)}<span>${esc(ai.label)} is already set up. Everyone using ApplyPilot in this browser shares it. You can change it in Settings.</span></div>`
        : `<div class="st-fields"><div class="field"><span class="lbl" id="w-provLbl">AI service</span><div class="prov" id="wizProv" role="radiogroup" aria-labelledby="w-provLbl">${O.providerHtml(wizProv || ai.id)}</div>
            <p class="hint prov-note" id="wizNote"></p></div>
            <div class="field" data-k="apiKey" id="wizKey"><label for="w-apiKey" id="wizKeyLbl"></label>
            <div class="pw"><input id="w-apiKey" type="password" name="apiKey" autocomplete="off" spellcheck="false"><button class="icon-btn" id="wizEye" type="button" aria-label="Show key" title="Show key">${I("eye", 16)}</button></div>
            <p class="hint" id="wizKeyHint"></p></div></div>`;
    }
    if (s.kind === "resume") {
      body += `<div class="drop" id="wizDrop" role="button" tabindex="0" aria-describedby="wizResumeStatus">
          <span class="ic" id="wizDropIc"></span><span><b id="wizDropTitle"></b><span class="t" id="wizDropSub"></span></span>
          <input type="file" id="wizResume" accept="application/pdf" hidden></div>
        <p class="hint" id="wizResumeStatus" style="margin-top:10px"></p>
        ${AP.ai(settings).ready && AP.ai(settings).pdf ? `<div class="res-actions"><button class="btn ai" id="wizParse" type="button">${I("sparkle", 16)}Fill the next steps from my resume with ${esc(AP.ai(settings).name)}</button></div>
        <p class="hint" style="margin-top:8px">${esc(AP.ai(settings).name)} only fills empty boxes. You'll check every one in the next steps.</p>` : ""}`;
    }
    if (s.kind === "done") {
      const first = profile.firstName || person.name.split(" ")[0];
      const filled = AP.PROFILE_FIELDS.flatMap(([, f]) => f).filter(([k]) => profile[k]).length;
      body = `<svg class="done-anim" viewBox="0 0 52 52" aria-hidden="true"><circle class="c" cx="26" cy="26" r="24"/><path class="k" d="M15 27l7 7 15-15"/></svg>
        <h2 id="obTitle">You're all set, ${esc(first)}!</h2>
        <p class="st-intro">Your details are saved (${filled} boxes filled${profile.resumeFile ? ", resume attached" : ""}). Here's how ApplyPilot works:</p>
        <div class="sum">
          <span class="pill brand" style="--i:0">${I("check", 13)}${filled} details saved</span>
          <span class="pill ${profile.resumeFile ? "ok" : "warn"}" style="--i:1">${I(profile.resumeFile ? "file-text" : "alert", 13)}${profile.resumeFile ? "Resume attached" : "No resume yet"}</span>
          <span class="pill ${AP.ai(settings).ready ? "ai" : ""}" style="--i:2">${I("sparkle", 13)}${AP.ai(settings).ready ? `${esc(AP.ai(settings).name)} connected` : "No AI helper: profile answers only"}</span>
        </div>
        <ul class="tips">
          <li style="--i:0"><span class="ic">${I("keyboard", 16)}</span><span>Open any job application and press <kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>F</kbd>. ApplyPilot fills the form.</span></li>
          <li style="--i:1"><span class="ic ai">${I("zap", 16)}</span><span>On LinkedIn, click <b>Easy Apply</b> and ApplyPilot starts by itself.</span></li>
          <li style="--i:2"><span class="ic ok">${I("shield-check", 16)}</span><span>You check every answer. Submit stays locked until you approve, and you click it yourself.</span></li>
        </ul>
        <p class="hint" style="margin-top:12px">Salary and voluntary self-identification questions aren't asked here: you answer those per job, or add them in your profile.</p>`;
    }
    return body;
  }

  function drawResume() {
    const f = profile.resumeFile;
    $("#wizDrop").classList.toggle("has", !!f);
    $("#wizDropIc").innerHTML = I(f ? "file-text" : "upload", 22);
    $("#wizDropTitle").textContent = f ? f.name : "Drop your resume PDF here";
    $("#wizDropSub").textContent = f ? `${O.fmtSize(f.dataBase64)} · Click or drop to replace it` : "or click to choose a file";
    $("#wizResumeStatus").textContent = f ? `Saved: ${f.name}` : "No resume saved yet. You can skip this and add it later.";
  }
  async function takeResume(file) {
    if (!O.isPdf(file)) { $("#wizResumeStatus").textContent = "Please choose a PDF file."; return; }
    resumeWork = (async () => {
      const dataBase64 = await O.fileToB64(file);
      profile.resumeFile = { name: file.name, type: file.type || "application/pdf", dataBase64 };
      await AP.set({ profile });
    })();
    await resumeWork;
    if (!$("#wizDrop")) return;
    drawResume();
    AP.play($("#wizDropIc"), "pop");
    setNext();
  }
  async function parseResume() {
    const btn = $("#wizParse"), status = $("#wizResumeStatus");
    await resumeWork;
    if (!profile.resumeFile) { status.textContent = "Choose your PDF first."; return; }
    const label = btn.innerHTML;
    btn.disabled = true;
    const name = AP.ai(settings).name;
    btn.innerHTML = `<span class="spinner"></span>${esc(name)} is reading your resume…`;
    status.textContent = `${name} is reading your resume…`;
    try {
      const res = await chrome.runtime.sendMessage({ type: "AP_AI_PARSE_RESUME", dataBase64: profile.resumeFile.dataBase64, text: profile.resumeText || "" }).catch((e) => ({ ok: false, error: String(e) }));
      if (!res || !res.ok) { status.textContent = `Your resume is saved, but ${name} couldn't read it: ${res ? res.error : "no reply"}`; return; }
      let n = 0;
      for (const [k, v] of Object.entries(res)) if (k !== "ok" && v && !profile[k]) { profile[k] = v; n++; }
      await AP.set({ profile });
      status.textContent = `Filled ${n} empty boxes. Click Next to check them.`;
      AP.toast(n ? `${name} filled ${n} empty boxes. You'll check each one.` : "Nothing new to fill.", { tone: n ? "success" : "info" });
    } finally {
      if (btn.isConnected) { btn.disabled = false; btn.innerHTML = label; }
    }
  }

  function render(dir = "") {
    const s = STEPS[step];
    const bar = $("#stepBar");
    if (bar.children.length !== STEPS.length) bar.innerHTML = STEPS.map(() => "<li></li>").join("");
    [...bar.children].forEach((li, i) => { li.className = i < step ? "done" : i === step ? "on" : ""; });
    $("#obFill").style.transform = `scaleX(${(step + 1) / STEPS.length})`;
    $("#stepNo").textContent = `Step ${step + 1} of ${STEPS.length}`;
    $("#stepErr").textContent = "";
    $("#back").hidden = step === 0;
    card.innerHTML = stepBody(s);
    card.className = "ob-step";
    if (dir) { void card.offsetWidth; card.classList.add(dir === "back" ? "in-back" : "in-fwd"); }
    setNext();
    if (s.kind === "resume") { drawResume(); O.makeDrop($("#wizDrop"), $("#wizResume"), takeResume); }
    const parse = $("#wizParse");
    if (parse) parse.addEventListener("click", parseResume);
    const provs = $("#wizProv");
    if (provs) {
      drawKey();
      O.wireRadios(provs, (v) => {
        if (v === (wizProv || AP.ai(settings).id)) return;
        const k = $("[name=apiKey]", card);
        if (k) keyDraft[wizProv || AP.ai(settings).id] = k.value.trim();
        wizProv = v;
        drawKey();
        setNext();
      });
    }
    const eye = $("#wizEye");
    if (eye) eye.addEventListener("click", () => {
      const k = $("[name=apiKey]", card), show = k.type === "password";
      k.type = show ? "text" : "password";
      eye.innerHTML = I(show ? "eye-off" : "eye", 16);
      eye.setAttribute("aria-label", show ? "Hide key" : "Show key");
    });
    if (s.kind === "done") setTimeout(() => {
      const r = obCard.getBoundingClientRect();
      AP.confetti(null, { x: r.left + r.width / 2, y: r.top + 90 });
    }, 450);
    const first = $("input:not([type=file]):not([type=hidden]), textarea", card) || $(".choice button", card);
    if (first) first.focus({ preventScroll: true });
  }

  // The key box for the service picked in the key step.
  function drawKey() {
    const id = wizProv || AP.ai(settings).id, p = AP.AI_PROVIDERS[id];
    O.markRadio($("#wizProv"), id);
    $("#wizNote").innerHTML = O.provNoteHtml(p);
    $("#wizKey").hidden = !!p.noKey;
    $("#wizKeyLbl").textContent = `${p.label} API key`;
    const k = $("[name=apiKey]", card);
    k.placeholder = p.keyHint || "";
    k.value = keyDraft[id] || "";
    $("#wizKeyHint").innerHTML = O.keyHintHtml(p);
  }

  // Check the current step. Returns true when it's fine to move on.
  function validate() {
    const s = STEPS[step];
    let bad = 0, firstMsg = "", firstField = null;
    for (const [k, o] of s.fields || []) {
      const f = $(`.field[data-k="${k}"]`, card);
      const msg = O.checkField(f, { req: o.req });
      if (msg && !bad++) { const l = o.label || O.meta(k).label; firstMsg = `${l}${/[?:]$/.test(l) ? "" : ":"} ${msg}`; firstField = f; }
    }
    if (bad) {
      $("#stepErr").textContent = firstMsg + (bad > 1 ? ` (${bad} boxes to fix)` : "");
      const el = $("input:not([type=hidden]), textarea, .choice button", firstField);
      if (el) el.focus();
    }
    return !bad;
  }

  async function save() {
    const s = STEPS[step];
    for (const [k] of s.fields || []) {
      let v = $(`[name="${k}"]`, card).value.trim();
      if (k === "personName") { person.name = v; await AP.updatePerson(person.id, { name: v }); continue; }
      if (["linkedin", "github", "portfolio"].includes(k) && v && !/^https?:\/\//i.test(v)) v = "https://" + v;
      profile[k] = v;
    }
    if (s.kind === "key" && $("#wizProv")) {
      const id = wizProv || AP.ai(settings).id, p = AP.AI_PROVIDERS[id];
      const key = (($("[name=apiKey]", card) || {}).value || "").trim();
      if (key || p.noKey) {
        settings = { ...settings, provider: id, keys: { ...(settings.keys || {}), ...(key ? { [id]: key } : {}) } };
        await AP.set({ settings });
        // Services without a default model get one from their own list. If that fails, Settings says what's wrong.
        const ai = AP.ai(settings);
        if (!ai.model) {
          const res = await O.checkService(ai);
          const model = res && res.ok ? O.pickModel(ai, res.models) : "";
          if (model) { settings = { ...settings, models: { ...(settings.models || {}), [id]: model } }; await AP.set({ settings }); }
          else AP.toast(`Saved ${ai.label}, but no model could be picked${res && res.error ? `: ${res.error}` : ""}. Choose one later in Settings.`, { tone: "warn" });
        }
      }
    }
    if (s.kind === "resume") await resumeWork;
    await AP.set({ profile });
  }

  card.addEventListener("input", (e) => {
    const f = e.target.closest(".field");
    if (f && f.dataset.k !== "apiKey") O.checkField(f, { req: reqOf(f.dataset.k), soft: !f.classList.contains("bad") });
    if (e.target.name === "apiKey") setNext();
    if (!$(".field.bad", card)) $("#stepErr").textContent = "";
  });
  card.addEventListener("focusout", (e) => {
    const f = e.target.closest(".field");
    if (f && f.dataset.k !== "apiKey" && e.target.matches("input, textarea") && e.target.value.trim()) O.checkField(f, { req: reqOf(f.dataset.k) });
  });
  // Enter in a one-line box shouldn't skip a step: you move on only with the Next button.
  card.addEventListener("keydown", (ev) => { if (ev.key === "Enter" && ev.target.tagName === "INPUT") ev.preventDefault(); });

  async function start({ cancel = null, prev = null } = {}) {
    await O.flush();
    cancelMode = cancel;
    prevId = prev;
    ({ profile = {} } = await AP.get("profile"));
    ({ settings = {} } = await AP.get("settings"));
    step = 0;
    $("#cancelSetup").hidden = !cancel;
    obCard.classList.remove("entered");
    const onEnd = (e) => { if (e.target === obCard) { obCard.classList.add("entered"); obCard.removeEventListener("animationend", onEnd); } };
    obCard.addEventListener("animationend", onEnd);
    document.body.classList.add("setup");
    document.body.classList.remove("loading");
    render();
  }
  async function leaveSetup() {
    const ob = $("#setup");
    if (document.body.classList.contains("setup") && !AP.reducedMotion()) {
      ob.classList.add("leaving");
      await wait(330);
      ob.classList.remove("leaving");
    }
    document.body.classList.remove("setup");
  }
  async function finish() {
    const first = profile.firstName || person.name.split(" ")[0];
    await AP.updatePerson(person.id, { setupDone: true });
    await leaveSetup();
    await refreshPeople();
    await O.loadAll({ keepTab: true });
    AP.toast(`Welcome, ${first}! Your profile is ready.`, { tone: "success" });
  }

  $("#next").addEventListener("click", async () => {
    if (busy) return;
    if (STEPS[step].kind === "done") { busy = true; try { await finish(); } finally { busy = false; } return; }
    if (!validate()) { AP.play(obCard, "shake"); return; }
    busy = true;
    try { await save(); step++; render("fwd"); } finally { busy = false; }
  });
  $("#back").addEventListener("click", async () => {
    if (busy) return;
    busy = true;
    try { await save(); step = Math.max(0, step - 1); render("back"); } finally { busy = false; } // keep what was typed, even if not complete yet
  });
  $("#cancelSetup").addEventListener("click", async () => {
    if (cancelMode === "remove") await AP.removePerson(person.id);
    if (prevId) await AP.switchPerson(prevId);
    const { active } = await refreshPeople();
    if (!active.setupDone) return start({});
    await leaveSetup();
    await O.loadAll({ keepTab: true });
  });

  // ---- Start ------------------------------------------------------------------------------
  (async () => {
    let { active } = await refreshPeople();
    if (!active) { await AP.addPerson("New person"); ({ active } = await refreshPeople()); }
    if (!active.setupDone) return start({});
    await O.loadAll();
    document.body.classList.remove("loading");
  })();
})();
