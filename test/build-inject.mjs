// Builds test/live-inject.js: the content scripts plus a chrome.* stub (seeded with the
// made-up TEST_PROFILE, AI calls via test/ai-proxy.mjs), for running ApplyPilot on a live
// page without installing the extension. Nothing in it submits anything.
import fs from "node:fs";
import { TEST_PROFILE } from "./test-profile.mjs";

const read = (p) => fs.readFileSync(new URL(p, import.meta.url), "utf8");
const pdf = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF").toString("base64");
const profile = { ...TEST_PROFILE, resumeFile: { name: "Asha_Verma_Resume.pdf", type: "application/pdf", dataBase64: pdf } };

const stub = `
(function () {
  if (window.__apStub) return;
  window.__apStub = true;
  const HELPER = "http://127.0.0.1:8787";
  // Keys the real extension shares between the job page and the options page. Here they go
  // through test/ai-proxy.mjs, so test/options-harness.html?tailor&live sees the same job,
  // Claude's reading of it, tailored resumes and history.
  const SHARED = ["activeJob", "jobInfo", "tailor:p1", "ledger:p1"];
  // The API key lives only in test/ai-proxy.mjs; this placeholder just tells the UI one is set.
  // The helper says which AI service it holds the key for (GET /info), so the panel shows its name.
  const store = { profile: ${JSON.stringify(profile)}, memory: [], settings: { apiKey: "held-by-test-ai-proxy", effort: "medium" } };
  const info = fetch(HELPER + "/info").then((r) => r.json()).then((i) => {
    store.settings = { provider: i.provider, keys: { [i.provider]: "held-by-test-ai-proxy" }, models: i.model ? { [i.provider]: i.model } : {}, effort: "medium" };
  }).catch(() => {});
  window.__apStore = store;
  window.__opened = [];
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const call = (path, body) => fetch(HELPER + path, body === undefined ? {} : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then((r) => r.json());
  window.chrome = window.chrome || {};
  chrome.storage = { local: {
    get: async (k) => {
      const keys = [].concat(k), want = keys.filter((x) => SHARED.includes(x));
      if (keys.includes("settings")) await info;
      if (want.length) { try { Object.assign(store, await call("/kv?keys=" + want.map(encodeURIComponent).join(","))); } catch {} }
      const o = {}; keys.forEach((x) => { if (store[x] !== undefined) o[x] = clone(store[x]); }); return o;
    },
    set: async (o) => {
      Object.assign(store, clone(o));
      const share = {}; for (const k of Object.keys(o)) if (SHARED.includes(k)) share[k] = o[k];
      if (Object.keys(share).length) await call("/kv", share).catch(() => {});
    },
  } };
  chrome.runtime = { onMessage: { addListener() {} }, sendMessage: async (msg) => {
    if (msg.type === "AP_OPEN_OPTIONS") { window.__opened.push(msg.tab || ""); return { ok: true }; }
    if (!/^AP_AI_/.test(msg.type)) return { ok: false, error: "not stubbed" };
    const people = store.people || [], id = (people.find((p) => p.id === store.activePerson) || people[0] || { id: "p1" }).id;
    try { return await call("/msg", { msg, profile: store["profile:" + id] || store.profile }); }
    catch (e) { return { ok: false, error: "Test helper not running (node test/ai-proxy.mjs): " + e.message }; }
  } };
})();
`;

const out = [stub, read("../content/shared.js"), read("../content/ui.js"), read("../content/jobmatch.js"), read("../content/jobcheck.js"), read("../content/jobcard.js"), read("../content/jobcapture.js"), read("../content/filler.js"), read("../content/review.js")].join("\n;\n");
fs.writeFileSync(new URL("./live-inject.js", import.meta.url), out);
console.log(`wrote test/live-inject.js (${out.length} chars)`);
