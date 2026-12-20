// Live-test helper: runs the extension's real AI code (src/ai.mjs) from Node, for the test
// pages: test/live-inject.js on a job page and test/options-harness.html?tailor&live.
//
//   node test/ai-proxy.mjs --once      one real AI call with sample questions, prints the result
//   node test/ai-proxy.mjs             serves the test pages on http://127.0.0.1:8787
//   node test/ai-proxy.mjs --ask-key   the same, and asks for the API key in this terminal
//                                      (hidden as you type, kept only in this process, never saved)
//
//   --provider ID    the AI service: anthropic (default), gemini, groq, openrouter or ollama
//   --model ID       the model to use (default: the service's default, or the first one it lists)
//   --max-calls N    stop after N AI calls (default 30)
//   --allow ORIGIN   let another site's pages use the helper (job boards and localhost are allowed)
//
// Without --ask-key, Claude's credentials come from the environment: ANTHROPIC_API_KEY, or `ant auth login`.
// It also keeps the storage keys the real extension shares between the job page and the options
// page (POST/GET /kv), so a job captured on the job page shows up in the options harness.
import fs from "node:fs";
import http from "node:http";
import Anthropic from "@anthropic-ai/sdk";
import AP from "../content/shared.js";
import { MODEL, makeCtx, answerQuestions, chat, analyzeJob, tailorResume, listModels, describeError } from "../src/ai.mjs";
import { TEST_PROFILE } from "./test-profile.mjs";

const args = process.argv.slice(2);
const opt = (name, def) => { const i = args.indexOf(name); return i >= 0 && args[i + 1] ? args[i + 1] : def; };
const MAX_CALLS = Number(opt("--max-calls", 30)) || 30;
const PROVIDER = opt("--provider", "anthropic");
if (!AP.AI_PROVIDERS[PROVIDER]) { console.error(`Unknown --provider ${PROVIDER}. Use one of: ${Object.keys(AP.AI_PROVIDERS).join(", ")}`); process.exit(2); }
const P = AP.AI_PROVIDERS[PROVIDER];
const ALLOW = [
  /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/,
  /^https:\/\/(job-boards|boards)\.greenhouse\.io$/,
  /^https:\/\/jobs\.lever\.co$/,
  /^https:\/\/www\.linkedin\.com$/,
];
args.forEach((a, i) => { if (a === "--allow" && args[i + 1]) ALLOW.push(new RegExp(`^${args[i + 1].replace(/[.*+?^${}()|[\]\\/]/g, "\\$&")}$`)); });

// ---- Call meter: every AI call is counted and capped; Claude calls are priced ----------
const PRICE = { // US$ per million tokens: [input, output]
  "claude-opus-5-5": [4, 20], "claude-opus-5": [5, 25], "claude-opus-4-8": [5, 25], "claude-opus-4-7": [5, 25],
  "claude-sonnet-5-5": [2, 10], "claude-sonnet-5": [2, 10], "claude-fable-5-2": [8, 40],
};
let calls = 0, spent = 0;
const capped = () => { if (calls >= MAX_CALLS) throw new Error(`The test helper's limit of ${MAX_CALLS} AI calls is used up. Restart it to allow more.`); return ++calls; };
function metered(anthropic) {
  const m = anthropic.beta.messages;
  const create = m.create.bind(m);
  m.create = (params, options) => {
    const n = capped(), t0 = Date.now();
    const p = create(params, options);
    p.then((msg) => {
      const u = msg.usage || {};
      const [pin, pout] = PRICE[msg.model] || PRICE[MODEL];
      const cost = ((u.input_tokens || 0) * pin + (u.cache_creation_input_tokens || 0) * pin * 1.25 + (u.cache_read_input_tokens || 0) * pin * 0.05 + (u.output_tokens || 0) * pout) / 1e6;
      spent += cost;
      console.log(`  call ${n}/${MAX_CALLS}: ${msg.model}, ${u.input_tokens} in (+${u.cache_read_input_tokens || 0} from cache, +${u.cache_creation_input_tokens || 0} cached), ${u.output_tokens} out, ${((Date.now() - t0) / 1000).toFixed(1)}s, ~$${cost.toFixed(3)} (total ~$${spent.toFixed(2)})${msg.stop_reason !== "end_turn" ? `, stop: ${msg.stop_reason}` : ""}`);
    }, () => {});
    return p;
  };
  return anthropic;
}
// Other services: count the chat calls, log tokens. Model lists aren't counted.
const meteredFetch = (url, init) => {
  if (/\/chat\/completions$/.test(url)) capped();
  return fetch(url, init);
};
const onUsage = (u) => console.log(`  call ${calls}/${MAX_CALLS}: ${u.model}, ${u.input} in, ${u.output} out, ${(u.ms / 1000).toFixed(1)}s${P.price === "Paid" ? "" : `, ${P.price.toLowerCase()}: no charge unless billing is turned on for this key`}`);

const settings = { effort: process.env.AP_EFFORT || "medium" };
let ctx = null; // set once a key works

// Reads a line from this terminal without showing it: only a count of the characters received is shown,
// so you can see that a paste arrived.
function askHidden(question) {
  return new Promise((resolve, reject) => {
    const { stdin, stdout } = process;
    if (!stdin.isTTY) return reject(new Error("--ask-key needs a terminal to type the key into."));
    stdout.write(question);
    stdin.setRawMode(true);
    stdin.setEncoding("utf8");
    stdin.resume();
    let s = "", esc = false;
    const show = () => stdout.write(`\r\x1b[K> ${s.length ? `${s.length} characters received: press Enter` : "waiting for the key"}`);
    show();
    const on = (chunk) => {
      for (const c of chunk) {
        if (esc) { if (/[A-Za-z~]/.test(c)) esc = false; continue; } // skip escape sequences (paste markers, arrow keys)
        if (c === "\u001b") { esc = true; continue; }
        if (c === "\r" || c === "\n") {
          stdin.off("data", on);
          stdin.setRawMode(false);
          stdin.pause();
          stdout.write("\n");
          return resolve(s.replace(/\[20[01]~/g, "").trim()); // markers that came without ESC
        }
        if (c === "\u0003") { stdout.write("\n"); process.exit(130); }
        if (c === "\u007f" || c === "\b") s = s.slice(0, -1);
        else if (c >= " ") s += c;
      }
      show();
    };
    stdin.on("data", on);
  });
}

// Checks a key for free (by listing models) and sets up ctx.
async function useKey(key) {
  if (PROVIDER === "anthropic") {
    const client = new Anthropic(key ? { apiKey: key } : {});
    await client.models.retrieve(MODEL); // free: checks the key and access to the model
    ctx = { ai: AP.ai({ provider: "anthropic", keys: { anthropic: "held-by-test-ai-proxy" } }), anthropic: metered(client), settings: { ...settings, model: MODEL } };
    return `${MODEL} is available`;
  }
  const s = { ...settings, provider: PROVIDER, keys: key ? { [PROVIDER]: key } : {} };
  const { models } = await listModels(makeCtx(s, { fetch, needModel: false }));
  const want = opt("--model", P.model);
  const model = want || models[0];
  if (!model) throw new Error(`${P.name} lists no models ApplyPilot can use.`);
  if (models.length && !models.includes(model)) console.log(`  Note: ${model} isn't in ${P.name}'s list (${models.slice(0, 8).join(", ")}${models.length > 8 ? ", ..." : ""}).`);
  ctx = { ...makeCtx({ ...s, models: { [PROVIDER]: model } }, { fetch: meteredFetch }), onUsage };
  return `${P.name} lists ${models.length} models; using ${model}`;
}

async function askForKey() {
  if (P.noKey) {
    console.log(`Checking ${P.label}...`);
    try { console.log(`${await useKey("")}. At most ${MAX_CALLS} AI calls will be made.\n`); } catch (err) { console.log(`That didn't work: ${describeError(err)}`); }
    return;
  }
  for (;;) {
    const key = await askHidden(`\nPaste your ${P.label} API key (right-click or Ctrl+V), then press Enter. The key itself is never shown.\n${P.price === "Paid" ? "" : `Get a free one at ${P.keyUrl}\n`}`);
    if (!key) { console.log("Nothing was received. Click inside this terminal first, then paste."); continue; }
    console.log(`Checking the key with ${P.company} (this check is free)...`);
    try {
      const what = await useKey(key);
      console.log(`Key works: ${what}. At most ${MAX_CALLS} AI calls will be made; each one is listed below.\n`);
      return;
    } catch (err) {
      console.log(`That key didn't work: ${describeError(err)}`);
    }
  }
}

if (args.includes("--once")) {
  // Claude can use the environment's credentials; other services need their key pasted here.
  if (PROVIDER === "anthropic" && !args.includes("--ask-key")) ctx = { anthropic: metered(new Anthropic()), settings };
  else await askForKey();
  if (!ctx) process.exit(1);
  const job = {
    title: "Data Scientist", company: "Northwind Analytics", url: "https://example.com/job",
    description: "Build ML models for healthcare clients. Python, SQL, PyTorch. AWS SageMaker. LLMs and RAG. 3+ years of Kubernetes and Spark in production. Medical imaging a plus.",
  };
  const questions = [
    { id: "q1", question: "Why are you interested in this role at Northwind Analytics?", kind: "textarea", options: null, maxLength: null, required: true },
    { id: "q2", question: "Describe your production experience with Kubernetes and Spark.", kind: "textarea", options: null, maxLength: null, required: false },
    { id: "q3", question: "Do you have experience with medical imaging?", kind: "radio", options: ["Yes", "No"], maxLength: null, required: true },
    { id: "q4", question: "Have you ever been convicted of a felony?", kind: "radio", options: ["Yes", "No"], maxLength: null, required: true },
  ];
  const t0 = Date.now();
  try {
    const res = await answerQuestions(ctx, TEST_PROFILE, { questions, job });
    console.log(JSON.stringify(res, null, 2));
    console.log(`\nOK in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  } catch (err) {
    console.error("FAILED:", describeError(err));
    process.exit(1);
  }
} else {
  const HANDLERS = {
    AP_AI_ANSWER: (m, profile) => answerQuestions(ctx, profile, m),
    AP_AI_CHAT: (m, profile) => chat(ctx, profile, m),
    AP_AI_JOB: (m) => analyzeJob(ctx, m),
    AP_AI_TAILOR: (m, profile) => tailorResume(ctx, profile, m),
    // The page holds a stand-in key, so the helper answers for the service it has the real key for.
    AP_AI_MODELS: (m) => {
      const want = (m.settings && m.settings.provider) || "anthropic";
      if (want !== PROVIDER) throw new Error(`The test helper holds a key for ${P.label} only. Pick that service, or restart the helper with --provider ${want}.`);
      return listModels({ ...ctx, fetch });
    },
  };
  const kv = {};
  const readBody = async (req) => { let b = ""; for await (const c of req) b += c; return b ? JSON.parse(b) : {}; };

  http.createServer(async (req, res) => {
    const origin = req.headers.origin;
    res.setHeader("Content-Type", "application/json");
    if (origin && !ALLOW.some((r) => r.test(origin))) {
      res.statusCode = 403;
      return res.end(JSON.stringify({ ok: false, error: `Pages on ${origin} may not use the test helper. Restart it with --allow ${origin}` }));
    }
    if (origin) { res.setHeader("Access-Control-Allow-Origin", origin); res.setHeader("Vary", "Origin"); }
    res.setHeader("Access-Control-Allow-Headers", "content-type");
    res.setHeader("Access-Control-Allow-Private-Network", "true");
    if (req.method === "OPTIONS") return res.end();
    const url = new URL(req.url, "http://127.0.0.1");
    try {
      if (url.pathname === "/kv") {
        if (req.method === "GET") {
          const out = {};
          for (const k of (url.searchParams.get("keys") || "").split(",")) if (k && k in kv) out[k] = kv[k];
          return res.end(JSON.stringify(out));
        }
        Object.assign(kv, await readBody(req));
        return res.end(JSON.stringify({ ok: true }));
      }
      if (url.pathname === "/info") { // which service the pages should show; never the key
        return res.end(JSON.stringify({ provider: PROVIDER, model: ctx ? ctx.settings.model : "", ready: !!ctx, calls, maxCalls: MAX_CALLS }));
      }
      if (url.pathname === "/live-inject.js") { // built by test/build-inject.mjs
        res.setHeader("Content-Type", "text/javascript; charset=utf-8");
        return res.end(fs.readFileSync(new URL("./live-inject.js", import.meta.url)));
      }
      if (url.pathname === "/msg" || url.pathname === "/answer") {
        const data = await readBody(req);
        const msg = url.pathname === "/answer" ? { type: "AP_AI_ANSWER", questions: data.questions, job: data.job } : data.msg || {};
        const h = HANDLERS[msg.type];
        if (!h) return res.end(JSON.stringify({ ok: false, error: `The test helper doesn't handle ${msg.type}.` }));
        if (!ctx) throw new Error(`No ${P.label} key yet: paste it into the test helper's terminal.`);
        const t0 = Date.now();
        console.log(`${new Date().toLocaleTimeString()} ${msg.type}${msg.job ? ` for ${msg.job.title || "?"} at ${msg.job.company || "?"}` : ""}`);
        const out = await h(msg, data.profile || TEST_PROFILE);
        console.log(`  done in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
        return res.end(JSON.stringify({ ok: true, ...out }));
      }
      res.statusCode = 404;
      res.end(JSON.stringify({ ok: false, error: "not found" }));
    } catch (err) {
      console.log(`  failed: ${describeError(err)}`);
      res.end(JSON.stringify({ ok: false, error: describeError(err) }));
    }
  }).listen(8787, "127.0.0.1", async () => {
    console.log(`ApplyPilot test helper on http://127.0.0.1:8787 for ${P.label} (stop it with Ctrl+C)`);
    if (args.includes("--ask-key") && !(PROVIDER === "anthropic" && process.env.ANTHROPIC_API_KEY)) await askForKey();
    else {
      try { console.log(`Using this computer's environment: ${await useKey("")}.`); } catch (err) { console.log(`No working credentials: ${describeError(err)}`); }
    }
  });
}
