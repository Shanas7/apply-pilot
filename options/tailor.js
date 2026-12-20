// "Tailor resume": what the job asks for, which of its keywords your resume already has, and
// small edits you approve one at a time. A version you save is attached to that job's
// application forms instead of your main resume. Nothing is changed without your click.
(function () {
  const AP = globalThis.AP;
  const O = window.APOptions;
  const body = document.getElementById("tailorBody");
  if (!AP || !O || !body) return;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const N = () => esc(S.aiName); // the AI service chosen in Settings
  const I = (n, s, c) => AP.icon(n, s, c);
  const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
  const smooth = () => (AP.reducedMotion() ? "auto" : "smooth");

  const S = {
    job: null, aiInfo: null, profile: {}, tailor: null, hasKey: false, aiName: "The AI helper", aiPdf: false,
    busy: "", view: "tailored", editing: null, pasting: false, lastScore: null, added: new Set(), v: null,
  };

  // ---- Data ---------------------------------------------------------------------------
  const normTailor = (t) => {
    const x = t && typeof t === "object" ? t : {};
    return { ...x, drafts: x.drafts && typeof x.drafts === "object" ? x.drafts : {}, versions: Array.isArray(x.versions) ? x.versions : [] };
  };
  const slimJob = (j) => ({ id: j.id || "", title: j.title || "", company: j.company || "", location: j.location || "", url: j.url || "" });
  const strip = ({ check, blocked, ...e }) => e;
  const jobSig = (j) => (j ? `${AP.jobKey(j)}|${j.capturedAt || ""}` : "");

  async function load() {
    const got = await AP.get(["activeJob", "profile", "tailor", "settings"]);
    const j = got.activeJob;
    S.job = j && (j.description || j.title) ? j : null;
    S.profile = got.profile || {};
    S.tailor = normTailor(got.tailor);
    const ai = AP.ai(got.settings);
    S.hasKey = ai.ready;
    S.aiName = ai.name;
    S.aiPdf = !!ai.pdf;
    S.aiInfo = S.job ? await AP.loadJobInfo(S.job) : null;
  }

  // Everything the page shows, worked out from the job, your profile and your choices.
  function derive() {
    const resume = String(S.profile.resumeText || "");
    const info = S.aiInfo && Array.isArray(S.aiInfo.keywords) ? S.aiInfo : AP.quickJob(S.job);
    const keywords = info.keywords || [];
    const before = AP.matchKeywords(keywords, resume, S.profile);
    const key = AP.jobKey(S.job);
    const draft = S.tailor.drafts[key] || null;
    const edits = draft ? draft.edits.map((e) => ({ ...e })) : [];
    // A fix that needs no AI: skills your profile lists but your resume doesn't.
    const quick = AP.localEdits(resume, before)[0];
    if (quick && !edits.some((e) => e.id === quick.id || AP.editsOverlap(resume, e, quick))) edits.unshift(quick);
    const ctx = { resume, profile: S.profile, keywords };
    for (const e of edits) e.check = AP.checkEdit(e, ctx);
    for (const e of edits) e.blocked = e.decision !== "accepted" && edits.some((o) => o !== e && o.decision === "accepted" && AP.editsOverlap(resume, e, o));
    const applied = AP.applyEdits(resume, edits);
    const after = AP.matchKeywords(keywords, applied.text, S.profile);
    return { key, resume, info, keywords, before, after, draft, edits, applied, scoreBefore: AP.matchScore(before), scoreAfter: AP.matchScore(after) };
  }

  async function saveTailor(mutate) {
    const { tailor } = await AP.get("tailor");
    const t = normTailor(tailor);
    mutate(t);
    await AP.set({ tailor: t });
    S.tailor = t;
  }
  // Your choices for this job, kept so you can come back to them. The 20 newest jobs are kept.
  const saveDraft = (mutate) => saveTailor((t) => {
    const key = AP.jobKey(S.job);
    const d = t.drafts[key] || { job: slimJob(S.job), edits: [], skipped: [], base: AP.hash(String(S.profile.resumeText || "")), at: 0 };
    mutate(d);
    d.at = Date.now();
    t.drafts[key] = d;
    t.drafts = Object.fromEntries(Object.entries(t.drafts).sort((a, b) => (b[1].at || 0) - (a[1].at || 0)).slice(0, 20));
  });

  // ---- Files --------------------------------------------------------------------------
  const fullName = () => [S.profile.firstName, S.profile.lastName].filter(Boolean).join(" ") || S.profile.personName || "";
  const fileName = () => {
    const base = fullName().replace(/[^\p{L}\p{N}]+/gu, "_").replace(/^_+|_+$/g, "");
    return `${base ? `${base}_` : ""}Resume.pdf`;
  };
  const paper = () => S.tailor.paper || (/^(us|usa|u\.s\.a?\.?|united states( of america)?|canada)$/i.test(String(S.profile.country || "").trim()) ? "letter" : "a4");
  const pdfBlob = (text) => new Blob([AP.pdfBytes(AP.resumePdf(text, { title: fullName() ? `${fullName()} – Resume` : "Resume", paper: paper() }))], { type: "application/pdf" });
  const b64Blob = (b64) => new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: "application/pdf" });
  function saveBlob(blob, name) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }
  async function copy(text) {
    try {
      await navigator.clipboard.writeText(text);
      AP.toast("Copied to the clipboard.", { tone: "success" });
    } catch {
      AP.toast("Couldn't copy. Select the text and press Ctrl+C.", { tone: "warn" });
    }
  }

  // ---- Drawing -------------------------------------------------------------------------
  const SOURCE = { linkedin: "From LinkedIn", page: "From the job page", selection: "Selected text", pasted: "Pasted by you" };
  const skeleton = (n = 4) => `<div class="skel" aria-hidden="true">${[82, 64, 90, 46, 70].slice(0, n).map((w) => `<i style="width:${w}%"></i>`).join("")}</div>`;

  function summaryHtml(s, ai) {
    const facts = [["briefcase", s.seniority], ["map-pin", s.work_mode], ["wallet", s.salary]].filter(([, x]) => x);
    const col = (title, icon, items, cls) => (items && items.length
      ? `<div class="sum-col ${cls}"><h4>${I(icon, 14)}${title}</h4><ul>${items.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>` : "");
    const cols = col("What you'd do", "list-check", s.what_you_do, "do") + col("Must have", "star", s.must_have, "must") + col("Nice to have", "plus", s.nice_to_have, "nice");
    const note = ai
      ? `<span class="src-note ai">${I("sparkle", 13)}Summarized by AI</span>`
      : `<span class="src-note">${I("zap", 13)}Quick read, no AI${S.hasKey ? `. ${N()} reads the post more carefully.` : ""}</span>`;
    return `<div class="jsum">${note}
      ${s.one_line ? `<p class="lead">${esc(s.one_line)}</p>` : ""}
      ${facts.length ? `<div class="facts">${facts.map(([i, x]) => `<span class="pill">${I(i, 12)}${esc(x)}</span>`).join("")}</div>` : ""}
      ${cols ? `<div class="sum-cols">${cols}</div>` : `<p class="hint">ApplyPilot couldn't find a list of requirements in this post.${S.hasKey ? ` ${N()} can read it properly.` : ""}</p>`}
      ${s.watch_outs && s.watch_outs.length ? `<div class="callout">${I("alert", 16)}<span><b>Before you apply:</b> ${s.watch_outs.map(esc).join(" · ")}</span></div>` : ""}
    </div>`;
  }

  function jobCard(v) {
    const j = S.job, ai = v.info.source === "ai";
    const busy = S.busy === "job";
    return `<div class="card tj" style="--i:0">
      <div class="card-h"><span class="co" style="--h:${AP.hue(j.company || j.title)}">${esc(AP.initials(j.company || j.title || "?").slice(0, 1))}</span>
        <div class="grow"><h2>${esc(j.title || "Untitled job")}</h2><p>${esc([j.company, j.location].filter(Boolean).join(" · ") || "Company not found")}</p></div>
        <span class="pill">${esc(SOURCE[j.source] || "From the job page")}</span></div>
      ${busy ? `${skeleton()}<p class="sr" role="status">${N()} is reading the job post.</p>` : summaryHtml(v.info.summary || {}, ai)}
      <div class="actions">
        ${j.url ? `<a class="btn ghost" href="${esc(j.url)}" target="_blank" rel="noreferrer">${I("external", 15)}Job post</a>` : ""}
        <button class="btn ghost" type="button" data-act="change-job">${I("edit", 15)}Use another job</button>
        <button class="btn ai" type="button" data-act="summarize"${S.busy ? " disabled" : ""}>${busy ? `<span class="spinner"></span>${N()} is reading the job…` : `${I("sparkle", 15)}${ai ? "Summarize again" : `Summarize with ${N()}`}`}</button>
      </div></div>`;
  }

  function chip(k, before) {
    const was = before.get(k.term);
    const added = k.where === "resume" && was !== "resume";
    const tip = {
      resume: added ? "Added by your accepted edits. Click to see where." : "In your resume. Click to see where.",
      profile: "Your profile mentions it, but your resume doesn't. Click to find an edit that adds it.",
      missing: "Not in your profile or your resume.",
    }[k.where];
    return `<button type="button" class="chip ${k.where}${added ? " added" : ""}" data-act="kw" data-id="kw-${AP.hash(k.term)}" data-term="${esc(k.term)}" title="${esc(`${k.importance === "nice" ? "Nice to have" : "Required"}. ${tip}`)}">${k.importance === "nice" ? "" : I("star", 11, "req")}<span>${esc(k.term)}</span>${added ? I("sparkle", 11, "new") : ""}</button>`;
  }

  function keywordsCard(v) {
    if (!v.after.length) {
      return `<div class="card tk" style="--i:1"><div class="card-h"><span class="ic">${I("target", 19)}</span><div class="grow"><h2>Keyword check</h2>
        <p>No keywords found in this post.${S.hasKey ? ` Summarize it with ${N()} to find them.` : " Set up an AI helper in Settings to find them (Google Gemini and Groq have free tiers)."}</p></div></div></div>`;
    }
    const before = new Map(v.before.map((k) => [k.term, k.where]));
    const score = v.scoreAfter, delta = v.scoreAfter - v.scoreBefore;
    const tone = score >= 70 ? "ok" : score >= 45 ? "warn" : "bad";
    const word = score >= 70 ? "Strong match" : score >= 45 ? "Partial match" : "Weak match";
    const groups = [
      ["resume", "In your resume", "check-circle", ""],
      ["profile", "In your profile, not your resume", "user", "An edit can add these honestly."],
      ["missing", "Not in your profile", "x-circle", "ApplyPilot never adds these for you. If you have one, add it to your profile first."],
    ];
    return `<div class="card tk" style="--i:1">
      <div class="card-h"><span class="ic ok">${I("target", 19)}</span><div class="grow"><h2>Keyword check</h2><p>${plural(v.after.length, "keyword")} from the job, checked against your resume${v.info.source === "ai" ? "" : " (quick read)"}. Required ones count double.</p></div></div>
      <div class="kw-wrap">
        <div class="kw-score ${tone}">
          <div class="score-ring"><svg viewBox="0 0 120 120" aria-hidden="true"><circle class="track" cx="60" cy="60" r="52"/><circle class="val" cx="60" cy="60" r="52" pathLength="100"/></svg>
            <div class="score-n"><b id="scoreN">${score}%</b><span>match</span></div></div>
          <b class="score-w">${word}</b>
          ${delta > 0 ? `<span class="pill ok">${I("trend", 12)}+${delta} from your edits</span>` : `<span class="hint">${v.after.filter((k) => k.where === "resume").length} of ${v.after.length} in your resume</span>`}
        </div>
        <div class="kw-groups">${groups.map(([w, title, icon, hint]) => {
          const ks = v.after.filter((k) => k.where === w);
          if (!ks.length && w !== "resume") return "";
          return `<div class="kw-g ${w}"><h4>${I(icon, 14)}${title}<span class="n">${ks.length}</span></h4>
            <div class="chips">${ks.length ? ks.map((k) => chip(k, before)).join("") : `<span class="hint">None yet.</span>`}</div>${hint && ks.length ? `<p class="hint">${hint}</p>` : ""}</div>`;
        }).join("")}
          <p class="legend">${I("star", 11, "req")}Required</p>
        </div>
      </div></div>`;
  }

  function diffHtml(was, now) {
    return AP.wordDiff(was, now).map((p) => (p.t === "same" ? esc(p.s) : `<${p.t}>${esc(p.s)}</${p.t}>`)).join("");
  }

  function editHtml(e, i) {
    const c = e.check, st = e.decision || "pending";
    const editing = S.editing && S.editing.id === e.id;
    const warned = c.warnings.length > 0;
    let note = "";
    if (!c.applies) note = `<p class="edit-note bad">${I("alert-circle", 14)}This passage isn't in your resume any more, so the edit can't be applied.</p>`;
    else if (e.blocked) note = `<p class="edit-note">${I("info", 14)}An accepted edit already changes this passage. Undo it to choose this one instead.</p>`;
    const btns = editing
      ? `<button class="btn primary sm" type="button" data-act="edit-save">${I("check", 14)}Save and accept</button><button class="btn ghost sm" type="button" data-act="edit-cancel">Cancel</button><span class="hint">Ctrl+Enter saves</span>`
      : st === "accepted"
        ? `<button class="btn ghost sm" type="button" data-act="undo">${I("undo", 14)}Undo</button><button class="btn ghost sm" type="button" data-act="edit">${I("edit", 14)}Edit</button>`
        : st === "rejected"
          ? `<button class="btn ghost sm" type="button" data-act="undo">${I("undo", 14)}Undo</button>`
          : `${c.applies && !e.blocked ? `<button class="btn ${warned ? "warn" : "ok"} sm" type="button" data-act="accept">${I("check", 14)}${warned ? "Accept anyway" : "Accept"}</button><button class="btn ghost sm" type="button" data-act="edit">${I("edit", 14)}Edit</button>` : ""}<button class="btn ghost sm" type="button" data-act="reject">${I("x", 14)}${c.applies && !e.blocked ? "Reject" : "Dismiss"}</button>`;
    const status = st === "accepted" ? `<span class="pill ok">${I("check", 12)}Accepted</span>` : st === "rejected" ? `<span class="pill">${I("x", 12)}Rejected</span>` : warned ? `<span class="pill warn">${I("alert", 12)}Check this</span>` : "";
    return `<div class="edit ${st}${warned ? " warned" : ""}${!c.applies ? " gone" : ""}" data-id="${esc(e.id)}" style="--i:${Math.min(i, 8)}">
      <div class="edit-h">${e.section ? `<span class="pill">${esc(e.section)}</span>` : ""}${e.quick ? `<span class="pill brand">${I("zap", 11)}No AI</span>` : ""}
        ${c.applies ? c.gained.map((t) => `<span class="pill ok plus">+ ${esc(t)}</span>`).join("") : ""}<span class="grow"></span>${status}</div>
      ${editing
        ? `<textarea class="edit-ta" data-act="edit-ta" aria-label="Your version of this edit" rows="3">${esc(S.editing.value)}</textarea>`
        : `<p class="diff">${diffHtml(c.was, AP.editText(e))}</p>`}
      ${e.reason && st !== "rejected" ? `<p class="why">${I(e.quick ? "zap" : "sparkle", 13)}<span>${esc(e.reason)}</span></p>` : ""}
      ${warned && st !== "rejected" ? `<ul class="warns">${c.warnings.map((w) => `<li>${I("alert", 13)}<span>${esc(w)}</span></li>`).join("")}</ul>` : ""}
      ${note}
      <div class="edit-a">${btns}</div>
    </div>`;
  }

  function editsCard(v) {
    const accepted = v.edits.filter((e) => e.decision === "accepted").length;
    const head = `<div class="card-h"><span class="ic ai">${I("wand", 19)}</span><div class="grow"><h2>Suggested edits${v.edits.length ? `<span class="pill${accepted ? " ok" : ""}">${accepted} of ${v.edits.length} accepted</span>` : ""}</h2>
      <p>Small changes that use the job's words for things you've really done. Accept, edit or reject each one.</p></div></div>`;
    if (!v.resume.trim()) {
      return `<div class="card te" style="--i:2">${head}<div class="callout info">${I("info", 16)}<span>ApplyPilot needs your resume as text to suggest edits. Paste it into <b>Resume text</b> in your profile${S.aiPdf ? `, or let ${N()} read your PDF there.` : "."}</span></div>
        <div class="actions" style="justify-content:flex-start"><button class="btn ghost" type="button" data-act="open-profile">${I("user", 15)}Open my profile</button></div></div>`;
    }
    const busy = S.busy === "tailor";
    const stale = v.draft && v.draft.base && v.draft.base !== AP.hash(v.resume);
    const clean = v.edits.filter((e) => !e.decision && e.check.applies && !e.check.warnings.length && !e.blocked).length;
    const ai = v.draft && v.draft.ai;
    const bar = `<div class="te-bar">
      <button class="btn ai" type="button" data-act="suggest"${S.busy ? " disabled" : ""}>${busy ? `<span class="spinner"></span>${N()} is writing edits…` : `${I("sparkle", 15)}${ai ? "Suggest new edits" : `Suggest edits with ${N()}`}`}</button>
      ${clean > 1 && !busy ? `<button class="btn ghost" type="button" data-act="accept-clean">${I("check", 15)}Accept the ${clean} without warnings</button>` : ""}
      ${v.edits.some((e) => e.decision) && !busy ? `<button class="btn ghost" type="button" data-act="reset">${I("undo", 15)}Start over</button>` : ""}
    </div>`;
    const list = busy
      ? `<div class="edit skel-edit">${skeleton(3)}</div><div class="edit skel-edit">${skeleton(2)}</div><p class="hint" role="status">${N()} is reading your resume and the job. This takes about half a minute.</p>`
      : v.edits.length
        ? v.edits.map(editHtml).join("")
        : `<div class="te-empty">${I("wand", 22)}<p>${v.before.some((k) => k.where !== "resume") ? `Ask ${N()} for edits that work the job's keywords into your resume, using only what's true.` : `Your resume already has every keyword ApplyPilot found. ${N()} can still sharpen the wording.`}</p></div>`;
    const skipped = v.draft && v.draft.skipped && v.draft.skipped.length && !busy
      ? `<details class="skipped"><summary>${I("info", 14)}${N()} left out ${plural(v.draft.skipped.length, "keyword")} it couldn't add honestly</summary><ul>${v.draft.skipped.map((s) => `<li><b>${esc(s.keyword)}</b> ${esc(s.reason)}</li>`).join("")}</ul></details>` : "";
    return `<div class="card te" style="--i:2">${head}
      ${stale ? `<div class="callout">${I("alert", 16)}<span>Your resume text changed after these edits were suggested. Some may not apply any more.</span></div>` : ""}
      ${bar}<div class="edits">${list}</div>${skipped}</div>`;
  }

  // The resume as text, with accepted edits highlighted and job keywords underlined.
  function paint(text, marks, kws) {
    const cuts = new Set([0, text.length]);
    const ranges = [];
    for (const k of kws) for (const [s, e] of AP.findKeyword(text, k)) { ranges.push([s, e, `kw-${AP.hash(k.term)}`]); cuts.add(s); cuts.add(e); }
    for (const m of marks) { cuts.add(m.start); cuts.add(m.end); }
    const pts = [...cuts].sort((a, b) => a - b);
    let out = "";
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const seg = esc(text.slice(a, b));
      const m = marks.find((x) => a >= x.start && b <= x.end);
      const k = ranges.find((x) => a >= x[0] && b <= x[1]);
      if (!m && !k) { out += seg; continue; }
      out += `<span class="${m ? "ed" : ""}${m && k ? " " : ""}${k ? "kw" : ""}"${k ? ` data-kw="${k[2]}"` : ""}${m ? ` data-ed="${esc(m.id)}" title="Your accepted edit. Click to see it."` : ""}>${seg}</span>`;
    }
    return out;
  }

  function previewCard(v) {
    if (!v.resume.trim()) return "";
    const tailored = S.view === "tailored";
    const text = tailored ? v.applied.text : v.resume;
    const kws = (tailored ? v.after : v.before).filter((k) => k.where === "resume");
    const n = v.applied.applied.length;
    const p = paper();
    return `<div class="card tp" style="--i:3">
      <div class="card-h"><span class="ic">${I("file-text", 19)}</span><div class="grow"><h2>Preview</h2><p>${tailored && n ? `${plural(n, "accepted edit")} highlighted. ` : ""}Underlined words are the job's keywords.</p></div>
        <div class="mini-seg" role="radiogroup" aria-label="Which version">
          <button type="button" role="radio" data-act="view" data-v="tailored" aria-checked="${tailored}">Tailored</button>
          <button type="button" role="radio" data-act="view" data-v="original" aria-checked="${!tailored}">Original</button></div></div>
      <div class="paper" id="paper" tabindex="0" aria-label="${tailored ? "Tailored" : "Original"} resume text">${paint(text, tailored ? v.applied.marks : [], kws)}</div>
      <div class="tp-bar">
        <label class="paper-size">${I("file", 14)}Paper <select data-act="paper" aria-label="Paper size"><option value="a4"${p === "a4" ? " selected" : ""}>A4</option><option value="letter"${p === "letter" ? " selected" : ""}>US Letter</option></select></label>
        <span class="grow"></span>
        <button class="btn ghost" type="button" data-act="copy">${I("copy", 15)}Copy text</button>
        <button class="btn ghost" type="button" data-act="pdf">${I("download", 15)}Download PDF</button>
        <button class="btn primary" type="button" data-act="save"${n ? "" : ` disabled title="Accept at least one edit first"`}>${I("file-check", 15)}Save for this job</button>
      </div>
      <p class="hint">The PDF is plain, one column and easy for application systems to read. Saved versions are attached to this job's forms instead of your main resume.</p>
    </div>`;
  }

  function versionsCard(v) {
    const list = S.tailor.versions;
    if (!list.length) return "";
    const cur = v ? v.key : S.job ? AP.jobKey(S.job) : "";
    return `<div class="card tv" style="--i:4">
      <div class="card-h"><span class="ic ok">${I("file-check", 19)}</span><div class="grow"><h2>Saved resumes<span class="pill">${list.length}</span></h2><p>When you apply to one of these jobs, ApplyPilot attaches its saved version. Switch one off to send your main resume.</p></div></div>
      <div class="vlist">${list.map((x) => {
        const j = x.job || {};
        return `<div class="ver${x.jobKey === cur ? " cur" : ""}" data-id="${esc(x.id)}">
          <span class="co sm" style="--h:${AP.hue(j.company || j.title)}">${esc(AP.initials(j.company || j.title || "?").slice(0, 1))}</span>
          <div class="vt"><b>${esc(j.title || "Untitled job")}</b><span>${esc([j.company, O.ago(x.at), x.score ? `match ${x.score.before}% → ${x.score.after}%` : ""].filter(Boolean).join(" · "))}</span></div>
          ${x.jobKey === cur ? `<span class="pill brand">This job</span>` : ""}
          <label class="switch" title="Attach it on this job's forms"><input type="checkbox" data-act="attach"${x.attach !== false ? " checked" : ""}><span class="track" aria-hidden="true"></span><em>Attach</em></label>
          <button class="icon-btn" type="button" data-act="v-pdf" title="Download PDF" aria-label="Download PDF">${I("download", 16)}</button>
          <button class="icon-btn" type="button" data-act="v-copy" title="Copy text" aria-label="Copy text">${I("copy", 16)}</button>
          <button class="icon-btn del" type="button" data-act="v-del" title="Delete" aria-label="Delete this version">${I("trash", 16)}</button>
        </div>`;
      }).join("")}</div></div>`;
  }

  function pasteCard() {
    const f = (k, o) => O.fieldHtml(k, "", { prefix: "tj", ...o });
    return `<div class="card tj paste" style="--i:0">
      <div class="card-h"><span class="ic">${I("clipboard", 19)}</span><div class="grow"><h2>${S.job ? "Use another job" : "Which job are you applying for?"}</h2>
        <p>Open a job on LinkedIn and ApplyPilot picks it up by itself. Or paste one here.</p></div></div>
      <div class="grid">
        ${f("title", { label: "Job title", req: true, ph: "e.g. Data Scientist" })}
        ${f("company", { label: "Company", ph: "e.g. Northwind Analytics" })}
        ${f("url", { label: "Link to the post", ph: "Optional", wide: true })}
        ${f("description", { label: "Job description", req: true, long: true, tall: true, wide: true, ph: "Paste the whole post: responsibilities, requirements, everything." })}
      </div>
      <div class="actions">${S.job ? `<button class="btn ghost" type="button" data-act="cancel-paste">Cancel</button>` : ""}<button class="btn primary" type="button" data-act="use-job">${I("arrow-right", 15)}Check this job</button></div>
    </div>`;
  }

  const idOf = (el) => { const c = el && el.closest && el.closest("[data-id]"); return c ? c.dataset.id : ""; };
  function render({ quiet = false } = {}) {
    const a = document.activeElement;
    const keep = a && body.contains(a) && a.dataset && a.dataset.act ? { act: a.dataset.act, id: idOf(a), v: a.dataset.v } : null;
    const v = S.job && !S.pasting ? derive() : null;
    S.v = v;
    const html = v ? jobCard(v) + keywordsCard(v) + editsCard(v) + previewCard(v) + versionsCard(v) : pasteCard() + versionsCard(null);
    body.classList.toggle("quiet", quiet);
    if (quiet) AP.flip(body, () => { body.innerHTML = html; }, ".chip[data-id], .edit[data-id], .ver[data-id]");
    else body.innerHTML = html;
    if (v) afterRender(v);
    if (keep) restoreFocus(keep);
    const ta = $(".edit-ta", body);
    if (ta) autosize(ta);
  }

  function tween(el, from, to) {
    if (!el) return;
    if (from === to || AP.reducedMotion()) { el.textContent = `${to}%`; return; }
    const t0 = performance.now(), ms = 850;
    el.textContent = `${from}%`;
    const step = (t) => {
      const k = Math.min(1, (t - t0) / ms);
      el.textContent = `${Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3)))}%`;
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  function afterRender(v) {
    const ring = $(".score-ring .val", body);
    if (ring) {
      const from = S.lastScore == null ? 0 : S.lastScore, to = v.scoreAfter;
      ring.style.strokeDashoffset = String(100 - from);
      ring.getBoundingClientRect();
      requestAnimationFrame(() => requestAnimationFrame(() => { ring.style.strokeDashoffset = String(100 - to); }));
      tween($("#scoreN", body), from, to);
      S.lastScore = to;
    }
    // Keywords your edits just added get a little pop.
    const now = new Set($$(".chip.added", body).map((c) => c.dataset.term));
    for (const c of $$(".chip.added", body)) if (!S.added.has(c.dataset.term)) AP.play(c, "pop");
    S.added = now;
  }
  function restoreFocus(k) {
    let el = $$(`[data-act="${k.act}"]`, body).find((x) => idOf(x) === k.id && (k.v == null || x.dataset.v === k.v));
    if (!el && k.id) {
      const card = $$("[data-id]", body).find((x) => x.dataset.id === k.id);
      el = card && card.querySelector("textarea, button:not(:disabled)");
    }
    if (el) el.focus({ preventScroll: true });
  }
  function autosize(ta) {
    ta.style.height = "auto";
    ta.style.height = `${ta.scrollHeight + 3}px`;
  }
  const findEdit = (id) => (S.v ? S.v.edits.find((e) => e.id === id) : null);
  const cardOf = (id) => $$(".edit[data-id]", body).find((x) => x.dataset.id === id);

  // ---- AI helper --------------------------------------------------------------------------
  async function ask(type, payload) {
    const res = await chrome.runtime.sendMessage({ type, ...payload }).catch((e) => ({ ok: false, error: String((e && e.message) || e) }));
    if (!res || !res.ok) throw new Error(res ? res.error : "ApplyPilot's background worker didn't answer.");
    return res;
  }
  function noKey() {
    AP.toast("Set up an AI helper in Settings first. Google Gemini and Groq have free tiers.", {
      tone: "warn",
      action: { label: "Open Settings", icon: "key", onClick: () => { O.showTab("settings"); setTimeout(() => { const k = $("#apiKey"); if (k) k.focus(); }, 60); } },
    });
  }
  async function readJob() {
    const res = await ask("AP_AI_JOB", { job: S.job });
    await AP.saveJobInfo(S.job, { source: "ai", summary: res.summary, keywords: res.keywords });
    S.aiInfo = await AP.loadJobInfo(S.job);
    return res;
  }
  async function summarize() {
    if (!S.hasKey) return noKey();
    S.busy = "job";
    render({ quiet: true });
    try {
      const res = await readJob();
      AP.toast(`${S.aiName} read the job and found ${plural(res.keywords.length, "keyword")}.`, { tone: "success" });
    } catch (e) {
      AP.toast(`${S.aiName} couldn't read the job: ${e.message}`, { tone: "error" });
    } finally {
      S.busy = "";
      render({ quiet: true });
    }
  }
  async function suggest() {
    if (!S.hasKey) return noKey();
    const v = derive();
    const decided = v.draft ? v.draft.edits.filter((e) => e.decision && !e.quick).length : 0;
    if (decided && !(await O.confirm({ title: "Get new suggestions?", body: `You've decided on ${plural(decided, "suggested edit")}. New suggestions replace them. The no-AI skills edit stays as it is.`, ok: "Get new suggestions", icon: "refresh" }))) return;
    S.busy = "tailor";
    S.editing = null;
    render({ quiet: true });
    try {
      if (!S.aiInfo) await readJob(); // better keywords first
      const w = derive();
      const res = await ask("AP_AI_TAILOR", {
        job: S.job, resumeText: w.resume,
        keywords: w.before.map(({ term, variants, importance, where }) => ({ term, variants, importance, where })),
      });
      const quick = w.edits.find((e) => e.quick && e.decision);
      await saveDraft((d) => {
        d.edits = [...(quick ? [strip(quick)] : []), ...res.edits];
        d.skipped = res.skipped || [];
        d.base = AP.hash(w.resume);
        d.ai = true;
      });
      const n = res.edits.length;
      AP.toast(n ? `${S.aiName} suggested ${plural(n, "edit")}. Accept the ones that are true and useful.` : `${S.aiName} found nothing it could change honestly.`, { tone: n ? "success" : "info" });
    } catch (e) {
      AP.toast(`${S.aiName} couldn't suggest edits: ${e.message}`, { tone: "error" });
    } finally {
      S.busy = "";
      render({ quiet: true });
      const first = $(".edit.pending", body);
      if (first) first.scrollIntoView({ behavior: smooth(), block: "nearest" });
    }
  }

  // ---- Your choices -------------------------------------------------------------------
  async function decide(id, decision, final) {
    const v = derive();
    const e = v.edits.find((x) => x.id === id);
    if (!e) return;
    if (decision === "accepted") {
      if (!e.check.applies) { AP.toast("That passage isn't in your resume any more.", { tone: "warn" }); return; }
      if (e.blocked) { AP.toast("Another accepted edit changes the same passage. Undo that one first.", { tone: "warn" }); return; }
    }
    await saveDraft((d) => {
      let x = d.edits.find((y) => y.id === id);
      if (!x) { x = strip(e); delete x.decision; delete x.final; d.edits.unshift(x); }
      if (decision) x.decision = decision; else delete x.decision;
      if (final !== undefined) { if (final === x.replacement) delete x.final; else x.final = final; }
    });
    S.editing = null;
    render({ quiet: true });
    const card = cardOf(id);
    if (card && decision === "accepted") AP.glow(card, "ok");
  }
  async function acceptClean() {
    const v = derive();
    const acc = v.edits.filter((e) => e.decision === "accepted");
    const pick = [];
    for (const e of v.edits) {
      if (e.decision || !e.check.applies || e.check.warnings.length || e.blocked) continue;
      if (acc.some((o) => AP.editsOverlap(v.resume, e, o))) continue;
      acc.push(e);
      pick.push(e);
    }
    if (!pick.length) return;
    await saveDraft((d) => {
      for (const e of pick) {
        let x = d.edits.find((y) => y.id === e.id);
        if (!x) { x = strip(e); d.edits.unshift(x); }
        x.decision = "accepted";
      }
    });
    render({ quiet: true });
    AP.toast(`Accepted ${plural(pick.length, "edit")}. The ones with warnings still need you.`, { tone: "success" });
  }
  async function resetAll() {
    const prev = JSON.parse(JSON.stringify(S.tailor.drafts[AP.jobKey(S.job)] || null));
    await saveDraft((d) => { for (const x of d.edits) { delete x.decision; delete x.final; } });
    render({ quiet: true });
    AP.toast("Cleared your choices for this job.", {
      tone: "info",
      action: { label: "Undo", icon: "undo", onClick: async () => { if (prev) { await saveDraft((d) => Object.assign(d, prev)); render({ quiet: true }); } } },
    });
  }

  async function saveVersion(btn) {
    const v = derive();
    if (!v.applied.applied.length) return;
    const text = v.applied.text;
    const version = {
      id: `v${Date.now().toString(36)}`, jobKey: v.key, job: slimJob(S.job), name: fileName(), text,
      pdf: btoa(AP.resumePdf(text, { title: fullName() ? `${fullName()} – Resume` : "Resume", paper: paper() })),
      paper: paper(), at: Date.now(), attach: true, edits: v.applied.applied.length,
      score: { before: v.scoreBefore, after: v.scoreAfter },
    };
    await saveTailor((t) => {
      for (const x of t.versions) if (x.jobKey === version.jobKey) x.attach = false; // one attached version per job
      t.versions.unshift(version);
      t.versions = t.versions.slice(0, 30);
    });
    render({ quiet: true });
    const r = btn && btn.getBoundingClientRect();
    AP.confetti(null, r ? { x: r.left + r.width / 2, y: r.top } : undefined);
    AP.toast("Saved. ApplyPilot attaches it when you apply to this job.", { tone: "success" });
    const row = $(".ver", body);
    if (row) AP.glow(row, "ok");
  }
  async function setAttach(id, on) {
    await saveTailor((t) => {
      const x = t.versions.find((y) => y.id === id);
      if (!x) return;
      if (on) for (const y of t.versions) if (y.jobKey === x.jobKey) y.attach = false;
      x.attach = on;
    });
    render({ quiet: true });
    AP.toast(on ? "This version will be attached on that job's forms." : "Your main resume will be attached instead.", { tone: "info" });
  }
  async function deleteVersion(id) {
    const at = S.tailor.versions.findIndex((x) => x.id === id);
    if (at < 0) return;
    const item = S.tailor.versions[at];
    const row = $$(".ver", body).find((x) => x.dataset.id === id);
    if (row) { row.classList.add("leaving"); await new Promise((r) => setTimeout(r, 260)); }
    await saveTailor((t) => { t.versions = t.versions.filter((x) => x.id !== id); });
    render({ quiet: true });
    AP.toast("Saved resume deleted.", {
      tone: "info",
      action: { label: "Undo", icon: "undo", onClick: async () => { await saveTailor((t) => { if (!t.versions.some((x) => x.id === id)) t.versions.splice(Math.min(at, t.versions.length), 0, item); }); render({ quiet: true }); } },
    });
  }

  async function useJob() {
    const card = $(".tj.paste", body);
    const val = (k) => (($(`[name="${k}"]`, card) || {}).value || "").trim();
    const title = val("title"), desc = val("description");
    const fT = $('.field[data-k="title"]', card), fD = $('.field[data-k="description"]', card);
    O.setFieldState(fT, title ? "" : "Required.");
    O.setFieldState(fD, desc.length >= 80 ? "" : desc ? "That's very short. Paste the whole job post." : "Required.");
    if (!title || desc.length < 80) {
      AP.play(card, "shake");
      const bad = $(".field.bad input, .field.bad textarea", card);
      if (bad) bad.focus();
      return;
    }
    let url = val("url");
    if (url && !/^https?:\/\//i.test(url)) url = `https://${url}`;
    const job = { id: "", title, company: val("company"), location: "", description: desc.slice(0, 15000), url, source: "pasted", capturedAt: Date.now() };
    S.job = job;
    S.pasting = false;
    S.lastScore = null;
    S.editing = null;
    S.view = "tailored";
    S.aiInfo = await AP.loadJobInfo(job);
    await AP.set({ activeJob: job });
    render();
    body.scrollIntoView({ behavior: smooth(), block: "start" });
    AP.toast("Job saved. Here's how your resume matches it.", { tone: "success" });
  }

  function showKeyword(chipEl) {
    const id = chipEl.dataset.id, term = chipEl.dataset.term;
    if (chipEl.classList.contains("resume")) {
      if (S.view !== "tailored" && chipEl.classList.contains("added")) { S.view = "tailored"; render({ quiet: true }); }
      const spans = $$(".paper .kw", body).filter((x) => x.dataset.kw === id);
      if (!spans.length) return;
      spans[0].scrollIntoView({ behavior: smooth(), block: "center" });
      spans.forEach((x) => AP.play(x, "hit"));
      return;
    }
    if (chipEl.classList.contains("profile")) {
      const e = S.v && S.v.edits.find((x) => x.check.gained.some((g) => g.toLowerCase() === term.toLowerCase()) && x.decision !== "rejected");
      const card = e && cardOf(e.id);
      if (card) { card.scrollIntoView({ behavior: smooth(), block: "center" }); AP.glow(card, "ai"); return; }
      AP.toast(`No suggested edit adds “${term}” yet. Ask ${S.aiName} for edits.`, { tone: "info" });
      return;
    }
    AP.toast(`“${term}” isn't in your profile. If you really have it, add it to your profile, then come back.`, { tone: "info" });
  }

  // ---- Events -----------------------------------------------------------------------------
  body.addEventListener("click", async (e) => {
    const ed = e.target.closest(".paper .ed");
    if (ed) {
      const card = cardOf(ed.dataset.ed);
      if (card) { card.scrollIntoView({ behavior: smooth(), block: "center" }); AP.glow(card, "ok"); }
      return;
    }
    const b = e.target.closest("[data-act]");
    if (!b || b.disabled || b.matches("select, input")) return;
    const act = b.dataset.act, id = idOf(b);
    const cur = () => (S.v ? (S.view === "tailored" ? S.v.applied.text : S.v.resume) : "");
    const ver = () => S.tailor.versions.find((x) => x.id === id);
    switch (act) {
      case "change-job":
        S.pasting = true;
        render();
        setTimeout(() => { const t = $("#tj-title", body); if (t) t.focus(); }, 60);
        break;
      case "cancel-paste": S.pasting = false; render(); break;
      case "use-job": await useJob(); break;
      case "summarize": await summarize(); break;
      case "suggest": await suggest(); break;
      case "accept": await decide(id, "accepted"); break;
      case "reject": await decide(id, "rejected"); break;
      case "undo": await decide(id, null); break;
      case "edit": {
        const x = findEdit(id);
        if (!x) break;
        S.editing = { id, value: AP.editText(x) };
        render({ quiet: true });
        const ta = $(".edit-ta", body);
        if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
        break;
      }
      case "edit-cancel": S.editing = null; render({ quiet: true }); break;
      case "edit-save": {
        const val = String((S.editing && S.editing.value) || "").trim();
        if (!val) { AP.toast("The edit can't be empty. Reject it instead.", { tone: "warn" }); break; }
        await decide(id, "accepted", val);
        break;
      }
      case "accept-clean": await acceptClean(); break;
      case "reset": await resetAll(); break;
      case "kw": showKeyword(b); break;
      case "view": if (S.view !== b.dataset.v) { S.view = b.dataset.v; render({ quiet: true }); } break;
      case "copy": await copy(cur()); break;
      case "pdf": saveBlob(pdfBlob(cur()), fileName()); AP.toast(`Downloaded ${fileName()}.`, { tone: "success" }); break;
      case "save": await saveVersion(b); break;
      case "v-pdf": { const x = ver(); if (x) saveBlob(b64Blob(x.pdf), x.name || fileName()); break; }
      case "v-copy": { const x = ver(); if (x) await copy(x.text); break; }
      case "v-del": await deleteVersion(id); break;
      case "open-profile":
        O.showTab("profile");
        setTimeout(() => O.flashField("resumeText", true), 80);
        break;
      default: break;
    }
  });
  body.addEventListener("change", async (e) => {
    const t = e.target;
    if (t.dataset.act === "paper") {
      await saveTailor((x) => { x.paper = t.value; });
      AP.toast(`PDFs will use ${t.value === "letter" ? "US Letter" : "A4"} paper.`, { tone: "info" });
    }
    if (t.dataset.act === "attach") await setAttach(idOf(t), t.checked);
  });
  body.addEventListener("input", (e) => {
    if (e.target.matches(".edit-ta") && S.editing) { S.editing.value = e.target.value; autosize(e.target); }
    const f = e.target.closest(".tj.paste .field.bad");
    if (f && e.target.value.trim()) O.setFieldState(f, "");
  });
  body.addEventListener("keydown", (e) => {
    if (!e.target.matches(".edit-ta")) return;
    if (e.key === "Escape") { e.preventDefault(); S.editing = null; render({ quiet: true }); }
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); const b = $('[data-act="edit-save"]', body); if (b) b.click(); }
  });

  // ---- Showing the section ------------------------------------------------------------
  // external: the job changed in another tab (for example LinkedIn captured a new one).
  async function show({ external = false } = {}) {
    const before = jobSig(S.job);
    if (external && S.pasting) { await load(); return; }
    await load();
    const after = jobSig(S.job);
    if (external && before === after) return; // our own change
    if (before !== after) { S.editing = null; S.lastScore = null; S.pasting = false; S.view = "tailored"; S.added = new Set(); }
    render({ quiet: before === after });
    if (external && S.job) AP.toast(`New job picked up: ${S.job.title}`, { tone: "info" });
  }

  window.APTailor = { show, _state: S };
})();
