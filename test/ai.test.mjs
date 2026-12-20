// The AI services other than Claude, tested with a fake fetch: no network, no keys.
import test from "node:test";
import assert from "node:assert";
import AP from "../content/shared.js";
import { makeCtx, analyzeJob, answerQuestions, parseResume, listModels, describeError, conform, parseLoose, AIServiceError } from "../src/ai.mjs";

// A fake fetch that answers from a list and records each request.
function fakeFetch(replies) {
  const calls = [];
  const f = async (url, init = {}) => {
    calls.push({ url, init, body: init.body ? JSON.parse(init.body) : null });
    const r = replies[Math.min(calls.length - 1, replies.length - 1)];
    if (r instanceof Error) throw r;
    return { ok: r.status < 300, status: r.status, statusText: r.statusText || "", json: async () => r.body };
  };
  f.calls = calls;
  return f;
}
const reply = (obj, extra = {}) => ({ status: 200, body: { model: "m", choices: [{ finish_reason: "stop", message: { content: typeof obj === "string" ? obj : JSON.stringify(obj) } }], usage: { prompt_tokens: 10, completion_tokens: 5 }, ...extra } });
const JOB = { title: "Data Scientist", company: "Northwind", location: "Remote", description: "Python and SQL. Kubernetes a plus." };
const GOOD_JOB = { summary: { one_line: "A data job.", what_you_do: ["Build models"], must_have: ["Python"], nice_to_have: [], seniority: "", work_mode: "Remote", salary: "", watch_outs: [] }, keywords: [{ term: "Python", variants: [], importance: "must", category: "tool" }] };

test("the chosen service: free default, older Anthropic-only settings, keys and models", () => {
  assert.equal(AP.ai({}).id, "gemini");
  assert.equal(AP.ai({}).ready, false);
  const legacy = AP.ai({ apiKey: "sk-ant-x", model: "claude-sonnet-5-5" });
  assert.deepEqual([legacy.id, legacy.key, legacy.model, legacy.ready], ["anthropic", "sk-ant-x", "claude-sonnet-5-5", true]);
  const g = AP.ai({ provider: "gemini", keys: { gemini: "AIza-test" } });
  assert.deepEqual([g.id, g.model, g.ready, g.pdf], ["gemini", "gemini-helium", true, undefined]);
  assert.equal(AP.ai({ provider: "ollama" }).ready, true); // no key needed, but it must be chosen
  assert.equal(AP.ai({ provider: "groq", keys: { groq: "gsk" } }).model, ""); // picked from the list in Settings
  for (const [id, p] of Object.entries(AP.AI_PROVIDERS)) {
    assert.ok(p.name && p.label && p.price && p.note, id);
    if (id !== "anthropic") assert.match(p.base, /^https?:\/\/[^ ]+[^/]$/, id);
  }
});

test("makeCtx explains what's missing", () => {
  assert.throws(() => makeCtx({}), /Add your Google Gemini API key/);
  assert.throws(() => makeCtx({ provider: "groq", keys: { groq: "gsk" } }), /Pick a Groq model/);
  assert.ok(makeCtx({ provider: "groq", keys: { groq: "gsk" } }, { needModel: false }));
  assert.ok(makeCtx({ apiKey: "sk-ant-x" }).anthropic, "Claude still goes through the Anthropic SDK");
});

test("a Gemini call: URL, key, JSON schema, effort, system prompt", async () => {
  const f = fakeFetch([reply(GOOD_JOB)]);
  const usage = [];
  const ctx = { ...makeCtx({ provider: "gemini", keys: { gemini: "AIza-test" } }, { fetch: f }), onUsage: (u) => usage.push(u) };
  const out = await analyzeJob(ctx, { job: JOB });
  assert.equal(out.summary.one_line, "A data job.");
  assert.equal(out.keywords[0].term, "Python");
  const c = f.calls[0];
  assert.equal(c.url, "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions");
  assert.equal(c.init.headers.authorization, "Bearer AIza-test");
  assert.equal(c.body.model, "gemini-helium");
  assert.equal(c.body.response_format.type, "json_schema");
  assert.equal(c.body.response_format.json_schema.strict, true);
  assert.equal(c.body.reasoning_effort, "low");
  assert.equal(c.body.messages[0].role, "system");
  assert.match(c.body.messages[0].content, /JSON Schema/);
  assert.match(c.body.messages[1].content, /Data Scientist/);
  assert.deepEqual(usage.map((u) => [u.input, u.output]), [[10, 5]]);
});

test("Claude-only content becomes plain chat content, without cache markers", async () => {
  const f = fakeFetch([reply({ answers: [{ id: "q1", answer: "Because…", evidence: ["Python"], needs_human: false, confidence: "high", note: "" }], fit: { strengths: [], gaps: [] } })]);
  const ctx = makeCtx({ provider: "groq", keys: { groq: "gsk" }, models: { groq: "some-model" } }, { fetch: f });
  const out = await answerQuestions(ctx, { firstName: "Asha", skills: "Python" }, { questions: [{ id: "q1", question: "Why us?" }], job: { ...JOB, url: "https://example.com" } });
  assert.equal(out.answers[0].answer, "Because…");
  const body = f.calls[0].body;
  assert.equal(typeof body.messages[1].content, "string");
  assert.doesNotMatch(JSON.stringify(body), /cache_control/);
  assert.equal(body.reasoning_effort, undefined, "only services that support it get an effort level");
  assert.equal(f.calls[0].url, "https://api.groq.com/openai/v1/chat/completions");
});

test("falls back to plain JSON mode when a model can't do JSON schema", async () => {
  const f = fakeFetch([
    { status: 400, body: { error: { message: "response_format `json_schema` is not supported with this model" } } },
    reply("```json\n" + JSON.stringify(GOOD_JOB) + "\n```"),
  ]);
  const ctx = makeCtx({ provider: "groq", keys: { groq: "gsk" }, models: { groq: "m" } }, { fetch: f });
  const out = await analyzeJob(ctx, { job: JOB });
  assert.equal(f.calls.length, 2);
  assert.equal(f.calls[1].body.response_format.type, "json_object");
  assert.equal(out.keywords.length, 1);
});

test("asks again once when the reply isn't JSON, then gives up clearly", async () => {
  const ok = fakeFetch([reply("Sure! Here it is."), reply(GOOD_JOB)]);
  const ctx = makeCtx({ provider: "ollama", models: { ollama: "llama3.2" } }, { fetch: ok });
  assert.equal((await analyzeJob(ctx, { job: JOB })).summary.work_mode, "Remote");
  assert.equal(ok.calls[1].body.messages.at(-1).role, "user");
  assert.equal(ok.calls[1].body.messages.at(-2).content, "Sure! Here it is.");
  assert.equal(ok.calls[0].init.headers.authorization, undefined, "Ollama gets no key");

  const bad = fakeFetch([reply("no"), reply("still no")]);
  await assert.rejects(analyzeJob({ ...ctx, fetch: bad }, { job: JOB }), /didn't reply in the expected format/);
});

test("errors read clearly", async () => {
  const ctx = (f) => makeCtx({ provider: "gemini", keys: { gemini: "bad" } }, { fetch: f });
  const err = async (r) => { try { await analyzeJob(ctx(fakeFetch([r])), { job: JOB }); } catch (e) { return describeError(e); } return "no error"; };
  // Gemini wraps its errors in a list.
  assert.match(await err({ status: 400, body: [{ error: { code: 400, message: "API key not valid. Please pass a valid API key." } }] }), /Gemini rejected your API key.*API key not valid/);
  assert.match(await err({ status: 401, body: { error: { message: "unauthorized" } } }), /Gemini rejected your API key/);
  assert.match(await err({ status: 429, body: { error: { message: "quota" } } }), /rate limit.*free tiers/);
  assert.match(await err({ status: 413, body: { error: { message: "Request too large" } } }), /too large for this model's limits on the free tier.*Request too large/);
  assert.match(await err({ status: 404, body: { error: { message: "not found" } } }), /doesn't know the model "gemini-helium"/);
  assert.match(await err(new TypeError("Failed to fetch")), /Couldn't reach Gemini/);
  const ol = makeCtx({ provider: "ollama", models: { ollama: "x" } }, { fetch: fakeFetch([new TypeError("Failed to fetch")]) });
  await assert.rejects(analyzeJob(ol, { job: JOB }), (e) => /Is it running\?/.test(describeError(e)));
  const cut = fakeFetch([{ status: 200, body: { choices: [{ finish_reason: "length", message: { content: "{" } }] } }]);
  await assert.rejects(analyzeJob(ctx(cut), { job: JOB }), /cut off/);
});

test("model lists: chat models only, free ones on OpenRouter, Gemini's models/ prefix dropped", async () => {
  const g = fakeFetch([{ status: 200, body: { data: [{ id: "models/gemini-helium" }, { id: "models/gemini-embedding-001" }, { id: "models/gemini-3.8-flash" }] } }]);
  const gr = await listModels(makeCtx({ provider: "gemini", keys: { gemini: "k" } }, { fetch: g, needModel: false }));
  assert.deepEqual(gr, { models: ["gemini-3.8-flash", "gemini-helium"], checked: true });
  assert.equal(g.calls[0].url, "https://generativelanguage.googleapis.com/v1beta/openai/models");
  const o = fakeFetch([{ status: 200, body: { data: [{ id: "a/paid-model" }, { id: "b/model:free" }] } }]);
  const or = await listModels(makeCtx({ provider: "openrouter", keys: { openrouter: "k" } }, { fetch: o, needModel: false }));
  assert.deepEqual(or, { models: ["b/model:free"], checked: false });
  const bad = fakeFetch([{ status: 401, body: { error: { message: "Invalid API Key" } } }]);
  await assert.rejects(listModels(makeCtx({ provider: "groq", keys: { groq: "k" } }, { fetch: bad, needModel: false })), (e) => e instanceof AIServiceError && e.status === 401);
});

test("resume reading: other services need the pasted resume text", async () => {
  const ctx = makeCtx({ provider: "gemini", keys: { gemini: "k" } }, { fetch: fakeFetch([reply({ firstName: "Asha" })]) });
  await assert.rejects(parseResume(ctx, { dataBase64: "JVBERi0=" }), /can't read PDF files/);
  const out = await parseResume(ctx, { dataBase64: "JVBERi0=", text: "Asha Verma\nPython" });
  assert.equal(out.firstName, "Asha");
  assert.equal(out.email, "", "every profile key is filled in, empty when missing");
  assert.match(ctx.fetch.calls[0].body.messages[1].content, /<resume>\nAsha Verma/);
});

test("conform and parseLoose", () => {
  const schema = { type: "object", properties: { a: { type: "array", items: { type: "string" } }, b: { type: "string", enum: ["high", "medium", "low"] }, c: { type: "boolean" }, d: { type: "string" } } };
  assert.deepEqual(conform(schema, { a: "one", b: "High", c: "yes", d: 5 }), { a: ["one"], b: "high", c: true, d: "5" });
  assert.deepEqual(conform(schema, null), { a: [], b: "low", c: false, d: "" });
  assert.deepEqual(parseLoose('Here you go: {"x": 1} Hope that helps.'), { x: 1 });
  assert.throws(() => parseLoose("nothing here"), SyntaxError);
});
