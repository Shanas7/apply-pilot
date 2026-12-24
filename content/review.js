// Review panel + submit gate.
// Until you approve, clicks on the site's Submit button are blocked. Approving does
// NOT submit: it only unlocks the button so you can click it yourself.
(function () {
  const AP = globalThis.AP;
  if (AP.__review) return;
  AP.__review = true;

  let host, shadow, entries = [], ctx = {}, extra = {}, approved = false, open = false;
  // Easy Apply: answers from earlier steps of the pop-up, and the current step number.
  let history = [], stepNo = 1;
  // Assistant chat: kept while this application is open (across Easy Apply steps), never saved.
  let chatLog = [], chatField = null, chatBusy = false;
  // Job tab: the job's keywords checked against the resume this form will get.
  let jobState = null, jobBusy = false, jobToken = 0, ringShown = null;
  // Panel state that only changes how things look.
  let filter = "all", enterUntil = 0, seen = new Set(), openDetails = new Set(), lastTicked = null, shownMsgs = 0, hoverId = null;
  const snapshot = (list) => list.map((e) => ({ q: e.label, a: AP.currentValue(e), source: e.userEdited ? "you" : e.source, ruleKey: e.ruleKey, kind: e.kind, userEdited: e.userEdited }));
  const ticks = new Set();
  const COLORS = { ok: "#10b981", warn: "#f59e0b", bad: "#ef4444", info: "#3b82f6" };
  const SENSITIVE = /password|ssn|social security|passport|aadhaar|bank|account number|date of birth|\bdob\b|signature/i;

  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const aiName = () => esc(ctx.aiName || "The AI helper"); // the service chosen in Settings
  const I = (name, size, cls) => AP.icon(name, size, cls);
  const $ = (s) => shadow && shadow.querySelector(s);

  function needsTick(e) {
    return e.stakes === "high" || e.source === "ai" || (e.source === "memory" && e.warnings.length) || e.confidence === "low" || e.confidence === "medium";
  }

  // Compare against what you told other employers before.
  function consistency(e, val) {
    if (!val || !ctx.ledger || e.kind === "file") return null;
    for (let i = ctx.ledger.length - 1; i >= 0; i--) {
      const app = ctx.ledger[i];
      const prev = app.answers.find((a) => (e.ruleKey && a.ruleKey === e.ruleKey && e.stakes === "high") || AP.similarity(a.q, e.label) >= 0.85);
      if (prev && prev.a && AP.norm(prev.a) !== AP.norm(val) && e.kind !== "textarea") {
        return `Different from what you told ${app.job.company || "another employer"} on ${new Date(app.at).toLocaleDateString()}: “${String(prev.a).slice(0, 60)}”`;
      }
    }
    return null;
  }

  function status(e) {
    const val = AP.currentValue(e);
    e.live = val;
    if (e.userEdited) return "ok";
    if (!val && e.required) return "bad";
    if (!val) return e.stakes === "human" ? "bad" : "info";
    if (needsTick(e) && !ticks.has(e.id)) return "warn";
    return "ok";
  }

  function outline() {
    for (const e of entries) {
      const t = e.kind === "radio" || e.kind === "checkgroup" ? e.els[0].closest("fieldset") || e.els[0].parentElement : e.els[0];
      if (!t) continue;
      if (t.__apOutline === undefined) t.__apOutline = t.style.outline;
      t.style.outline = open ? `2px solid ${COLORS[status(e)]}` : t.__apOutline;
      t.style.outlineOffset = open ? "2px" : "";
    }
  }

  function blockers() {
    const b = [];
    for (const e of entries) {
      const s = status(e);
      if (s === "bad" && e.required) b.push(e);
      else if (s === "warn") b.push(e);
    }
    return b;
  }

  function duplicateOf() {
    const j = ctx.job;
    if (!j || !ctx.ledger) return null;
    const ck = AP.companyKey(j.company);
    return ctx.ledger.find((a) => ck && AP.companyKey(a.job.company) === ck && AP.similarity(a.job.title, j.title) >= 0.6);
  }

  const SRC = { profile: "Profile", memory: "Memory", ai: "AI", site: "Pre-filled by site", none: "Empty", you: "You" };
  const SRC_I = { profile: "user", memory: "book", ai: "sparkle", site: "globe", you: "edit" };
  const STATUS_I = { bad: "alert-circle", warn: "eye", info: "minus-circle", ok: "check-circle" };
  const STATUS_T = { bad: "Needs you", warn: "Check this answer", info: "Optional, empty", ok: "Done" };
  const GLOW_TONE = { bad: "bad", warn: "warn", info: "fill", ok: "ok" };

  function rowHtml(e, s, i) {
    const inc = consistency(e, e.live);
    const warns = [...e.warnings, ...(inc ? [inc] : [])];
    const src = e.userEdited ? "you" : e.source;
    const ticked = ticks.has(e.id);
    const canTick = needsTick(e) && e.live && !e.userEdited;
    return `<div class="row ${s}" data-id="${e.id}" style="--i:${Math.min(i, 12)}">
      <div class="top"><span class="st" title="${STATUS_T[s]}">${I(STATUS_I[s], 16)}</span>
        <div class="qw"><span class="q">${esc(e.label || "(unlabelled field)")}${e.required ? "<em> *</em>" : ""}</span>
        <span class="chips"><span class="chip src-${src}">${SRC_I[src] ? I(SRC_I[src], 11) : ""}${SRC[src] || esc(src)}</span>${e.stakes === "high" ? `<span class="chip hs">${I("shield", 11)}High stakes</span>` : ""}${e.stakes === "human" ? `<span class="chip hs">${I("user", 11)}You answer</span>` : ""}${e.kind === "file" && e.live && e.source === "profile" && ctx.resume && ctx.resume.tailored ? `<span class="chip tl">${I("wand", 11)}Tailored for this job</span>` : ""}</span></div></div>
      <div class="val">${e.live ? esc(String(e.live).slice(0, 400)) : `<span class="empty">${e.stakes === "human" ? "ApplyPilot never answers this kind of question for you." : "Empty"}</span>`}</div>
      ${warns.map((w) => `<div class="w">${I("alert", 14)}<span>${esc(w)}</span></div>`).join("")}
      ${e.evidence && e.evidence.length ? `<details class="ev" data-k="ev-${e.id}"${openDetails.has(`ev-${e.id}`) ? " open" : ""}><summary>${I("chevron-right", 13, "chev")}Evidence from your profile</summary>${e.evidence.map((q) => `<div>“${esc(q)}”</div>`).join("")}</details>` : ""}
      <div class="act"><button class="btn-s go" data-fk="go:${e.id}">${I("target", 13)}Go to field</button>
        ${e.stakes !== "human" && e.kind !== "file" && e.kind !== "checkbox" ? `<button class="btn-s ask" data-fk="ask:${e.id}">${I("sparkle", 13)}Ask AI</button>` : ""}
        ${canTick ? `<button class="btn-s tick${lastTicked === e.id ? " popped" : ""}" data-fk="tick:${e.id}" aria-pressed="${ticked}"><span class="box">${ticked ? I("check", 11) : ""}</span>Looks right</button>` : ""}</div>
    </div>`;
  }

  function render() {
    if (!shadow) return;
    const p = $(".panel");
    const j = ctx.job;
    const dup = duplicateOf();
    const order = { bad: 0, warn: 1, info: 2, ok: 3 };
    const rows = entries.map((e) => ({ e, s: status(e) })).sort((a, b) => order[a.s] - order[b.s]);
    const blk = blockers();
    const counts = rows.reduce((m, r) => ((m[r.s] = (m[r.s] || 0) + 1), m), {});
    const waiting = ctx.aiPending && !extra.aiDone && !extra.aiError;

    // Keep focus, open <details> and scroll position across the re-render.
    const fk = shadow.activeElement && shadow.activeElement.dataset ? shadow.activeElement.dataset.fk : null;
    for (const d of shadow.querySelectorAll("details[data-k]")) d.open ? openDetails.add(d.dataset.k) : openDetails.delete(d.dataset.k);

    // Who, which job, and anything you should know first.
    const banners = [];
    const B = (key, tone, icon, html) => banners.push(`<div class="banner ${tone}${seen.has(key) ? "" : " new"}" data-b="${key}">${I(icon, 16)}<div>${html}</div></div>`);
    if (approved) B("approved", "ok", "unlock", "<b>Submit is unlocked.</b> Click the site's own Submit button when you're ready. ApplyPilot will not click it for you.");
    if (ctx.easyApply) B(`easy-${stepNo}`, "info", "layers", `<b>LinkedIn Easy Apply · step ${stepNo}.</b> ${finalStep() ? "Last step: approve here, then click LinkedIn's Submit yourself." : "Check this step, then click LinkedIn's Next. The next step fills automatically."}`);
    if (j && j.mismatch) B("mismatch", "warn", "alert", `The captured job (${esc(j.company)}) is not mentioned on this page. Check that you are applying to the right job.`);
    const chk = !approved && jobState && jobState.check;
    if (chk && (chk.verdict === "skip" || chk.verdict === "maybe")) {
      const why = chk.reasons.filter((r) => r.level !== "good").slice(0, 2).map((r) => esc(r.title)).join(" · ");
      B(`check-${chk.verdict}`, chk.verdict === "skip" ? "bad" : "warn", chk.verdict === "skip" ? "x-circle" : "alert", `<b>Should I apply? ${esc(chk.title)}.</b> ${why}. <button class="lnk why" data-fk="why">See why</button>`);
    }
    if (dup) B("dup", "warn", "copy", `You already applied to ${esc(dup.job.company)} for “${esc(dup.job.title)}” on ${new Date(dup.at).toLocaleDateString()}.`);
    if (extra.aiError) B("aierr", "bad", "alert-circle", `AI answers failed: ${esc(extra.aiError)}`);
    if (waiting) B("pending", "ai twinkle", "sparkle", `${aiName()} is writing ${ctx.aiPending} answer(s) from your profile…<span class="dots"><i></i><i></i><i></i></span>`);
    const who = ctx.person ? `<div class="who"><span class="av" style="--h:${AP.hue(ctx.person.name)}">${esc(AP.initials(ctx.person.name))}</span><span class="lbl">Applying as</span>
      <select class="person" data-fk="person" aria-label="Who is applying">${(extra.people || [ctx.person]).map((pp) => `<option value="${esc(pp.id)}" ${pp.id === ctx.person.id ? "selected" : ""}>${esc(pp.name)}</option>`).join("")}</select></div>` : "";
    const job = j
      ? `<div class="job"><span class="co" style="--h:${AP.hue(j.company || j.title)}">${esc(AP.initials(j.company || j.title).slice(0, 1))}</span><div class="jt"><b>${esc(j.title)}</b><small>${j.company ? `${esc(j.company)} · ` : ""}answers tailored to this job, ${j.source === "linkedin" ? "captured from LinkedIn" : "read from this page"}</small></div>${pillHtml()}</div>`
      : `<div class="job none">${I("info", 16)}<span>No job post found. Open the job on LinkedIn first, or select its description and right-click → “Use as job description”.</span></div>`;
    $(".top-info").innerHTML = who + job + banners.join("");
    for (const b of shadow.querySelectorAll(".banner[data-b]")) seen.add(b.dataset.b);

    // Progress and filters.
    const total = rows.length, left = blk.length;
    $(".prog-t b").textContent = !total ? "No fields found" : left ? `${left} left to check` : "Everything checked";
    $(".prog-t span").textContent = total ? `${total - left} of ${total} ready` : "";
    $(".bar i").style.transform = `scaleX(${total ? (total - left) / total : 1})`;
    $(".bar").classList.toggle("done", !left);
    if (filter !== "all" && !counts[filter]) filter = "all";
    const F = [["all", "All", total], ["bad", "Need you", counts.bad || 0], ["warn", "To check", counts.warn || 0], ["info", "Optional", counts.info || 0], ["ok", "Done", counts.ok || 0]];
    $(".filters").innerHTML = F.filter(([k, , n]) => k === "all" || n).map(([k, l, n]) => `<button class="f f-${k}" data-f="${k}" data-fk="f:${k}" aria-pressed="${filter === k}"><span class="d"></span>${l}<b>${n}</b></button>`).join("");

    $(".fitbox").innerHTML = extra.fit ? `<details class="fit" data-k="fit"${openDetails.has("fit") ? " open" : ""}><summary>${I("target", 15)}<span class="grow">Fit check against the job post</span><span class="chip src-you">${extra.fit.strengths.length} backed</span>${extra.fit.gaps.length ? `<span class="chip hs">${extra.fit.gaps.length} gap${extra.fit.gaps.length === 1 ? "" : "s"}</span>` : ""}${I("chevron-down", 15, "chev")}</summary>
      <div class="fit-in"><b>Backed by your profile</b><ul>${extra.fit.strengths.map((s) => `<li>${esc(s)}</li>`).join("")}</ul>
      <b>Gaps: requirements your profile doesn't show</b> <span class="muted">(don't claim these)</span><ul>${extra.fit.gaps.map((s) => `<li>${esc(s)}</li>`).join("")}</ul></div></details>` : "";

    // The rows glide to their new places when their status changes.
    const list = $(".list");
    const shown = rows.filter(({ s }) => filter === "all" || s === filter);
    const html = shown.map(({ e, s }, i) => rowHtml(e, s, i)).join("") || `<div class="none">${I("check-circle", 22)}<span>Nothing here.</span></div>`;
    // Rows slide in for a moment after the panel opens (or a new Easy Apply step starts), then glide (FLIP) on later changes.
    const entering = Date.now() < enterUntil;
    list.classList.toggle("enter", entering);
    if (entering) list.innerHTML = html;
    else AP.flip(list, () => { list.innerHTML = html; }, ".row");
    lastTicked = null;
    if (fk) { const el = shadow.querySelector(`[data-fk="${fk}"]`); if (el) el.focus({ preventScroll: true }); }

    // LinkedIn centres Easy Apply with its Next/Submit buttons at bottom-right: stay on the left, out of their way.
    p.classList.toggle("left", !!ctx.easyApply);
    $(".sub").textContent = approved ? "Submit unlocked" : ctx.easyApply ? `Easy Apply · step ${stepNo}` : "Review before you submit";
    const badge = $(".review-tab .badge");
    badge.classList.toggle("zero", !left);
    badge.innerHTML = left ? String(left) : I("check", 11);
    $(".fab .fb").innerHTML = left ? String(left) : I("check", 12);

    const btn = $(".approve");
    let state, label;
    if (ctx.easyApply && !finalStep()) {
      // Middle steps: nothing to approve, but LinkedIn's Next stays blocked until this step is checked.
      btn.disabled = true;
      if (waiting) { state = "wait"; label = `<span class="spin-i"></span>Waiting for ${aiName()}…`; }
      else if (left) { state = "lock"; label = `${I("lock", 16)}${left} left to check before Next`; }
      else { state = "step-ok"; label = `${I("check-circle", 16)}Step checked ✓ Click Next in LinkedIn`; }
    } else {
      btn.disabled = approved || left > 0 || !!waiting;
      if (approved) { state = "done"; label = `${I("unlock", 16)}Unlocked ✓`; }
      else if (waiting) { state = "wait"; label = `<span class="spin-i"></span>Waiting for ${aiName()}…`; }
      else if (left) { state = "lock"; label = `${I("lock", 16)}Approve (${left} left to review)`; }
      else { state = "ready"; label = `${I("shield-check", 16)}Approve & unlock Submit`; }
    }
    if (btn._label !== label) {
      const was = btn.dataset.state;
      btn._label = label;
      btn.innerHTML = label;
      btn.className = `approve ${state}`;
      btn.dataset.state = state;
      if (was && was !== state && (state === "ready" || state === "step-ok" || state === "done")) AP.play(btn, "pop");
    }
    outline();
  }

  function css() {
    return `
    :host{all:initial;
      --bg:#ffffff;--surface:#f6f7fb;--surface-2:#eceff6;--ink:#0f172a;--ink-2:#334155;--muted:#64748b;--line:#e3e7f0;
      --brand:#4f46e5;--brand-ink:#4338ca;--brand-soft:#eef0ff;--ai:#7c3aed;--ai-ink:#6d28d9;--ai-soft:#f4efff;
      --ok:#10b981;--ok-ink:#047857;--ok-soft:#e7f8f1;--warn:#f59e0b;--warn-ink:#b45309;--warn-soft:#fff6e3;
      --bad:#ef4444;--bad-ink:#b91c1c;--bad-soft:#fdecec;--info:#3b82f6;--info-ink:#1d4ed8;--info-soft:#eaf1fe;
      --grad:linear-gradient(135deg,#4f46e5,#7c3aed);--shadow:0 24px 60px rgba(15,23,42,.22),0 4px 14px rgba(15,23,42,.1);
      --ease:cubic-bezier(.2,.8,.2,1);--spring:cubic-bezier(.34,1.56,.64,1);
      --font:Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif}
    @media (prefers-color-scheme:dark){:host{--bg:#111827;--surface:#151d2e;--surface-2:#1e2840;--ink:#e8ebf2;--ink-2:#c5ccda;--muted:#8e98ab;--line:#263049;
      --brand:#818cf8;--brand-ink:#a5b4fc;--brand-soft:#1d2148;--ai:#a78bfa;--ai-ink:#c4b5fd;--ai-soft:#221a42;--ok-ink:#6ee7b7;--ok-soft:#0c2a21;
      --warn-ink:#fcd34d;--warn-soft:#2a210d;--bad-ink:#fca5a5;--bad-soft:#2c1416;--info-ink:#93c5fd;--info-soft:#13233f;--shadow:0 24px 60px rgba(0,0,0,.55),0 4px 14px rgba(0,0,0,.3)}}
    *{box-sizing:border-box}
    .i{flex:none;display:block}
    button{font-family:inherit}
    :focus-visible{outline:2px solid var(--brand);outline-offset:2px}

    .panel{position:fixed;top:12px;right:12px;bottom:12px;width:400px;max-width:calc(100vw - 24px);z-index:2147483647;display:flex;flex-direction:column;overflow:hidden;
      background:var(--bg);color:var(--ink);border:1px solid var(--line);border-radius:20px;box-shadow:var(--shadow);
      font:13px/1.5 var(--font);-webkit-font-smoothing:antialiased;animation:pin .55s var(--spring) both}
    .panel.left{left:12px;right:auto;width:360px;animation-name:pinL}
    .panel.in{animation:none}
    .panel.in.flash{animation:flashP .9s var(--ease)}
    .panel.out{animation:pout .24s ease-in both!important}
    .panel.left.out{animation-name:poutL!important}
    .panel.min{display:none}
    @keyframes pin{from{opacity:0;transform:translateX(44px) scale(.97)}}
    @keyframes pinL{from{opacity:0;transform:translateX(-44px) scale(.97)}}
    @keyframes pout{to{opacity:0;transform:translateX(34px) scale(.97)}}
    @keyframes poutL{to{opacity:0;transform:translateX(-34px) scale(.97)}}
    @keyframes flashP{0%,100%{box-shadow:var(--shadow)}15%{transform:translateX(-8px);box-shadow:var(--shadow),0 0 0 5px rgba(239,68,68,.55)}30%{transform:translateX(7px)}45%{transform:translateX(-4px)}60%{transform:translateX(2px)}75%{transform:none;box-shadow:var(--shadow),0 0 0 4px rgba(239,68,68,.3)}}
    @keyframes pop{40%{transform:scale(1.06)}}
    @keyframes spin{to{transform:rotate(360deg)}}

    .head{position:relative;display:flex;align-items:center;gap:10px;padding:12px 10px 12px 14px;background:var(--grad);color:#fff;overflow:hidden}
    .head::after{content:"";position:absolute;inset:0;background:radial-gradient(120% 160% at 100% 0%,rgba(255,255,255,.25),transparent 55%);pointer-events:none}
    .logo{display:grid;place-items:center;width:32px;height:32px;border-radius:10px;background:rgba(255,255,255,.18);flex:none}
    .ttl{flex:1;min-width:0;line-height:1.25}
    .ttl b{display:block;font-size:14px;letter-spacing:-.01em}
    .ttl small{display:block;font-size:11.5px;opacity:.85;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .ib{position:relative;z-index:1;display:grid;place-items:center;width:30px;height:30px;border-radius:9px;border:0;background:transparent;color:#fff;cursor:pointer;transition:background .2s,transform .2s var(--spring)}
    .ib:hover{background:rgba(255,255,255,.2)}.ib:active{transform:scale(.88)}
    .ib.spinning .i{animation:spin .6s var(--ease)}

    [hidden]{display:none!important}
    .tabs{position:relative;display:grid;grid-template-columns:repeat(3,1fr);margin:10px 12px 0;padding:4px;border-radius:12px;background:var(--surface-2);flex:none}
    .tab-ink{position:absolute;top:4px;bottom:4px;left:4px;width:calc((100% - 8px) / 3);border-radius:9px;background:var(--bg);box-shadow:0 1px 3px rgba(15,23,42,.14),0 4px 10px rgba(15,23,42,.06);transition:transform .38s var(--spring)}
    .panel[data-view="job"] .tab-ink{transform:translateX(100%)}
    .panel[data-view="chat"] .tab-ink{transform:translateX(200%)}
    .tab{position:relative;z-index:1;display:flex;align-items:center;justify-content:center;gap:6px;height:32px;border:0;background:none;color:var(--muted);font-size:12.5px;font-weight:650;cursor:pointer;transition:color .2s}
    .tab[aria-selected="true"]{color:var(--ink)}
    .badge{display:inline-grid;place-items:center;min-width:18px;height:18px;padding:0 5px;border-radius:99px;background:var(--warn-soft);color:var(--warn-ink);font-size:10.5px;font-weight:800;transition:background .3s,color .3s}
    .badge.zero,.badge.m-hi{background:var(--ok-soft);color:var(--ok-ink)}
    .badge.m-mid{background:var(--warn-soft);color:var(--warn-ink)}.badge.m-lo{background:var(--bad-soft);color:var(--bad-ink)}

    .view{flex:1;min-height:0;display:flex;flex-direction:column;animation:viewIn .35s var(--ease)}
    @keyframes viewIn{from{opacity:0;transform:translateY(6px)}}
    .chat,.job-view{display:none}
    .panel.chatting .chat{display:flex}.panel.chatting .review-view{display:none}
    .panel[data-view="job"] .job-view{display:flex}.panel[data-view="job"] .review-view{display:none}
    .body{flex:1;overflow:auto;padding:12px 14px 16px;overscroll-behavior:contain}

    .who{display:flex;align-items:center;gap:8px;padding:6px 10px 6px 6px;margin-bottom:8px;border-radius:12px;background:var(--surface);border:1px solid var(--line)}
    .av{display:grid;place-items:center;width:26px;height:26px;border-radius:50%;flex:none;font-size:10.5px;font-weight:800;background:hsl(var(--h) 85% 92%);color:hsl(var(--h) 55% 30%)}
    .who .lbl{font-size:11.5px;color:var(--muted);white-space:nowrap}
    .who select{flex:1;min-width:0;appearance:none;-webkit-appearance:none;border:0;background:transparent;color:var(--ink);font:650 13px/1.3 var(--font);padding:2px 20px 2px 0;cursor:pointer;
      background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='%2364748b' stroke-width='2.4' stroke-linecap='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E");background-repeat:no-repeat;background-position:right center}
    .who select option{color:#0f172a;background:#fff}
    .job{display:flex;align-items:center;gap:10px;padding:10px;margin-bottom:8px;border-radius:14px;background:var(--surface);border:1px solid var(--line)}
    .job.none{align-items:flex-start;color:var(--muted);font-size:12.5px}
    .co{display:grid;place-items:center;width:36px;height:36px;border-radius:11px;flex:none;font-weight:800;font-size:15px;background:hsl(var(--h) 85% 93%);color:hsl(var(--h) 55% 32%)}
    @media (prefers-color-scheme:dark){.av,.co{background:hsl(var(--h) 40% 24%);color:hsl(var(--h) 85% 85%)}}
    .jt{min-width:0;line-height:1.35}.jt b{display:block}.jt small{display:block;color:var(--muted);font-size:11.5px}
    .banner{display:flex;gap:9px;align-items:flex-start;margin:0 0 8px;padding:9px 11px;border-radius:12px;font-size:12.5px;line-height:1.45}
    .banner .i{margin-top:1px}
    .banner.new{animation:bannerIn .45s var(--spring) both}
    @keyframes bannerIn{from{opacity:0;transform:translateY(-6px) scale(.97)}}
    .banner.ok{background:var(--ok-soft);color:var(--ok-ink)}.banner.warn{background:var(--warn-soft);color:var(--warn-ink)}
    .banner.bad{background:var(--bad-soft);color:var(--bad-ink)}.banner.info{background:var(--info-soft);color:var(--info-ink)}
    .banner.ai{background:var(--ai-soft);color:var(--ai-ink)}
    .twinkle .i{animation:twinkle 1.6s ease-in-out infinite}
    @keyframes twinkle{50%{transform:scale(1.2) rotate(15deg);opacity:.7}}
    .dots{display:inline-flex;gap:3px;margin-left:6px;vertical-align:middle}
    .dots i,.typing i{width:5px;height:5px;border-radius:50%;background:currentColor;animation:bounce 1.2s infinite}
    .dots i:nth-child(2),.typing i:nth-child(2){animation-delay:.15s}.dots i:nth-child(3),.typing i:nth-child(3){animation-delay:.3s}
    @keyframes bounce{0%,60%,100%{transform:translateY(0);opacity:.45}30%{transform:translateY(-4px);opacity:1}}

    .sum{position:sticky;top:-12px;z-index:3;margin:2px -14px 8px;padding:10px 14px 9px;background:color-mix(in srgb,var(--bg) 90%,transparent);backdrop-filter:blur(8px);border-bottom:1px solid transparent}
    .prog-t{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin-bottom:6px}
    .prog-t b{font-size:13px}.prog-t span{color:var(--muted);font-size:11.5px;font-weight:600;font-variant-numeric:tabular-nums}
    .bar{height:6px;border-radius:99px;background:var(--surface-2);overflow:hidden}
    .bar i{display:block;height:100%;border-radius:inherit;background:var(--grad);transform-origin:left;transform:scaleX(0);transition:transform .7s var(--ease)}
    .bar.done i{background:linear-gradient(90deg,#10b981,#34d399)}
    .filters{display:flex;flex-wrap:wrap;gap:5px;margin-top:9px}
    .f{flex:none;display:inline-flex;align-items:center;gap:5px;height:26px;padding:0 9px;border-radius:99px;border:1px solid var(--line);background:var(--bg);color:var(--ink-2);font-size:11.5px;font-weight:650;cursor:pointer;transition:background .2s,color .2s,border-color .2s,transform .2s var(--spring)}
    .f:hover{border-color:var(--muted)}.f:active{transform:scale(.95)}
    .f b{font-weight:800;opacity:.8}
    .f .d{width:7px;height:7px;border-radius:50%;background:var(--muted)}
    .f-bad .d{background:var(--bad)}.f-warn .d{background:var(--warn)}.f-info .d{background:var(--info)}.f-ok .d{background:var(--ok)}.f-all .d{display:none}
    .f[aria-pressed="true"]{background:var(--ink);color:var(--bg);border-color:var(--ink)}

    .fit{margin:0 0 10px;border-radius:14px;border:1px solid var(--line);background:var(--surface);overflow:hidden}
    .fit summary{display:flex;align-items:center;gap:7px;padding:9px 11px;cursor:pointer;list-style:none;font-weight:650}
    .fit summary::-webkit-details-marker,.ev summary::-webkit-details-marker{display:none}
    .fit .grow{flex:1}.fit .chev{transition:transform .25s var(--ease);color:var(--muted)}
    .fit[open] .chev{transform:rotate(180deg)}
    .fit-in{padding:0 12px 10px;font-size:12.5px;animation:viewIn .3s var(--ease)}
    .fit-in ul{margin:4px 0 8px 16px;padding:0}.muted{color:var(--muted);font-size:12px}

    .row{position:relative;margin:0 0 8px;padding:10px 11px 10px 12px;border-radius:14px;background:var(--bg);border:1px solid var(--line);transition:border-color .2s,box-shadow .2s}
    .row::before{content:"";position:absolute;left:-1px;top:12px;bottom:12px;width:3px;border-radius:0 3px 3px 0;background:var(--c);transition:background .3s}
    .row.bad{--c:var(--bad)}.row.warn{--c:var(--warn)}.row.info{--c:var(--info)}.row.ok{--c:var(--ok)}
    .row:hover{border-color:color-mix(in srgb,var(--c) 45%,var(--line));box-shadow:0 6px 18px rgba(15,23,42,.07)}
    .enter .row{animation:rowIn .45s var(--ease) both;animation-delay:calc(var(--i) * 35ms)}
    @keyframes rowIn{from{opacity:0;transform:translateY(10px)}}
    .top{display:flex;align-items:flex-start;gap:8px}
    .st{flex:none;margin-top:1px;color:var(--c)}
    .qw{flex:1;min-width:0}
    .q{display:block;font-weight:650;line-height:1.35;word-break:break-word}.q em{color:var(--bad);font-style:normal}
    .chips{display:flex;gap:4px;flex-wrap:wrap;margin-top:5px}
    .chip{display:inline-flex;align-items:center;gap:3px;height:20px;padding:0 7px;border-radius:99px;font-size:10.5px;font-weight:700;white-space:nowrap;background:var(--surface-2);color:var(--muted)}
    .src-ai{background:var(--ai-soft);color:var(--ai-ink)}.src-memory{background:var(--info-soft);color:var(--info-ink)}
    .src-you{background:var(--ok-soft);color:var(--ok-ink)}.src-profile{background:var(--brand-soft);color:var(--brand-ink)}.hs{background:var(--bad-soft);color:var(--bad-ink)}
    .val{margin:6px 0 0 24px;max-height:120px;overflow:auto;white-space:pre-wrap;word-break:break-word;color:var(--ink-2)}
    .val .empty{color:var(--muted);font-style:italic}
    .w{display:flex;gap:6px;margin:6px 0 0 24px;padding:6px 8px;border-radius:9px;background:var(--warn-soft);color:var(--warn-ink);font-size:12px;line-height:1.4}
    .w .i{margin-top:1px}
    .ev{margin:6px 0 0 24px;font-size:12px;color:var(--ink-2)}
    .ev summary{display:inline-flex;align-items:center;gap:3px;cursor:pointer;list-style:none;color:var(--brand-ink);font-weight:650}
    .ev .chev{transition:transform .2s var(--ease)}.ev[open] .chev{transform:rotate(90deg)}
    .ev div{margin-top:4px;padding-left:8px;border-left:2px solid var(--line);animation:viewIn .3s var(--ease)}
    .act{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:9px 0 0 24px}
    .btn-s{display:inline-flex;align-items:center;gap:5px;height:28px;padding:0 10px;border-radius:9px;border:1px solid var(--line);background:var(--bg);color:var(--ink-2);font-size:12px;font-weight:600;cursor:pointer;transition:background .2s,border-color .2s,color .2s,transform .2s var(--spring)}
    .btn-s:hover{background:var(--surface);color:var(--ink);border-color:color-mix(in srgb,var(--brand) 35%,var(--line))}
    .btn-s:active{transform:scale(.95)}
    .ask{background:var(--ai-soft);color:var(--ai-ink);border-color:transparent}
    .ask:hover{background:var(--ai-soft);color:var(--ai-ink);border-color:color-mix(in srgb,var(--ai) 45%,transparent)}
    .tick{margin-left:auto}
    .tick .box{display:grid;place-items:center;width:16px;height:16px;border-radius:5px;border:1.5px solid currentColor;transition:background .2s,border-color .2s}
    .tick[aria-pressed="true"]{background:var(--ok-soft);color:var(--ok-ink);border-color:transparent}
    .tick[aria-pressed="true"] .box{background:var(--ok);border-color:var(--ok);color:#fff}
    .tick.popped .box{animation:tickPop .45s var(--spring)}
    @keyframes tickPop{0%{transform:scale(.4)}60%{transform:scale(1.25)}}
    .row.flash-row{animation:rowFlash 1.1s var(--ease)}
    @keyframes rowFlash{25%,60%{box-shadow:0 0 0 3px color-mix(in srgb,var(--c) 45%,transparent);border-color:var(--c)}}
    .none{display:flex;flex-direction:column;align-items:center;gap:6px;padding:26px 0;color:var(--muted)}
    .chip.tl{background:var(--ok-soft);color:var(--ok-ink)}

    .mp{flex:none;display:inline-flex;align-items:center;gap:4px;height:24px;margin-left:auto;padding:0 8px;border:0;border-radius:99px;font-size:11.5px;font-weight:800;cursor:pointer;
      background:color-mix(in srgb,var(--tone) 14%,transparent);color:var(--tone-ink);font-variant-numeric:tabular-nums;transition:transform .2s var(--spring),box-shadow .2s}
    .mp:hover{transform:translateY(-1px);box-shadow:0 0 0 3px color-mix(in srgb,var(--tone) 18%,transparent)}
    .m-hi{--tone:var(--ok);--tone-ink:var(--ok-ink)}.m-mid{--tone:var(--warn);--tone-ink:var(--warn-ink)}.m-lo{--tone:var(--bad);--tone-ink:var(--bad-ink)}

    .mcard{display:flex;align-items:center;gap:14px;padding:12px 14px;margin-bottom:8px;border-radius:14px;background:var(--surface);border:1px solid var(--line)}
    .ring{position:relative;width:64px;height:64px;flex:none}
    .ring svg{display:block;width:100%;height:100%;transform:rotate(-90deg)}
    .ring circle{fill:none;stroke-width:3.4}
    .ring .tr{stroke:var(--surface-2)}
    .ring .fg{stroke:var(--tone);stroke-linecap:round;transition:stroke-dashoffset 1s var(--ease)}
    .ring b{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:17px;font-weight:800;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
    .ring b small{margin:4px 0 0 1px;font-size:10px;font-weight:700;color:var(--muted)}
    .mtxt{min-width:0;line-height:1.4}.mtxt b{display:block;font-size:14px;color:var(--tone-ink)}.mtxt span{display:block;color:var(--ink-2);font-size:12px}
    .res-line{display:flex;align-items:center;gap:7px;margin:0 0 10px;padding:7px 8px 7px 10px;border-radius:11px;background:var(--surface);color:var(--ink-2);font-size:12px;line-height:1.4}
    .res-line span{flex:1;min-width:0}
    .res-line.tl{background:var(--ok-soft);color:var(--ok-ink)}
    .lnk{display:inline-flex;align-items:center;gap:4px;height:26px;padding:0 9px;border-radius:8px;border:1px solid color-mix(in srgb,currentColor 30%,transparent);background:transparent;color:inherit;font-size:11.5px;font-weight:700;cursor:pointer;transition:background .2s}
    .lnk:hover{background:color-mix(in srgb,currentColor 10%,transparent)}
    .jacts{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 12px}
    .btn-s.pri{border:0;background:var(--grad);color:#fff;box-shadow:0 4px 12px rgba(79,70,229,.28)}
    .btn-s.pri:hover{color:#fff;background:var(--grad);box-shadow:0 6px 16px rgba(79,70,229,.38)}
    .btn-s:disabled{opacity:.7;cursor:progress}
    .jsec{margin:0 0 12px}
    .jsec h4{display:flex;align-items:center;gap:6px;margin:0 0 7px;font-size:12px;font-weight:750;color:var(--ink-2)}
    .jsec h4 .n{display:inline-grid;place-items:center;min-width:18px;height:18px;padding:0 5px;border-radius:99px;background:var(--surface-2);color:var(--muted);font-size:10.5px;font-weight:800}
    .kg.resume h4{color:var(--ok-ink)}.kg.profile h4{color:var(--warn-ink)}
    .src{display:inline-flex;align-items:center;gap:5px;margin-bottom:6px;padding:2px 8px 2px 6px;border-radius:99px;background:var(--surface-2);color:var(--muted);font-size:11px;font-weight:700}
    .src.ai{background:var(--ai-soft);color:var(--ai-ink)}
    .lead{margin:0 0 8px;color:var(--ink);line-height:1.5}
    .facts{display:flex;flex-wrap:wrap;gap:5px;margin:0 0 8px}
    .pill{display:inline-flex;align-items:center;gap:4px;min-height:22px;padding:2px 8px;border-radius:99px;background:var(--surface);border:1px solid var(--line);color:var(--ink-2);font-size:11.5px;font-weight:600}
    .kchips{display:flex;flex-wrap:wrap;gap:5px}
    .kc{display:inline-flex;align-items:center;gap:4px;height:24px;padding:0 9px;border-radius:99px;border:1px solid transparent;font-size:11.5px;font-weight:650;animation:chipIn .35s var(--spring) both;animation-delay:calc(var(--i) * 18ms)}
    @keyframes chipIn{from{opacity:0;transform:scale(.85)}}
    .kc.resume{background:var(--ok-soft);color:var(--ok-ink)}.kc.profile{background:var(--warn-soft);color:var(--warn-ink)}
    .kc.missing{background:transparent;color:var(--muted);border-color:var(--line)}
    .hint{margin:6px 0 0;color:var(--muted);font-size:11.5px;line-height:1.45}
    .legend{display:flex;align-items:center;gap:4px;margin-top:4px}
    .jempty{display:flex;flex-direction:column;align-items:center;gap:6px;padding:28px 12px;text-align:center;color:var(--muted)}
    .jempty b{color:var(--ink);font-size:13.5px}.jempty p{margin:0 0 6px;font-size:12.5px;line-height:1.5}
    .skel{display:grid;gap:8px;padding:4px 0 6px}
    .skel i{display:block;height:10px;border-radius:6px;background:linear-gradient(90deg,var(--surface-2) 25%,var(--surface) 50%,var(--surface-2) 75%);background-size:200% 100%;animation:shimmer 1.3s linear infinite}
    @keyframes shimmer{to{background-position:-200% 0}}

    ${AP.VERDICT_CSS}
    .banner .why{margin-left:2px;vertical-align:middle}

    .foot{flex:none;padding:12px;border-top:1px solid var(--line);background:var(--bg)}
    .approve{position:relative;overflow:hidden;width:100%;display:flex;align-items:center;justify-content:center;gap:8px;height:44px;border:0;border-radius:13px;
      font-size:13.5px;font-weight:700;color:#fff;background:var(--grad);box-shadow:0 8px 20px rgba(79,70,229,.32);cursor:pointer;
      transition:transform .2s var(--spring),box-shadow .2s,background .3s,color .3s}
    .approve:hover:not(:disabled){transform:translateY(-1px);box-shadow:0 12px 26px rgba(79,70,229,.42)}
    .approve:active:not(:disabled){transform:scale(.98)}
    .approve:disabled{cursor:not-allowed;background:var(--surface-2);color:var(--muted);box-shadow:none}
    .approve.ready::after{content:"";position:absolute;inset:0;background:linear-gradient(110deg,transparent 30%,rgba(255,255,255,.35) 50%,transparent 70%);transform:translateX(-100%);animation:sheen 2.6s ease-in-out infinite}
    @keyframes sheen{55%,100%{transform:translateX(100%)}}
    .approve.done:disabled{background:linear-gradient(135deg,#059669,#10b981);color:#fff;box-shadow:0 8px 20px rgba(16,185,129,.3)}
    .approve.step-ok:disabled{background:var(--ok-soft);color:var(--ok-ink)}
    .approve.pop{animation:pop .45s var(--spring)}
    .spin-i{width:15px;height:15px;border-radius:50%;border:2px solid currentColor;border-right-color:transparent;animation:spin .75s linear infinite}

    .chat{flex-direction:column;background:var(--surface)}
    .log{flex:1;min-height:0;overflow:auto;display:flex;flex-direction:column;gap:10px;padding:14px 12px;overscroll-behavior:contain}
    .hello{margin:auto 0;padding:18px 16px;border-radius:16px;background:var(--bg);border:1px solid var(--line);text-align:center;animation:viewIn .4s var(--ease)}
    .hello b{display:block;margin:10px 0 4px;font-size:14px}.hello p{margin:0;color:var(--muted);font-size:12.5px}
    .ai-av{display:grid;place-items:center;width:26px;height:26px;border-radius:50%;flex:none;background:var(--grad);color:#fff}
    .ai-av.big{width:44px;height:44px;margin:0 auto;border-radius:14px;box-shadow:0 8px 20px rgba(124,58,237,.3)}
    .mrow{display:flex;gap:8px;align-items:flex-end;max-width:94%}
    .msg{padding:9px 12px;border-radius:16px;white-space:pre-wrap;word-break:break-word;line-height:1.5;min-width:0}
    .msg.user{align-self:flex-end;max-width:85%;background:var(--grad);color:#fff;border-bottom-right-radius:6px}
    .msg.assistant{background:var(--bg);border:1px solid var(--line);border-bottom-left-radius:6px}
    .msg.err{background:var(--bad-soft);color:var(--bad-ink);border-color:transparent}
    .new{animation:msgIn .38s var(--ease) both}
    @keyframes msgIn{from{opacity:0;transform:translateY(10px) scale(.98)}}
    .typing{display:inline-flex;gap:4px;align-items:center;padding:13px 14px;color:var(--muted)}
    .sug{margin-top:8px;padding:9px 10px;border-radius:12px;background:var(--ai-soft);border:1px solid color-mix(in srgb,var(--ai) 25%,transparent);white-space:normal}
    .sug b{display:flex;align-items:center;gap:5px;margin-bottom:4px;color:var(--ai-ink);font-size:11.5px}
    .sug-t{white-space:pre-wrap;color:var(--ink)}
    .ins{display:inline-flex;align-items:center;gap:6px;height:30px;margin-top:8px;padding:0 12px;border:0;border-radius:9px;background:var(--ai);color:#fff;font-size:12px;font-weight:650;cursor:pointer;transition:transform .2s var(--spring),box-shadow .2s}
    .ins:hover{transform:translateY(-1px);box-shadow:0 6px 14px rgba(124,58,237,.35)}
    .about{display:flex;align-items:center;gap:6px;margin:0 12px 6px;padding:5px 5px 5px 10px;border-radius:10px;background:var(--ai-soft);color:var(--ai-ink);font-size:12px;animation:viewIn .3s var(--ease)}
    .about:empty{display:none}
    .about b{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .clear-about{display:grid;place-items:center;width:24px;height:24px;border:0;border-radius:7px;background:transparent;color:inherit;cursor:pointer}
    .clear-about:hover{background:color-mix(in srgb,var(--ai) 18%,transparent)}
    .quick{display:flex;gap:6px;overflow-x:auto;padding:0 12px 8px;scrollbar-width:none}
    .quick button{flex:none;height:28px;padding:0 11px;border-radius:99px;border:1px solid color-mix(in srgb,var(--ai) 30%,var(--line));background:var(--bg);color:var(--ai-ink);font-size:12px;font-weight:600;cursor:pointer;transition:background .2s,transform .2s var(--spring)}
    .quick button:hover{background:var(--ai-soft);transform:translateY(-1px)}
    .ask-row{display:flex;gap:8px;align-items:flex-end;padding:10px 12px 12px;border-top:1px solid var(--line);background:var(--bg)}
    .ask-row textarea{flex:1;height:40px;min-height:40px;max-height:110px;padding:9px 12px;border-radius:12px;border:1.5px solid var(--line);background:var(--surface);color:var(--ink);font:13px/1.45 var(--font);resize:none;outline:none;transition:border-color .2s,box-shadow .2s,background .2s}
    .ask-row textarea:focus{border-color:var(--ai);background:var(--bg);box-shadow:0 0 0 4px color-mix(in srgb,var(--ai) 16%,transparent)}
    .send{display:grid;place-items:center;width:40px;height:40px;flex:none;border:0;border-radius:12px;background:var(--grad);color:#fff;cursor:pointer;transition:transform .2s var(--spring),opacity .2s}
    .send:hover:not(:disabled){transform:translateY(-2px)}.send:disabled{opacity:.45;cursor:not-allowed}

    .fab{position:fixed;right:18px;bottom:18px;z-index:2147483647;display:none;align-items:center;gap:8px;height:48px;padding:0 14px 0 7px;border:0;border-radius:99px;
      background:var(--grad);color:#fff;font:700 13px/1 var(--font);cursor:pointer;box-shadow:0 12px 30px rgba(79,70,229,.42);transition:transform .2s var(--spring),box-shadow .2s}
    .panel.left ~ .fab{left:18px;right:auto}
    .panel.min ~ .fab{display:flex;animation:fabIn .45s var(--spring) both}
    .fab:hover{transform:translateY(-2px);box-shadow:0 16px 36px rgba(79,70,229,.5)}
    .fab .lg{display:grid;place-items:center;width:34px;height:34px;border-radius:50%;background:rgba(255,255,255,.2)}
    .fab .fb{display:inline-grid;place-items:center;min-width:20px;height:20px;padding:0 6px;border-radius:99px;background:#fff;color:#b45309;font-size:11px;font-weight:800}
    @keyframes fabIn{from{opacity:0;transform:translateY(16px) scale(.8)}}

    @media (prefers-reduced-motion:reduce){*,*::before,*::after{animation-duration:.01ms!important;animation-iteration-count:1!important;animation-delay:0s!important;transition-duration:.01ms!important}}`;
  }

  // ---- Assistant chat ---------------------------------------------------------
  const QUICK_GENERAL = ["Am I a good fit for this job?", "What should I highlight?", "Which answers look weak?"];
  const QUICK_FIELD = ["Write an answer for this", "Make it shorter", "Make it more specific to this job"];
  // Three views share the panel: the review list, the job, and the assistant.
  function setView(v) {
    const p = $(".panel");
    const was = p.dataset.view;
    p.dataset.view = v;
    p.classList.toggle("chatting", v === "chat");
    for (const [cls, name] of [["review-tab", "review"], ["job-tab", "job"], ["chat-btn", "chat"]]) {
      const b = $(`.${cls}`);
      b.classList.toggle("on", v === name);
      b.setAttribute("aria-selected", String(v === name));
    }
    restore();
    if (v === "chat") {
      renderChat();
      setTimeout(() => { const t = $(".ask-row textarea"); if (t) t.focus(); }, 60);
    }
    if (v === "job" && was !== "job") fillRing(0);
  }
  function openChat(e) { chatField = e; setView("chat"); }
  function msgHtml(m, i, isNew) {
    const n = isNew ? " new" : "";
    if (m.role === "user") return `<div class="msg user${n}">${esc(m.content)}</div>`;
    const sug = m.insert ? `<div class="sug"><b>${I("sparkle", 12)}Suggested answer${m.field ? ` for “${esc(m.field.label.slice(0, 60))}”` : ""}</b><div class="sug-t">${esc(m.insert)}</div>${m.field && entries.includes(m.field) ? `<button class="ins" data-i="${i}">${I(m.used ? "refresh" : "edit", 13)}${m.used ? "Put it in again" : "Put this in the field"}</button>` : ""}</div>` : "";
    return `<div class="mrow${n}"><span class="ai-av">${I("sparkle", 13)}</span><div class="msg assistant${m.error ? " err" : ""}">${esc(m.content)}${sug}</div></div>`;
  }
  function renderChat() {
    if (!shadow) return;
    const log = $(".log");
    const first = ctx.person ? String(ctx.person.name).split(" ")[0] : "";
    log.innerHTML = chatLog.length
      ? chatLog.map((m, i) => msgHtml(m, i, i >= shownMsgs)).join("")
      : `<div class="hello"><span class="ai-av big">${I("sparkle", 20)}</span><b>Hi${first ? ` ${esc(first)}` : ""}! I'm your application assistant.</b><p>Ask about the job, your fit, or how to word an answer. It only uses facts from your profile. Click “Ask AI” on a field to get help with that answer.</p></div>`;
    shownMsgs = chatLog.length;
    if (chatBusy) log.insertAdjacentHTML("beforeend", `<div class="mrow new"><span class="ai-av">${I("sparkle", 13)}</span><div class="msg assistant typing" role="status" aria-label="Thinking"><i></i><i></i><i></i></div></div>`);
    log.scrollTop = log.scrollHeight;
    $(".about").innerHTML = chatField ? `${I("target", 14)}<span>About:</span><b>${esc(chatField.label.slice(0, 70))}</b><button class="clear-about" title="Stop asking about this field" aria-label="Stop asking about this field">${I("x", 14)}</button>` : "";
    $(".quick").innerHTML = (chatField ? QUICK_FIELD : QUICK_GENERAL).map((q) => `<button data-q="${esc(q)}">${esc(q)}</button>`).join("");
    $(".send").disabled = chatBusy;
  }
  function fieldOptions(e) {
    if (e.options) return e.options;
    if (e.kind === "select") return [...e.els[0].options].map((o) => o.textContent.trim()).filter((t) => t && !/^(select|choose)\b/i.test(t));
    return null;
  }
  function growBox(t) { t.style.height = "auto"; t.style.height = `${Math.min(110, Math.max(40, t.scrollHeight + 3))}px`; }
  async function sendChat(preset) {
    const box = $(".ask-row textarea");
    const text = (preset || box.value).trim();
    if (!text || chatBusy) return;
    box.value = "";
    growBox(box);
    const field = chatField;
    chatLog.push({ role: "user", content: text });
    chatBusy = true;
    renderChat();
    const res = await chrome.runtime.sendMessage({
      type: "AP_AI_CHAT",
      job: ctx.job || null,
      field: field ? { label: field.label, kind: field.kind, current: AP.currentValue(field) || "", options: fieldOptions(field), maxLength: field.maxLength || null } : null,
      form: entries.filter((e) => e.stakes !== "human").map((e) => ({ label: e.label, value: AP.currentValue(e) || "" })),
      messages: chatLog.filter((m) => !m.error).map((m) => ({ role: m.role, content: m.role === "assistant" && m.insert ? `${m.content}\n\nSuggested answer: ${m.insert}` : m.content })),
    }).catch((err) => ({ ok: false, error: String(err) }));
    chatBusy = false;
    if (!res || !res.ok) chatLog.push({ role: "assistant", error: true, content: `The assistant couldn't answer: ${(res && res.error) || "no reply from the extension."}` });
    else chatLog.push({ role: "assistant", content: res.reply || "(no reply)", insert: res.insert_text || "", evidence: res.evidence || [], field: res.insert_text ? field : null });
    renderChat();
  }
  // Putting a suggestion in a field: it's an AI answer, so it gets the same checks and needs your tick.
  async function insertSuggestion(i) {
    const m = chatLog[i];
    const e = m && m.field;
    if (!e || !entries.includes(e)) return;
    const written = await AP.write(e, m.insert, ctx.profile);
    if (written == null) { m.content += "\n\n(That didn't match any of the field's options, so nothing was changed.)"; shownMsgs = Math.min(shownMsgs, i); renderChat(); return; }
    Object.assign(e, { value: written, source: "ai", userEdited: false, evidence: m.evidence });
    e.warnings = [...AP.truthCheck(m.insert, m.evidence, ctx.profileText, ctx.job ? ctx.job.description : ""), "Written by the assistant at your request."];
    ticks.delete(e.id);
    m.used = true;
    render();
    renderChat();
    AP.toast(`Inserted into “${e.label.slice(0, 40)}”. Check it, then tick Looks right.`, { tone: "success" });
  }

  // ---- Job tab: what the job asks for, and how your resume matches it -----------------
  const tone = (s) => (s >= 70 ? "hi" : s >= 45 ? "mid" : "lo");
  const WORD = { hi: "Strong match", mid: "Partial match", lo: "Weak match" };
  const matched = () => (jobState && !jobState.thin && jobState.match.length ? jobState : null);
  // Checked against the resume this form gets: the tailored one when you saved one for this job.
  function computeJob(job, ai) {
    const info = ai && Array.isArray(ai.keywords) && ai.keywords.length ? ai : AP.quickJob(job);
    const resumeText = (ctx.resume && ctx.resume.text) || (ctx.profile && ctx.profile.resumeText) || "";
    const match = AP.matchKeywords(info.keywords || [], resumeText, ctx.profile || {});
    jobState = { job, info, match, score: AP.matchScore(match), check: runCheck(job, match) };
  }
  // "Should I even apply?" A job that isn't the one on this page gets no verdict: it would be about the wrong job.
  function runCheck(job, match) {
    if (!AP.checkJob || job.mismatch) return null;
    return AP.checkJob({ job, profile: ctx.profile || {}, keywords: match, ledger: ctx.ledger || [], seen: ctx.seen || {}, fields: entries.map((e) => e.label) });
  }
  async function loadJob() {
    const token = ++jobToken;
    const job = ctx.job;
    if (!job || !AP.quickJob) { jobState = null; renderJob(); return; }
    if (String(job.description || "").trim().length < 80) { jobState = { job, thin: true }; renderJob(); render(); return; }
    const ai = await AP.loadJobInfo(job).catch(() => null);
    if (token !== jobToken || !open) return;
    computeJob(job, ai);
    renderJob();
    render(); // the verdict shows above the answers too
  }
  function pillHtml() {
    const st = matched();
    return st ? `<button class="mp m-${tone(st.score)}" data-fk="to-job" title="See how your resume matches this job">${I("target", 12)}${st.score}%</button>` : "";
  }
  function jobHtml() {
    const st = jobState;
    if (!st) return `<div class="jempty">${I("briefcase", 26)}<b>No job post found</b><p>Open the job on LinkedIn first, or select its description on the job page and right-click → “Use as job description”. Then re-scan.</p></div>`;
    const j = st.job;
    const head = `<div class="job"><span class="co" style="--h:${AP.hue(j.company || j.title || "")}">${esc(AP.initials(j.company || j.title || "?").slice(0, 1))}</span><div class="jt"><b>${esc(j.title || "Untitled job")}</b><small>${esc([j.company, j.location].filter(Boolean).join(" · ") || "Company not found")}</small></div></div>`;
    if (st.thin) {
      return `${head}<div class="jempty">${I("file-text", 24)}<b>The job description is missing</b><p>ApplyPilot needs the description to check keywords. Select it on the job page and right-click → “Use as job description”, or paste it in Tailor resume.</p><button class="btn-s pri" data-ja="tailor">${I("wand", 13)}Open Tailor resume</button></div>`;
    }
    const { info, match, score } = st;
    const s = info.summary || {};
    const ai = info.source === "ai";
    const t = tone(score);
    const n = { resume: 0, profile: 0, missing: 0 };
    for (const k of match) n[k.where]++;
    const r = ctx.resume || {};
    const resLine = r.tailored
      ? `<div class="res-line tl">${I("file-check", 15)}<span>Checked against your <b>tailored resume</b>. It goes in this form's resume field.</span><button class="lnk" data-ja="download" title="Download ${esc(r.name || "the PDF")}">${I("download", 13)}PDF</button></div>`
      : `<div class="res-line">${I("file-text", 15)}<span>Checked against your main resume.</span></div>`;
    const facts = [["briefcase", s.seniority], ["map-pin", s.work_mode], ["wallet", s.salary]].filter(([, x]) => x);
    const lists = [["What you'd do", s.what_you_do], ["Must have", s.must_have], ["Nice to have", s.nice_to_have]].filter(([, x]) => x && x.length);
    const summary = jobBusy
      ? `<div class="skel" role="status" aria-label="${aiName()} is reading the job"><i style="width:94%"></i><i style="width:78%"></i><i style="width:86%"></i><i style="width:55%"></i></div>`
      : `${s.one_line ? `<p class="lead">${esc(s.one_line)}</p>` : ""}
        ${facts.length ? `<div class="facts">${facts.map(([i, x]) => `<span class="pill">${I(i, 12)}${esc(x)}</span>`).join("")}</div>` : ""}
        ${s.watch_outs && s.watch_outs.length ? `<div class="banner warn">${I("alert", 15)}<div><b>Before you apply:</b> ${s.watch_outs.map(esc).join(" · ")}</div></div>` : ""}
        ${lists.length ? `<details class="fit" data-k="jd"${openDetails.has("jd") ? " open" : ""}><summary>${I("list-check", 15)}<span class="grow">What the job asks for</span>${I("chevron-down", 15, "chev")}</summary><div class="fit-in">${lists.map(([h, xs]) => `<b>${h}</b><ul>${xs.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>`).join("")}</div></details>` : ""}`;
    const groups = [
      ["resume", "In your resume", "check-circle", ""],
      ["profile", "In your profile, not your resume", "user", "Tailoring your resume can add these honestly."],
      ["missing", "Not in your profile", "x-circle", "Don't claim these. If you do have one, add it to your profile first."],
    ];
    let ci = 0;
    const chips = (w) => match.filter((k) => k.where === w).map((k) => `<span class="kc ${w}" style="--i:${Math.min(ci++, 30)}" title="${k.importance === "nice" ? "Nice to have" : "Required"}">${k.importance === "nice" ? "" : I("star", 11)}${esc(k.term)}</span>`).join("");
    return `${head}
      ${st.check ? AP.verdictHtml(st.check) : ""}
      <div class="mcard m-${t}">
        <div class="ring" role="img" aria-label="${score}% keyword match"><svg viewBox="0 0 36 36" aria-hidden="true"><circle class="tr" cx="18" cy="18" r="15.5"/><circle class="fg" cx="18" cy="18" r="15.5" pathLength="100" stroke-dasharray="100" style="stroke-dashoffset:${100 - score}"/></svg><b>${score}<small>%</small></b></div>
        <div class="mtxt"><b>${WORD[t]}</b><span>${n.resume} of ${match.length} job keywords are in your resume${n.profile ? `, and ${n.profile} more in your profile` : ""}.</span></div>
      </div>
      ${resLine}
      <div class="jacts">
        <button class="btn-s pri" data-ja="tailor">${I("wand", 13)}${r.tailored ? "Edit tailored resume" : "Tailor my resume"}</button>
        <button class="btn-s ask" data-ja="summarize"${jobBusy ? " disabled" : ""}>${jobBusy ? `<span class="spin-i"></span>Reading the job…` : `${I("sparkle", 13)}${ai ? "Summarize again" : `Summarize with ${aiName()}`}`}</button>
      </div>
      <div class="jsec"><span class="src${ai ? " ai" : ""}">${ai ? `${I("sparkle", 12)}Summarized by AI` : `${I("zap", 12)}Quick read, no AI`}</span>${summary}</div>
      ${groups.map(([w, h, i, hint]) => (n[w] ? `<div class="jsec kg ${w}"><h4>${I(i, 14)}${h}<span class="n">${n[w]}</span></h4><div class="kchips">${chips(w)}</div>${hint ? `<p class="hint">${hint}</p>` : ""}</div>` : "")).join("")}
      <p class="hint legend">${I("star", 11)}Required keyword. Required ones count double in the score.</p>`;
  }
  function renderJob() {
    if (!shadow) return;
    const st = matched();
    const badge = $(".job-tab .badge");
    badge.hidden = !st;
    if (st) { badge.textContent = `${st.score}%`; badge.className = `badge m-${tone(st.score)}`; }
    const row = $(".top-info .job");
    if (row) { const old = row.querySelector(".mp"); if (old) old.remove(); row.insertAdjacentHTML("beforeend", pillHtml()); }
    const body = $(".job-view .body");
    for (const d of body.querySelectorAll("details[data-k]")) d.open ? openDetails.add(d.dataset.k) : openDetails.delete(d.dataset.k);
    const keep = body.scrollTop;
    body.innerHTML = jobHtml();
    body.scrollTop = keep;
    if (st && $(".panel").dataset.view === "job") fillRing(ringShown == null ? 0 : ringShown);
    if (st) ringShown = st.score;
  }
  // The ring fills from one score to the next.
  function fillRing(from) {
    const st = matched();
    const fg = shadow && $(".job-view .ring .fg");
    if (!st || !fg || AP.reducedMotion()) return;
    fg.style.transition = "none";
    fg.style.strokeDashoffset = String(100 - from);
    fg.getBoundingClientRect();
    fg.style.transition = "";
    fg.style.strokeDashoffset = String(100 - st.score);
  }
  function openOptions(tab) { chrome.runtime.sendMessage({ type: "AP_OPEN_OPTIONS", tab }).catch(() => {}); }
  async function jobAction(a) {
    const st = jobState;
    if (a === "tailor") {
      // The Tailor page works on the job ApplyPilot has captured, so this job becomes it.
      if (st && st.job) { const { mismatch, ...job } = st.job; await AP.set({ activeJob: { ...job, capturedAt: Date.now() } }); }
      openOptions("tailor");
    } else if (a === "download") {
      const f = ctx.profile && ctx.profile.resumeFile;
      if (!f || !f.dataBase64) return;
      const bin = atob(f.dataBase64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = f.name || "Resume.pdf";
      shadow.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } else if (a === "summarize") {
      if (jobBusy || !st || st.thin) return;
      if (!ctx.hasKey) {
        AP.toast("Set up an AI helper in ApplyPilot's settings first. Google Gemini and Groq have free tiers.", { tone: "warn", action: { label: "Open settings", icon: "sliders", onClick: () => openOptions("settings") } });
        return;
      }
      const token = jobToken;
      jobBusy = true;
      renderJob();
      const { mismatch, ...job } = st.job;
      const res = await chrome.runtime.sendMessage({ type: "AP_AI_JOB", job }).catch((err) => ({ ok: false, error: String(err) }));
      jobBusy = false;
      const ok = res && res.ok && Array.isArray(res.keywords);
      const info = ok ? { source: "ai", summary: res.summary || {}, keywords: res.keywords } : null;
      if (info) await AP.saveJobInfo(job, info); // kept, so this job isn't paid for twice
      if (token !== jobToken || !open) return;
      if (!info) {
        renderJob();
        AP.toast(`${ctx.aiName || "The AI helper"} couldn't read the job: ${(res && res.error) || "no reply from the extension."}`, { tone: "error" });
        return;
      }
      computeJob(st.job, info);
      renderJob();
      AP.toast(`${ctx.aiName || "The AI helper"} read the job and found ${info.keywords.length} keyword${info.keywords.length === 1 ? "" : "s"}.`, { tone: "success" });
    }
  }

  // ---- Panel ----------------------------------------------------------------------
  // The slide-in plays when the panel appears; .in turns it off so later effects don't replay it.
  function enter() {
    const p = $(".panel");
    p.classList.remove("in");
    const done = (ev) => { if (ev.target === p) { p.classList.add("in"); p.removeEventListener("animationend", done); } };
    p.addEventListener("animationend", done);
  }
  function minimize() { $(".panel").classList.add("min"); }
  function restore() {
    const p = $(".panel");
    if (!p || !p.classList.contains("min")) return false;
    p.classList.remove("min");
    enter();
    return true;
  }
  function goTo(e) {
    const el = e.els[0].type === "radio" || !e.els[0].getClientRects().length ? e.els[0].parentElement : e.els[0];
    el.scrollIntoView({ behavior: AP.reducedMotion() ? "auto" : "smooth", block: "center" });
    setTimeout(() => { e.els[0].focus({ preventScroll: true }); AP.glow(AP.fieldBox(e), GLOW_TONE[status(e)]); }, 350);
  }

  function build() {
    host = document.createElement("div");
    host.id = "apply-pilot-root";
    shadow = host.attachShadow({ mode: "open" });
    shadow.innerHTML = `<style>${css()}</style>
      <div class="panel" role="complementary" aria-label="ApplyPilot review" data-view="review">
        <div class="head"><span class="logo">${I("plane", 17)}</span><div class="ttl"><b>ApplyPilot</b><small class="sub">Review before you submit</small></div>
          <button class="ib rescan" title="Re-scan: fill fields that appeared since" aria-label="Re-scan the form">${I("refresh", 16)}</button>
          <button class="ib min-btn" title="Minimize" aria-label="Minimize">${I("minus", 16)}</button>
          <button class="ib close" title="Close" aria-label="Close">${I("x", 16)}</button></div>
        <div class="tabs" role="tablist" aria-label="ApplyPilot views"><span class="tab-ink" aria-hidden="true"></span>
          <button class="tab review-tab" role="tab" aria-selected="true">${I("list-check", 15)}Review<span class="badge"></span></button>
          <button class="tab job-tab" role="tab" aria-selected="false" title="The job's keywords, checked against your resume">${I("target", 15)}Job<span class="badge" hidden></span></button>
          <button class="tab chat-btn" role="tab" aria-selected="false" title="Ask the AI assistant">${I("sparkle", 15)}Assistant</button></div>
        <div class="view review-view" role="tabpanel"><div class="body"><div class="top-info"></div>
          <div class="sum"><div class="prog-t"><b></b><span></span></div><div class="bar"><i></i></div><div class="filters" role="group" aria-label="Show fields"></div></div>
          <div class="fitbox"></div><div class="list"></div></div></div>
        <div class="view job-view" role="tabpanel" aria-label="The job and your match"><div class="body"></div></div>
        <div class="view chat" role="tabpanel" aria-label="AI assistant"><div class="log" aria-live="polite"></div><div class="about"></div><div class="quick"></div>
          <div class="ask-row"><textarea rows="1" placeholder="Ask about this job or form…" aria-label="Message to the AI assistant"></textarea><button class="send" aria-label="Send" title="Send">${I("arrow-up", 18)}</button></div></div>
        <div class="foot"><button class="approve">Approve</button></div>
      </div>
      <button class="fab" aria-label="Show the ApplyPilot review"><span class="lg">${I("plane", 16)}</span><span>Review</span><span class="fb"></span></button>`;
    document.documentElement.appendChild(host);
    enter();
    const box = $(".ask-row textarea");
    box.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" && !ev.shiftKey) { ev.preventDefault(); sendChat(); }
      ev.stopPropagation(); // keep the site's own keyboard shortcuts out of the chat box
    });
    box.addEventListener("input", () => growBox(box));
    shadow.addEventListener("change", async (ev) => {
      if (!ev.target.matches(".person")) return;
      await AP.switchPerson(ev.target.value);
      close();
      AP.run();
    });
    $(".panel").addEventListener("mouseleave", () => (hoverId = null));
    // Pointing at a row makes its field on the page glow, so you can see which one it is.
    shadow.addEventListener("mouseover", (ev) => {
      const row = ev.target.closest && ev.target.closest(".row");
      const id = row ? row.dataset.id : null;
      if (id === hoverId) return;
      hoverId = id;
      const e = id && entries.find((x) => x.id === id);
      if (e) AP.glow(AP.fieldBox(e), GLOW_TONE[status(e)]);
    });

    shadow.addEventListener("click", (ev) => {
      const t = ev.target.closest ? ev.target.closest("button, input") || ev.target : ev.target;
      const row = t.closest && t.closest(".row");
      const e = row && entries.find((x) => x.id === row.dataset.id);
      const is = (c) => t.classList && t.classList.contains(c);
      if (is("go") && e) goTo(e);
      else if (is("tick") && e) {
        ticks.has(e.id) ? ticks.delete(e.id) : ticks.add(e.id);
        if (ticks.has(e.id)) lastTicked = e.id;
        render();
      } else if (is("ask") && e) openChat(e);
      else if (is("f")) { filter = t.dataset.f; render(); }
      else if (is("chat-btn")) setView("chat");
      else if (is("review-tab")) setView("review");
      else if (is("job-tab") || is("mp") || is("why")) setView("job");
      else if (t.dataset && t.dataset.ja) jobAction(t.dataset.ja);
      else if (is("send")) sendChat();
      else if (t.closest && t.closest(".quick button")) sendChat(t.closest(".quick button").dataset.q);
      else if (is("clear-about")) { chatField = null; renderChat(); }
      else if (is("ins")) insertSuggestion(+t.dataset.i);
      else if (is("approve")) approve();
      else if (is("close")) close({ animate: true });
      else if (is("min-btn")) minimize();
      else if (is("fab")) restore();
      else if (is("rescan")) { t.classList.add("spinning"); close(); AP.run(); }
    });
  }

  // Track your own edits: an edited field counts as reviewed, and is learned on approve.
  let renderTimer;
  function onUserInput(ev) {
    if (!open || !ev.isTrusted || AP.writing) return;
    const e = entries.find((x) => x.els.includes(ev.target));
    if (e) e.userEdited = AP.currentValue(e) !== e.value;
    clearTimeout(renderTimer);
    renderTimer = setTimeout(render, 150);
  }

  // ---- Submit gate ----------------------------------------------------------
  const SUBMIT = /submit|send application|apply now|complete application|finish application|^apply$/i;
  const NOT_SUBMIT = /\b(next|continue|back|save|review|upload|add|cancel|previous)\b/i;
  function isSubmitControl(el) {
    if (!el) return false;
    const c = el.closest("button, input[type=submit], [role=button], a");
    if (!c || c.id === "apply-pilot-root") return false;
    const text = (c.innerText || c.value || c.getAttribute("aria-label") || "").trim();
    if (NOT_SUBMIT.test(text) && !/submit/i.test(text)) return false;
    // "Apply" buttons outside any form just open or scroll to the form.
    if (c.type !== "submit" && !c.closest("form, [role='dialog']") && !/submit/i.test(text)) return false;
    return SUBMIT.test(text) || (c.type === "submit" && !NOT_SUBMIT.test(text));
  }
  const ADVANCE = /\b(next|continue|review)\b/i;
  function finalStep() {
    const modal = ctx.easyApply && AP.easyApplyModal && AP.easyApplyModal();
    return !!(modal && hasSubmit(modal));
  }
  function hasSubmit(root) {
    return [...root.querySelectorAll("button, input[type=submit]")].some((b) => b.getClientRects().length && isSubmitControl(b));
  }
  function gate(ev) {
    if (!open || approved) return;
    // Easy Apply: LinkedIn's Next/Review moves to a new step, and the fields you haven't checked leave the screen.
    if (ctx.easyApply && ev.type === "click") {
      const b = ev.target.closest && ev.target.closest("button");
      const modal = AP.easyApplyModal();
      const label = b ? (b.innerText || b.getAttribute("aria-label") || "") : "";
      if (b && modal && modal.contains(b) && ADVANCE.test(label) && !isSubmitControl(b) && blockers().length) {
        ev.preventDefault();
        ev.stopImmediatePropagation();
        flashPanel(`${blockers().length} item(s) on this step still need you. Check them first.`);
        return;
      }
    }
    const inEasy = ctx.easyApply && AP.easyApplyModal() && AP.easyApplyModal().contains(ev.target);
    if ((ev.type === "submit" && !(inEasy && !finalStep())) || isSubmitControl(ev.target)) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      flashPanel("Submit is blocked: finish the review and click Approve first.");
    }
  }
  function flashPanel(msg) {
    if (!shadow) return;
    if (!restore()) AP.play($(".panel"), "flash");
    if ($(".panel").dataset.view === "review") {
      const first = $(".row.bad, .row.warn");
      if (first) AP.play(first, "flash-row");
    }
    AP.toast && AP.toast(msg, { tone: "warn" });
  }
  window.addEventListener("click", gate, true);
  window.addEventListener("submit", gate, true);
  document.addEventListener("input", onUserInput, true);
  document.addEventListener("change", onUserInput, true);

  // ---- Approve: learn from your edits and record the application ------------
  async function approve() {
    if (blockers().length) return;
    const store = await AP.get(["memory", "ledger"]);
    const memory = store.memory || [];
    const ledger = store.ledger || [];
    const answers = [];
    // Earlier Easy Apply steps first; a question answered again later (Back, then Next) keeps the later answer.
    const byQ = new Map();
    for (const h of history) if (h.a && h.kind !== "file") byQ.set(h.q, { q: h.q, a: h.a, source: h.source, ruleKey: h.ruleKey });
    for (const e of entries) byQ.delete(e.label);
    answers.push(...byQ.values());
    for (const h of history) {
      if (!h.a || h.kind === "file" || h.kind === "checkbox" || SENSITIVE.test(h.q) || !h.q || entries.some((e) => e.label === h.q)) continue;
      if (!(h.userEdited || h.source === "none" || h.source === "ai")) continue;
      const i = memory.findIndex((m) => AP.similarity(m.q, h.q) >= 0.85);
      const item = { q: h.q, a: h.a, updatedAt: Date.now(), from: h.userEdited || h.source === "none" ? "you" : "ai-approved" };
      i >= 0 ? (memory[i] = item) : memory.push(item);
    }
    for (const e of entries) {
      const val = AP.currentValue(e);
      if (!val || e.kind === "file") continue;
      answers.push({ q: e.label, a: val, source: e.userEdited ? "you" : e.source, ruleKey: e.ruleKey });
      const learn = e.kind !== "checkbox" && !SENSITIVE.test(e.label) && e.label && (e.userEdited || e.source === "none" || e.source === "ai");
      if (!learn) continue;
      const i = memory.findIndex((m) => AP.similarity(m.q, e.label) >= 0.85);
      const item = { q: e.label, a: val, updatedAt: Date.now(), from: e.userEdited || e.source === "none" ? "you" : "ai-approved" };
      i >= 0 ? (memory[i] = item) : memory.push(item);
    }
    const j = ctx.job || {};
    const st = matched();
    const now = Date.now();
    const terms = (f) => st.match.filter(f).map((k) => k.term).slice(0, 30);
    ledger.push({
      id: `a${now.toString(36)}${Math.random().toString(36).slice(2, 6)}`,
      at: now, pageUrl: location.href, site: location.hostname.replace(/^www\./, ""),
      status: "applied", events: [{ status: "applied", at: now }],
      job: { title: j.title || document.title, company: j.company || location.hostname, location: j.location || "", url: j.url || location.href, description: (j.description || "").slice(0, 6000) },
      answers, fit: extra.fit || null,
      // How your resume matched the job when you applied, and which resume went with it.
      match: st ? { score: st.score, found: terms((k) => k.where === "resume"), missing: terms((k) => k.where !== "resume"), ai: st.info.source === "ai" } : null,
      check: st && st.check ? st.check.verdict : null,
      summary: st && st.info.summary ? String(st.info.summary.one_line || "").slice(0, 300) : "",
      resume: ctx.resume ? { tailored: !!ctx.resume.tailored, name: ctx.resume.name || "", id: ctx.resume.id || null } : null,
    });
    await AP.set({ memory: memory.slice(-1000), ledger: ledger.slice(-500) });
    approved = true;
    render();
    if (shadow) {
      const r = $(".approve").getBoundingClientRect();
      AP.confetti(null, { x: r.left + r.width / 2, y: r.top });
    }
    AP.toast("Approved and saved. Submit is unlocked: click the site's own Submit button yourself.", { tone: "success" });
  }

  function close({ animate = false } = {}) {
    open = false;
    outline();
    const h = host, sh = shadow;
    host = shadow = null;
    if (!h) return;
    const p = sh.querySelector(".panel");
    if (animate && !AP.reducedMotion() && p && !p.classList.contains("min")) {
      p.classList.add("out");
      setTimeout(() => h.remove(), 260);
    } else h.remove();
  }

  AP.review = {
    isOpen: () => open,
    focus: () => { if (shadow) restore(); },
    open(list, context) {
      if (host) close();
      entries = list; ctx = context; extra = {}; approved = false; ticks.clear();
      history = []; stepNo = 1;
      chatLog = []; chatField = null; chatBusy = false;
      filter = "all"; enterUntil = Date.now() + 900; seen = new Set(); openDetails = new Set(); shownMsgs = 0; hoverId = null;
      open = true;
      jobState = null; jobBusy = false; ringShown = null;
      build();
      render();
      renderChat();
      loadJob();
      AP.people().then(({ people }) => { if (open) { extra.people = people; render(); } });
    },
    // Easy Apply moved to another step: keep what was answered, check the new fields.
    step(list, context) {
      history.push(...snapshot(entries));
      const { fit, people } = extra;
      entries = list; ctx = context; extra = { fit, people }; approved = false; ticks.clear();
      stepNo++;
      chatField = null; // the last step's fields are gone
      filter = "all"; enterUntil = Date.now() + 900;
      if (!host) { open = true; build(); }
      render();
      renderChat();
      if (!jobState || !AP.sameJob(jobState.job, ctx.job)) loadJob();
      else {
        // The new step's boxes may ask for something the check should know about, like bank details.
        if (jobState.match) { jobState.check = runCheck(jobState.job, jobState.match); render(); }
        renderJob();
      }
    },
    close: () => close(),
    hasSubmit: (root) => hasSubmit(root),
    update(patch) { if (patch.fit && extra.fit && !patch.fit.strengths.length) delete patch.fit; Object.assign(extra, patch); render(); },
    _chat: () => ({ chatLog, chatField: chatField && chatField.label, busy: chatBusy }),
    _state: () => ({ entries, approved, easy: !!ctx.easyApply, stepNo, history, blockers: blockers().map((e) => e.label) }),
    _job: () => (jobState ? { score: jobState.score, thin: !!jobState.thin, source: jobState.info && jobState.info.source, busy: jobBusy, check: jobState.check, where: jobState.match && jobState.match.map((k) => `${k.term}:${k.where}`) } : null),
  };
})();
