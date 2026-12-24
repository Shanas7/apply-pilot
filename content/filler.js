// Form detection and filling. Nothing here ever clicks a submit button.
(function () {
  const AP = globalThis.AP;
  if (AP.__filler) return;
  AP.__filler = true;

  const SKIP_TYPES = new Set(["hidden", "submit", "button", "reset", "image", "password", "search"]);
  const clean = (s) => String(s || "").replace(/\s+/g, " ").replace(/[*✱]+/g, "").replace(/\(required\)|\brequired\b/gi, "").trim();

  function visible(el) {
    if (el.disabled) return false;
    if (el.closest("[hidden],[aria-hidden='true']")) return false;
    if (el.getClientRects().length) return true;
    // Custom-styled radios/checkboxes/file inputs are often visually hidden; accept if their wrapper shows.
    if (/^(radio|checkbox|file)$/.test(el.type)) {
      const host = (el.labels && el.labels[0]) || el.parentElement;
      return !!(host && host.getClientRects().length);
    }
    return false;
  }

  // Visible text only: hidden error messages and helper text inside labels are skipped.
  const SKIP_TEXT = new Set(["INPUT", "SELECT", "TEXTAREA", "OPTION", "SCRIPT", "STYLE", "BUTTON"]);
  function textOf(el, exclude) {
    if (!el) return "";
    const out = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const p = n.parentElement;
      if (!p || SKIP_TEXT.has(p.tagName) || p.closest("button,select,option,[hidden],[aria-hidden='true']")) continue;
      if (!p.getClientRects().length && el.getClientRects().length) continue;
      if (exclude && exclude.some((x) => x.contains(n))) continue;
      out.push(n.textContent);
    }
    return clean(out.join(" "));
  }

  function byIds(ids) {
    return clean(String(ids || "").split(/\s+/).map((id) => textOf(document.getElementById(id))).join(" "));
  }

  // The question a group of radios/checkboxes answers.
  function groupLabel(el) {
    const fs = el.closest("fieldset");
    if (fs) {
      const lg = fs.querySelector("legend");
      if (lg && textOf(lg)) return textOf(lg);
    }
    const rg = el.closest("[role='radiogroup'],[role='group']");
    if (rg) {
      const l = rg.getAttribute("aria-label") || byIds(rg.getAttribute("aria-labelledby"));
      if (l) return clean(l);
    }
    // Walk up to the element holding every option, and take its text minus the option labels.
    const group = el.name ? [...document.querySelectorAll(`input[name="${CSS.escape(el.name)}"]`)] : [el];
    const optionBoxes = group.map((x) => x.closest("label") || x.parentElement);
    let node = el.parentElement;
    for (let i = 0; i < 7 && node; i++, node = node.parentElement) {
      if (!group.every((x) => node.contains(x))) continue;
      const t = textOf(node, optionBoxes);
      if (t.length > 1) return t.slice(0, 400);
    }
    return "";
  }

  function fieldLabel(el) {
    if (el.type === "radio") return groupLabel(el);
    const parts = [];
    const lb = el.getAttribute("aria-labelledby");
    if (lb) parts.push(byIds(lb));
    if (!parts.join("") && el.labels && el.labels.length) parts.push(textOf(el.labels[0]));
    if (!parts.join("")) parts.push(el.getAttribute("aria-label") || "");
    if (!parts.join("")) {
      // Nearest preceding text in the field's container.
      let node = el.parentElement;
      for (let i = 0; i < 4 && node && !parts.join(""); i++, node = node.parentElement) {
        const cand = node.querySelector("label, legend, [class*='label'], [class*='question'], [data-automation-id*='label']");
        if (cand && !cand.contains(el)) parts.push(textOf(cand));
      }
    }
    if (!parts.join("")) parts.push(el.getAttribute("placeholder") || el.title || "");
    return clean(parts.join(" ")).slice(0, 400);
  }

  function optionLabel(el) {
    const t = (el.labels && el.labels.length && textOf(el.labels[0])) || el.getAttribute("aria-label") || byIds(el.getAttribute("aria-labelledby"));
    if (t) return t;
    const sib = el.nextElementSibling || el.parentElement;
    return (sib && textOf(sib)) || el.value;
  }

  function isRequired(el, label) {
    return el.required || el.getAttribute("aria-required") === "true" || /\*/.test((el.labels && el.labels[0] && el.labels[0].textContent) || "") || /\brequired\b/i.test(label);
  }

  // ---- Collect fields -------------------------------------------------------
  AP.collectFields = function (root = document) {
    const entries = [];
    const seenGroups = new Set();
    let n = 0;
    root.querySelectorAll("input, textarea, select").forEach((el) => {
      if (el.tagName === "INPUT" && SKIP_TYPES.has(el.type)) return;
      if (el.readOnly && el.type !== "file") return;
      if (!visible(el)) return;
      // Helper inputs custom dropdowns use only to trigger "required" validation: no identity, not focusable.
      if (!el.name && !el.id && !(el.labels && el.labels.length) && !el.getAttribute("aria-label") && (el.tabIndex === -1 || getComputedStyle(el).opacity === "0")) return;
      let kind = el.tagName === "TEXTAREA" ? "textarea" : el.tagName === "SELECT" ? "select" : el.type;
      if (kind === "radio" || (kind === "checkbox" && el.name && root.querySelectorAll(`input[type=checkbox][name="${CSS.escape(el.name)}"]`).length > 1)) {
        const key = kind + ":" + el.name;
        if ((kind === "radio" && !el.name) || seenGroups.has(key)) return;
        seenGroups.add(key);
        const els = el.name ? [...root.querySelectorAll(`input[type=${kind}][name="${CSS.escape(el.name)}"]`)] : [el];
        const label = kind === "radio" ? groupLabel(el) : groupLabel(el) || fieldLabel(el);
        entries.push({ id: "f" + n++, kind: kind === "radio" ? "radio" : "checkgroup", els, label, required: els.some((x) => x.required), options: els.map(optionLabel) });
        return;
      }
      if (el.getAttribute("role") === "combobox" || el.getAttribute("aria-autocomplete") === "list") kind = "combobox";
      if (!/^(text|email|tel|url|number|date|month|textarea|select|checkbox|file|combobox)$/.test(kind)) kind = "text";
      const label = kind === "checkbox" ? fieldLabel(el) || textOf(el.parentElement) : fieldLabel(el);
      const e = { id: "f" + n++, kind, els: [el], label, required: isRequired(el, label) };
      if (kind === "select") e.options = [...el.options].map((o) => clean(o.textContent));
      if (el.maxLength > 0) e.maxLength = el.maxLength;
      entries.push(e);
    });
    return entries;
  };

  // ---- Writers (React/Vue/Angular-safe) -------------------------------------
  const fire = (el, type) => el.dispatchEvent(new Event(type, { bubbles: true }));
  function setNative(el, v) {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : el instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
    el.focus({ preventScroll: true });
    setter.call(el, v);
    fire(el, "input");
    fire(el, "change");
    el.dispatchEvent(new FocusEvent("blur", { bubbles: true }));
  }

  function toDateInput(v) {
    const d = new Date(v);
    return isNaN(d) ? null : d.toISOString().slice(0, 10);
  }

  function b64ToFile(f) {
    const bin = atob(f.dataBase64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new File([bytes], f.name, { type: f.type || "application/pdf" });
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const key = (el, k) => el.dispatchEvent(new KeyboardEvent("keydown", { key: k, code: k, keyCode: { ArrowDown: 40, Escape: 27, Enter: 13 }[k], bubbles: true, cancelable: true }));
  // A full press/release/click, because many widgets only react to part of it (react-select wrappers listen on mouseup).
  function press(t) {
    const o = { bubbles: true, cancelable: true, composed: true, button: 0, buttons: 1, view: window, pointerId: 1, isPrimary: true, pointerType: "mouse" };
    for (const [C, type] of [[PointerEvent, "pointerdown"], [MouseEvent, "mousedown"], [PointerEvent, "pointerup"], [MouseEvent, "mouseup"], [MouseEvent, "click"]]) t.dispatchEvent(new C(type, o));
  }
  const visibleOptions = () => [...document.querySelectorAll("[role='option']")].filter((o) => o.getClientRects().length);
  function listOptions(el, before) {
    const id = el.getAttribute("aria-controls") || el.getAttribute("aria-owns");
    const list = id && document.getElementById(id);
    if (list) return [...list.querySelectorAll("[role='option']")].filter((o) => o.getClientRects().length);
    // No listbox reference: only options that appeared after we opened it belong to this field.
    return visibleOptions().filter((o) => !before.has(o));
  }
  const isOpen = (el) => el.getAttribute("aria-expanded") === "true";

  async function openCombo(el) {
    const before = new Set(visibleOptions());
    el.focus({ preventScroll: true });
    for (const attempt of [() => press(el), () => press(el.closest("[class*='control']") || el.parentElement), () => key(el, "ArrowDown")]) {
      if (isOpen(el)) break;
      attempt();
      await sleep(120);
    }
    let opts = [];
    for (let i = 0; i < 6 && !opts.length; i++) { opts = listOptions(el, before); if (!opts.length) await sleep(80); }
    return { opts, before };
  }
  async function closeCombo(el) {
    if (!isOpen(el)) return;
    key(el, "Escape");
    await sleep(60);
    if (isOpen(el)) press(el);
    await sleep(60);
  }
  AP.pressElement = press;

  // Read a custom dropdown's options (react-select, Headless UI, ...) without choosing one.
  AP.comboOptions = async function (el) {
    const { opts } = await openCombo(el);
    const texts = opts.map((o) => clean(o.textContent));
    await closeCombo(el);
    return texts;
  };

  // What a custom dropdown currently shows as selected.
  function comboShown(el) {
    let node = el;
    for (let i = 0; i < 5 && node; i++, node = node.parentElement) {
      const v = node.querySelector("[class*='singleValue'],[class*='single-value'],[class*='multiValue__label'],[class*='multi-value__label']");
      if (v) return [...node.querySelectorAll("[class*='singleValue'],[class*='single-value'],[class*='multiValue__label'],[class*='multi-value__label']")].map((x) => clean(x.textContent)).join(", ");
    }
    return el.value || "";
  }

  // While ApplyPilot writes, the change events it causes are not yours (a radio's .click() even reports as trusted).
  AP.writing = 0;
  AP.write = async function (e, value, profile) {
    AP.writing++;
    try {
      const out = await writeValue(e, value, profile);
      if (out != null && AP.glow) AP.glow(AP.fieldBox(e)); // a soft glow where the answer went in
      return out;
    } finally { setTimeout(() => AP.writing--, 0); }
  };

  // Returns the text value actually written, or null if nothing was written.
  async function writeValue(e, value, profile) {
    const el = e.els[0];
    if (value == null || value === "") return null;
    switch (e.kind) {
      case "file": {
        if (!profile.resumeFile || !/resume|cv|curriculum/i.test(e.label + " " + (el.name || "") + " " + (el.id || ""))) return null;
        const dt = new DataTransfer();
        dt.items.add(b64ToFile(profile.resumeFile));
        el.files = dt.files;
        fire(el, "input");
        fire(el, "change");
        return profile.resumeFile.name;
      }
      case "select": {
        const m = AP.matchOption(e.options, value);
        if (!m) return null;
        setNative(el, el.options[m.index].value);
        e.optionScore = m.score;
        return e.options[m.index];
      }
      case "radio":
      case "checkgroup": {
        const m = AP.matchOption(e.options, value);
        if (!m) return null;
        const target = e.els[m.index];
        if (!target.checked) target.click();
        e.optionScore = m.score;
        return e.options[m.index];
      }
      case "checkbox": {
        const want = /^(yes|true|y|1|checked)$/i.test(String(value).trim());
        if (el.checked !== want) el.click();
        return want ? "checked" : "unchecked";
      }
      case "date": {
        const d = toDateInput(value);
        if (!d) return null;
        setNative(el, d);
        return d;
      }
      case "number": {
        const num = String(value).match(/-?\d+(\.\d+)?/);
        if (!num) return null;
        setNative(el, num[0]);
        return num[0];
      }
      case "combobox": {
        let { opts, before } = await openCombo(el);
        if (!opts.length) {
          // Search-as-you-type dropdowns (countries, cities): type, then pick from the results.
          setNative(el, String(value));
          await sleep(600);
          opts = listOptions(el, before);
        }
        const m = opts.length ? AP.matchOption(opts.map((o) => clean(o.textContent)), value) : null;
        if (!m) { await closeCombo(el); if (el.value) setNative(el, ""); return null; }
        const picked = clean(opts[m.index].textContent);
        opts[m.index].scrollIntoView({ block: "nearest" });
        press(opts[m.index]);
        e.optionScore = m.score;
        await sleep(80);
        await closeCombo(el);
        return comboShown(el) || picked;
      }
      default: {
        let v = String(value);
        if (e.maxLength && v.length > e.maxLength) v = v.slice(0, e.maxLength);
        setNative(el, v);
        await sleep(60);
        if (el.value !== v) {
          e.warnings.push(`Tried “${v.slice(0, 40)}” but the site cleared it: type it and pick from the site's own suggestions.`);
          return null;
        }
        return v;
      }
    }
  }

  AP.currentValue = function (e) {
    const el = e.els[0];
    if (e.kind === "radio" || e.kind === "checkgroup") return e.els.map((x, i) => (x.checked ? e.options[i] : null)).filter(Boolean).join(", ");
    if (e.kind === "checkbox") return el.checked ? "checked" : "";
    if (e.kind === "select") {
      // Placeholders like LinkedIn's "Select an option" often carry a non-empty value: they are still unanswered.
      const t = el.selectedIndex >= 0 && el.value !== "" ? clean(el.options[el.selectedIndex].textContent) : "";
      return /^(select|choose|please select|--|—|none selected)\b/i.test(t) ? "" : t;
    }
    if (e.kind === "file") return el.files && el.files.length ? el.files[0].name : "";
    if (e.kind === "combobox") return comboShown(el);
    return el.value || "";
  };

  // ---- Truth guard ----------------------------------------------------------
  // Deterministic check of AI output against the profile: we do not take the model's word for it.
  AP.profileText = function (p) {
    return AP.PROFILE_FIELDS.flatMap(([, f]) => f.map(([k, l]) => (p[k] ? `${l}: ${p[k]}` : ""))).filter(Boolean).join("\n");
  };

  // ---- Job context ----------------------------------------------------------
  async function resolveJob() {
    const { activeJob } = await AP.get("activeJob");
    const pageJob = AP.scrapePageJob();
    const pageText = AP.norm(document.body ? document.body.innerText.slice(0, 50000) : "");
    const fresh = activeJob && Date.now() - activeJob.capturedAt < 24 * 3600 * 1000;
    if (fresh) {
      const ck = AP.companyKey(activeJob.company);
      // Application forms often show only a logo, so the page title and address count too.
      const onPage = AP.samePosting(activeJob.url, location.href) || (ck && (pageText.includes(ck) || AP.norm(document.title).includes(ck)));
      if (onPage || !pageJob) return { ...activeJob, mismatch: !onPage && !/linkedin\.com$/.test(location.hostname) };
    }
    if (!pageJob && /\/apply\/?$/.test(location.pathname)) {
      // Lever/Ashby-style apply pages: the description lives on the posting page next door.
      try {
        const html = await (await fetch(location.href.replace(/\/apply\/?$/, ""), { credentials: "omit" })).text();
        const job = AP.scrapePageJob(new DOMParser().parseFromString(html, "text/html"));
        if (job) return { ...job, url: location.href.replace(/\/apply\/?$/, "") };
      } catch { /* offline or blocked: fall through */ }
    }
    return pageJob || (activeJob ? { ...activeJob, mismatch: true } : null);
  }

  // ---- LinkedIn Easy Apply ---------------------------------------------------
  // Easy Apply is a multi-step pop-up. ApplyPilot fills each step as it appears; you click
  // LinkedIn's own Next / Review / Submit buttons. It never clicks them for you.
  const onLinkedIn = () => /(^|\.)linkedin\.com$/.test(location.hostname) || window.__apForceEasyApply === true;
  AP.easyApplyModal = function () {
    if (!onLinkedIn()) return null;
    const direct = document.querySelector(".jobs-easy-apply-modal, [data-test-modal-id='easy-apply-modal'], .jobs-easy-apply-content");
    if (direct) return direct.closest("[role='dialog']") || direct;
    return [...document.querySelectorAll("[role='dialog']")].find((d) => d.getClientRects().length && /^\s*apply to\b/i.test((d.querySelector("h2,h3") || {}).textContent || "")) || null;
  };

  // ---- Main entry -----------------------------------------------------------
  // opts.step: called by the Easy Apply watcher when the pop-up moves to a new step.
  AP.run = async function (opts = {}) {
    if (AP.review && AP.review.isOpen() && !opts.step) { AP.review.focus(); return; }
    // Nothing is filled until your details are saved: setup opens instead.
    const { active } = await AP.people();
    if (!active || !active.setupDone) {
      if (window === window.top) {
        AP.toast && AP.toast("Save your details first. Opening setup…", { tone: "warn" });
        chrome.runtime.sendMessage({ type: "AP_OPEN_OPTIONS" }).catch(() => {});
      }
      return;
    }
    const modal = AP.easyApplyModal();
    // A LinkedIn job page has no form until Easy Apply opens, only search boxes: show the check instead.
    if (!modal && window === window.top && /(^|\.)linkedin\.com$/.test(location.hostname) && /\/jobs\//.test(location.pathname)) {
      const job = AP.scrapeLinkedInJob();
      if (job) { await AP.showJobCheck(job); return; }
    }
    const entries = AP.collectFields(modal || document);
    if (!modal) {
      if (entries.length < 2 && window !== window.top) return; // let the frame that holds the form handle it
      if (!entries.length) {
        const job = AP.scrapePageJob();
        if (job && AP.hasJobPosting()) { await AP.showJobCheck(job); return; }
      }
      if (!entries.length) { AP.toast && AP.toast("No form fields found on this page.", { tone: "info" }); return; }
    }

    const store = await AP.get(["profile", "memory", "ledger", "settings", "tailor"]);
    store.person = active;
    const base = store.profile || {};
    const memory = store.memory || [];
    const job = await resolveJob();
    // A resume you tailored and saved for this job goes in its resume field instead of your main one.
    const version = job && AP.findVersion ? AP.findVersion(store.tailor && store.tailor.versions, job) : null;
    const profile = version
      ? { ...base, resumeText: version.text || base.resumeText, resumeFile: { name: version.name || "Resume.pdf", type: "application/pdf", dataBase64: version.pdf } }
      : base;
    // Answers are checked against what you wrote yourself, not against tailored wording.
    const profileText = AP.profileText(base);

    const aiQueue = [];
    for (const e of entries) {
      e.warnings = [];
      e.evidence = [];
      const rule = AP.classify(e.label, { name: e.els[0].name, id: e.els[0].id, autocomplete: e.els[0].getAttribute("autocomplete") });
      e.ruleKey = rule ? rule.key : null;
      e.stakes = rule ? rule.stakes : "normal";
      if (AP.HUMAN_ONLY.test(e.label)) e.stakes = "human";

      const existing = AP.currentValue(e);
      if (existing && e.kind !== "checkbox") {
        Object.assign(e, { value: existing, source: "site", confidence: "high" });
        continue;
      }
      const mem = memory.map((m) => ({ m, s: AP.similarity(m.q, e.label) })).sort((a, b) => b.s - a.s)[0];
      // Questions only you may answer: reuse only your own earlier answer, never profile guesses or AI.
      if (e.stakes === "human") {
        const own = mem && mem.s >= 0.6 && e.kind !== "checkbox" && (await AP.write(e, mem.m.a, profile));
        if (own) { Object.assign(e, { value: own, source: "memory", confidence: "medium" }); e.warnings.push(`Your earlier answer to: “${mem.m.q.slice(0, 70)}”`); }
        else Object.assign(e, { source: "none", confidence: "none" });
        continue;
      }

      // LinkedIn keeps your uploaded resumes: pick one in its own list rather than uploading a new copy each time.
      if (rule && rule.key === "resumeFile" && (modal || e.kind !== "file")) {
        if (e.kind === "file") e.warnings.push(version ? "You saved a tailored resume for this job. Download it from the Job tab, then upload it here." : "Choose your resume in LinkedIn's own list, or upload it here yourself.");
        Object.assign(e, { source: "none", confidence: "none" });
        continue;
      }

      const profVal = rule ? AP.derive(rule.key, profile) : "";
      let value = null, source = "none";
      if (mem && mem.s >= 0.85) { value = mem.m.a; source = "memory"; }
      else if (e.kind === "file" && rule && rule.key === "resumeFile") { value = "resume"; source = "profile"; }
      else if (profVal) { value = profVal; source = "profile"; }
      else if (mem && mem.s >= 0.6) { value = mem.m.a; source = "memory"; e.warnings.push(`Reused your answer to a similar question: “${mem.m.q.slice(0, 70)}”`); }

      if (value != null) {
        const written = await AP.write(e, value, profile);
        if (written != null) {
          Object.assign(e, { value: written, source, confidence: e.optionScore && e.optionScore < 0.8 ? "medium" : "high" });
          const skill = e.ruleKey === "yearsExperience" && (e.label.match(/\b(?:with|in|using|of)\s+([A-Z][\w+#.\- ]{1,30}?)\s*\??$/) || [])[1];
          if (skill && !/experience|work/i.test(skill)) e.warnings.push(`This asks about ${skill} specifically. ${written} is your total experience: change it if your ${skill} experience is different.`);
          continue;
        }
      }
      if (e.warnings.some((w) => w.includes("site cleared it"))) { Object.assign(e, { source: "none", confidence: "none" }); continue; }
      const askable = ["text", "textarea", "select", "radio", "checkgroup", "combobox", "number"].includes(e.kind) && e.label.length > 2;
      if (askable && !(rule && rule.stakes === "high")) {
        if (e.kind === "combobox" && !e.options) e.options = (await AP.comboOptions(e.els[0])).slice(0, 60);
        aiQueue.push(e);
      }
      Object.assign(e, { source: "none", confidence: "none" });
    }

    // Eligibility answers are about one country. Warn when the job looks like it is somewhere else.
    if (job && job.location && (profile.country || profile.city)) {
      const loc = AP.norm(job.location);
      const home = [profile.country, profile.city, profile.state].filter(Boolean).map(AP.norm);
      const remoteOk = /\bremote\b/.test(loc) && !/\b(us|usa|united states|uk|united kingdom|canada|europe|eu)\b/.test(loc);
      if (!home.some((h) => h && loc.includes(h)) && !remoteOk) {
        for (const e of entries) {
          if (["needsSponsorship", "workAuthorization", "willingToRelocate"].includes(e.ruleKey)) {
            e.warnings.push(`This job is in ${job.location}. Your saved answer is for ${profile.country || profile.city}: make sure it's right for this country.`);
            e.stakes = "high";
          }
        }
      }
    }

    if (AP.hideJobCheck) AP.hideJobCheck();
    const context = {
      seen: job && !job.mismatch ? await AP.noteSeen(job).catch(() => ({})) : {},
      job, profile, profileText, ledger: store.ledger || [], aiPending: aiQueue.length, easyApply: !!modal, person: active,
      resume: version
        ? { tailored: true, id: version.id, name: version.name || "", at: version.at, text: version.text || "" }
        : { tailored: false, name: base.resumeFile ? base.resumeFile.name : "", text: base.resumeText || "" },
      hasKey: AP.ai(store.settings).ready,
      aiName: AP.ai(store.settings).name,
    };
    if (opts.step && AP.review.isOpen()) AP.review.step(entries, context);
    else AP.review.open(entries, context);

    if (!aiQueue.length) return;
    const res = await chrome.runtime.sendMessage({
      type: "AP_AI_ANSWER",
      job,
      questions: aiQueue.map((e) => {
        const q = { id: e.id, question: e.label, kind: e.kind, options: e.options || null, maxLength: e.maxLength || null, required: !!e.required };
        if (q.options && q.options.length > 40) {
          q.options = AP.shortlistOptions(q.options, profileText);
          q.note = `A long list: only the ${q.options.length} choices closest to the profile are shown, out of ${e.options.length}. If none of them fits, set needs_human=true.`;
        }
        return q;
      }),
    }).catch((err) => ({ ok: false, error: String(err) }));

    if (!res || !res.ok) {
      AP.review.update({ aiError: (res && res.error) || "No response from the extension background." });
      return;
    }
    for (const a of res.answers) {
      const e = aiQueue.find((x) => x.id === a.id);
      if (!e) continue;
      if (a.needs_human || !a.answer) {
        e.warnings.push(a.note || "AI left this for you: your profile has no facts to answer it.");
        continue;
      }
      const written = await AP.write(e, a.answer, profile);
      if (written == null) { e.warnings.push(`AI suggested “${a.answer}” but it matched no option.`); continue; }
      e.value = written;
      e.source = "ai";
      e.evidence = a.evidence || [];
      e.warnings.push(...AP.truthCheck(a.answer, a.evidence, profileText, job ? job.description : ""));
      e.confidence = e.warnings.length ? "low" : a.confidence;
    }
    AP.review.update({ fit: res.fit, aiDone: true });
  };

  if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((msg) => {
      if (msg.type === "AP_RUN") AP.run().catch((err) => console.error("ApplyPilot", err));
    });
  }

  // Watch for the Easy Apply pop-up: start when it opens, refill when it moves to the next step.
  if (window === window.top) {
    let lastSig = null, busy = false;
    const signature = (modal) => {
      const labels = AP.collectFields(modal).map((e) => e.kind + ":" + e.label).join("|");
      const heading = ((modal.querySelector("h3, .t-16, [class*='progress']") || {}).textContent || "").trim();
      return heading + "#" + labels + "#" + !!AP.review.hasSubmit(modal);
    };
    setInterval(async () => {
      if (busy || !onLinkedIn()) return;
      const modal = AP.easyApplyModal();
      if (!modal) {
        if (lastSig !== null && AP.review.isOpen() && AP.review._state().easy) AP.review.close();
        lastSig = null;
        return;
      }
      const sig = signature(modal);
      if (sig === lastSig) return;
      const first = lastSig === null;
      lastSig = sig;
      if (!first && AP.review._state().approved) { AP.review.close(); return; } // sent: LinkedIn shows its confirmation
      const { active } = await AP.people();
      if (!active || !active.setupDone) return; // not set up yet: stay out of the way
      busy = true;
      try { await AP.run({ step: !first }); } catch (err) { console.error("ApplyPilot", err); }
      finally { lastSig = signature(modal); busy = false; }
    }, 700);
  }
})();
