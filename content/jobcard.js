// Shows the "Should I even apply?" check (jobcheck.js): a short message when you open a job, and a
// small card with the reasons. The review panel's Job tab uses the same markup. Advice only: it
// never stops you from applying.
(function () {
  const AP = globalThis.AP;
  if (AP.__jobcard) return;
  AP.__jobcard = true;

  const esc = (s) => String(s == null ? "" : s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const LOOK = { apply: ["ok", "check-circle"], maybe: ["warn", "alert"], skip: ["bad", "x-circle"], unknown: ["info", "info"] };
  const MARK = { stop: "x-circle", warn: "alert", good: "check" };

  AP.VERDICT_CSS = `
    .vd{--t:var(--info);--ti:var(--info-ink);--ts:var(--info-soft);margin:0 0 10px;border:1px solid color-mix(in srgb,var(--t) 32%,var(--line));border-radius:14px;background:var(--bg);overflow:hidden}
    .vd.ok{--t:var(--ok);--ti:var(--ok-ink);--ts:var(--ok-soft)}.vd.warn{--t:var(--warn);--ti:var(--warn-ink);--ts:var(--warn-soft)}.vd.bad{--t:var(--bad);--ti:var(--bad-ink);--ts:var(--bad-soft)}
    .vd-h{display:flex;align-items:center;gap:11px;padding:11px 13px;background:var(--ts)}
    .vd-h .m{display:grid;place-items:center;width:34px;height:34px;flex:none;border-radius:11px;background:var(--bg);color:var(--ti)}
    .vd-h small{display:block;color:var(--ti);font-size:11px;font-weight:700}
    .vd-h b{display:block;font-size:15px;line-height:1.25;letter-spacing:-.01em;color:var(--ti)}
    .vd-h span.l{display:block;margin-top:2px;color:var(--ink-2);font-size:12px;line-height:1.4}
    .vd ul{list-style:none;margin:0;padding:4px 13px}
    .vd li{display:flex;gap:9px;padding:8px 0;border-top:1px solid var(--line)}
    .vd li:first-child{border-top:0}
    .vd li>.i{margin-top:2px}.vd li.stop>.i{color:var(--bad)}.vd li.warn>.i{color:var(--warn)}.vd li.good>.i{color:var(--ok)}
    .vd li div{min-width:0}.vd li b{display:block;font-size:12.5px;font-weight:700;color:var(--ink)}
    .vd li p{margin:1px 0 0;color:var(--ink-2);font-size:12px;line-height:1.45}
    .vd li q{display:block;margin-top:4px;padding-left:8px;border-left:2px solid var(--line);color:var(--muted);font-size:11.5px;line-height:1.45;overflow-wrap:anywhere}
    .vd .nk{margin:0;padding:8px 13px 10px;border-top:1px solid var(--line);color:var(--muted);font-size:11.5px;line-height:1.45}`;

  AP.verdictHtml = function (c) {
    const [tone, icon] = LOOK[c.verdict];
    const row = (r) => `<li class="${r.level}">${AP.icon(MARK[r.level], 15)}<div><b>${esc(r.title)}</b>${r.detail ? `<p>${esc(r.detail)}</p>` : ""}${r.quote ? `<q>${esc(r.quote)}</q>` : ""}</div></li>`;
    return `<section class="vd ${tone}" aria-label="Should I apply?"><div class="vd-h"><span class="m">${AP.icon(icon, 19)}</span><div><small>Should I apply?</small><b>${esc(c.title)}</b><span class="l">${esc(c.line)}</span></div></div>
      ${c.reasons.length ? `<ul>${c.reasons.map(row).join("")}</ul>` : ""}
      ${c.unknown.length ? `<p class="nk">Couldn't check: ${c.unknown.map(esc).join("; ")}.</p>` : ""}</section>`;
  };

  // Runs the check for a job with what is saved about you: profile, history, and the AI's reading if there is one.
  async function check(job) {
    const store = await AP.get(["profile", "ledger"]);
    const profile = store.profile || {};
    const ai = await AP.loadJobInfo(job).catch(() => null);
    const info = ai && Array.isArray(ai.keywords) && ai.keywords.length ? ai : AP.quickJob(job);
    const seen = await AP.noteSeen(job).catch(() => ({}));
    const result = AP.checkJob({ job, profile, ledger: store.ledger || [], seen, keywords: AP.matchKeywords(info.keywords || [], profile.resumeText || "", profile) });
    return { result, seen };
  }

  // The short message when you open a job. Says nothing (returns false) until your details are saved.
  AP.tellVerdict = async function (job, { captured = false } = {}) {
    const { active } = await AP.people();
    if (!active || !active.setupDone) return false;
    const { result, seen } = await check(job);
    // Going from the post to its form shouldn't repeat it.
    if (!captured && seen.lastAt && Date.now() - seen.lastAt < 10 * 60000) return true;
    if (AP.review && AP.review.isOpen()) return true;
    const tone = { apply: "success", maybe: "warn", skip: "error", unknown: "info" }[result.verdict];
    const first = result.reasons.find((r) => r.level !== "good");
    AP.toast(`${result.title}: ${first && result.verdict !== "unknown" ? `${first.title}.` : result.line}`, {
      tone, duration: result.verdict === "apply" ? 6500 : 9000,
      action: { label: "See why", icon: "list-check", onClick: () => AP.showJobCheck(job) },
    });
    return true;
  };

  let host = null;
  AP.hideJobCheck = () => { if (host) host.remove(); host = null; };
  AP.showJobCheck = async function (job) {
    const { result } = await check(job);
    AP.hideJobCheck();
    const toast = document.getElementById("apply-pilot-toast");
    if (toast) toast.remove(); // it would cover the card on a narrow screen
    host = document.createElement("div");
    host.id = "apply-pilot-check";
    const sh = host.attachShadow({ mode: "open" });
    const canFill = AP.collectFields && !/(^|\.)linkedin\.com$/.test(location.hostname) && AP.collectFields(document).length > 2;
    sh.innerHTML = `<style>
      :host{all:initial;--bg:#fff;--surface-2:#eceff6;--ink:#0f172a;--ink-2:#334155;--muted:#64748b;--line:#e3e7f0;--brand:#4f46e5;--ok:#10b981;--ok-ink:#047857;--ok-soft:#e7f8f1;
        --warn:#f59e0b;--warn-ink:#b45309;--warn-soft:#fff6e3;--bad:#ef4444;--bad-ink:#b91c1c;--bad-soft:#fdecec;--info:#3b82f6;--info-ink:#1d4ed8;--info-soft:#eaf1fe}
      @media (prefers-color-scheme:dark){:host{--bg:#111827;--surface-2:#1e2840;--ink:#e8ebf2;--ink-2:#c5ccda;--muted:#8e98ab;--line:#263049;--brand:#818cf8;--ok-ink:#6ee7b7;--ok-soft:#0c2a21;
        --warn-ink:#fcd34d;--warn-soft:#2a210d;--bad-ink:#fca5a5;--bad-soft:#2c1416;--info-ink:#93c5fd;--info-soft:#13233f}}
      *{box-sizing:border-box}.i{flex:none;display:block}
      .card{position:fixed;right:18px;bottom:18px;z-index:2147483646;width:380px;max-width:calc(100vw - 24px);max-height:min(620px,calc(100vh - 36px));display:flex;flex-direction:column;
        background:var(--bg);color:var(--ink);border:1px solid var(--line);border-radius:18px;box-shadow:0 24px 60px rgba(15,23,42,.24),0 4px 14px rgba(15,23,42,.1);
        font:13px/1.5 Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;-webkit-font-smoothing:antialiased;animation:in .35s cubic-bezier(.2,.8,.2,1)}
      @keyframes in{from{opacity:0;transform:translateY(16px)}}
      .top{display:flex;align-items:center;gap:8px;padding:10px 8px 8px 14px}
      .top div{flex:1;min-width:0}.top b,.top small{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.top small{color:var(--muted);font-size:11.5px}
      .in{overflow:auto;padding:0 12px 2px;overscroll-behavior:contain}
      button{font:inherit;cursor:pointer;border:0}
      button:focus-visible{outline:2px solid var(--brand);outline-offset:2px}
      .x{display:grid;place-items:center;width:32px;height:32px;border-radius:9px;background:transparent;color:var(--muted)}.x:hover{background:var(--surface-2)}
      .acts{display:flex;gap:8px;padding:10px 12px 12px}
      .acts button{flex:1;display:flex;align-items:center;justify-content:center;gap:6px;height:36px;border-radius:10px;background:var(--surface-2);color:var(--ink);font-weight:650}
      .acts .pri{background:#4f46e5;color:#fff}
      ${AP.VERDICT_CSS}
      @media (prefers-reduced-motion:reduce){.card{animation:none}}</style>
      <div class="card" role="dialog" aria-label="ApplyPilot job check">
        <div class="top"><div><b>${esc(job.title || "This job")}</b><small>${esc([job.company, job.location].filter(Boolean).join(" · "))}</small></div><button class="x" aria-label="Close">${AP.icon("x", 16)}</button></div>
        <div class="in">${AP.verdictHtml(result)}</div>
        <div class="acts"><button class="tl">${AP.icon("wand", 14)}Tailor my resume</button>${canFill ? `<button class="pri fill">${AP.icon("edit", 14)}Fill this form</button>` : ""}</div>
      </div>`;
    sh.querySelector(".x").onclick = AP.hideJobCheck;
    sh.querySelector(".tl").onclick = async () => {
      await AP.set({ activeJob: { ...job, capturedAt: Date.now() } });
      chrome.runtime.sendMessage({ type: "AP_OPEN_OPTIONS", tab: "tailor" }).catch(() => {});
    };
    if (canFill) sh.querySelector(".fill").onclick = () => { AP.hideJobCheck(); AP.run(); };
    sh.addEventListener("keydown", (e) => { if (e.key === "Escape") AP.hideJobCheck(); });
    document.documentElement.appendChild(host);
    sh.querySelector(".x").focus({ preventScroll: true });
  };
})();
