// Shared helpers: profile schema, field classification rules, text similarity,
// option matching and storage. Loaded first in every content script frame.
(function (root) {
  if (root.AP && root.AP.__shared) return;
  const AP = (root.AP = root.AP || {});
  AP.__shared = true;

  // ---- Profile schema (drives the options page too) -----------------------
  AP.PROFILE_FIELDS = [
    ["Identity", [
      ["firstName", "First name"], ["lastName", "Last name"], ["preferredName", "Preferred name"],
      ["email", "Email"], ["phone", "Phone (national number)"], ["phoneCountryCode", "Phone country code, e.g. +91"],
      ["pronouns", "Pronouns"],
    ]],
    ["Location", [
      ["address", "Street address"], ["city", "City"], ["state", "State / region"],
      ["country", "Country"], ["postalCode", "Postal code"],
    ]],
    ["Links", [
      ["linkedin", "LinkedIn URL"], ["github", "GitHub URL"], ["portfolio", "Portfolio / website URL"],
    ]],
    ["Work", [
      ["currentTitle", "Current title"], ["currentCompany", "Current company"],
      ["yearsExperience", "Years of experience (number)"], ["skills", "Key skills (comma separated)"],
    ]],
    ["Education", [
      ["school", "University / school"], ["degree", "Degree"], ["fieldOfStudy", "Field of study"],
      ["graduationDate", "Graduation date (e.g. June 2027)"], ["gpa", "GPA / CGPA"],
    ]],
    ["Eligibility (high-stakes: always reviewed)", [
      ["workAuthorization", "Work authorization (free text)"], ["needsSponsorship", "Needs visa sponsorship? (Yes/No)"],
      ["willingToRelocate", "Willing to relocate? (Yes/No)"], ["noticePeriod", "Notice period"],
      ["startDate", "Earliest start date"], ["expectedSalary", "Expected salary"], ["currentSalary", "Current salary"],
    ]],
    ["Voluntary self-identification (left blank = you answer)", [
      ["gender", "Gender"], ["ethnicity", "Race / ethnicity"], ["veteranStatus", "Veteran status"],
      ["disabilityStatus", "Disability status"],
    ]],
    ["About you", [
      ["summary", "Professional summary (used by AI answers)"],
      ["resumeText", "Full resume text (AI answers may only use facts found here and above)"],
    ]],
  ];

  // ---- Classification rules: first match wins, so order matters ----------
  // stakes "high" => the field must be ticked by you before submit unlocks.
  const R = (key, re, opts = {}) => ({ key, re, stakes: opts.stakes || "normal", ac: opts.ac || [] });
  AP.RULES = [
    R("firstName", /\b(first|given|fore)\s*name\b/i, { ac: ["given-name"] }),
    R("lastName", /\b(last|family|sur)\s*name\b|\bsurname\b/i, { ac: ["family-name"] }),
    R("preferredName", /\b(preferred|nick)\s*name\b/i, { ac: ["nickname"] }),
    R("namePronunciation", /pronounc/i),
    R("fullName", /^(full\s*)?(legal\s*)?name\b|\bfull\s*(legal\s*)?name\b/i, { ac: ["name"] }),
    R("email", /e-?mail/i, { ac: ["email"] }),
    R("phoneCountryCode", /country\s*(phone\s*)?code|dial(ing)?\s*code/i, { ac: ["tel-country-code"] }),
    R("phone", /phone|mobile|contact\s*number|\btel\b/i, { ac: ["tel", "tel-national"] }),
    R("linkedin", /linked\s*in/i),
    R("github", /git\s*hub/i),
    R("portfolio", /portfolio|personal\s*(web)?site|\bwebsite\b|\bblog\b|other\s*url/i, { ac: ["url"] }),
    R("needsSponsorship", /sponsor/i, { stakes: "high" }),
    R("workAuthorization", /(authori[sz]ed|eligible|legally)\b.*\bwork|work\s*(authori[sz]ation|permit|eligibility)|right\s*to\s*work/i, { stakes: "high" }),
    R("willingToRelocate", /relocat/i, { stakes: "high" }),
    R("noticePeriod", /notice\s*period/i, { stakes: "high" }),
    R("startDate", /(earliest|available|availability).*start|start\s*date|when can you (start|join)|date of joining/i, { stakes: "high" }),
    R("expectedSalary", /(expected|desired|target)\b.*\b(salary|ctc|compensation|pay)\b|salary\s*expectation|compensation\s*expectation/i, { stakes: "high" }),
    R("currentSalary", /current\b.*\b(salary|ctc|compensation)\b/i, { stakes: "high" }),
    R("yearsExperience", /years?\s*(of)?\s*(relevant|professional|work|total)?\s*experience|how many years/i, { stakes: "high" }),
    R("address", /street|address\s*(line)?\s*1?\b(?!.*e-?mail)/i, { ac: ["street-address", "address-line1"] }),
    R("city", /\bcity\b|\btown\b/i, { ac: ["address-level2"] }),
    R("state", /\bstate\b|province|region/i, { ac: ["address-level1"] }),
    R("postalCode", /zip|postal|post\s*code|pin\s*code/i, { ac: ["postal-code"] }),
    R("country", /\bcountry\b/i, { ac: ["country", "country-name"] }),
    R("location", /\blocation\b|where are you based|current(ly)? (located|based)/i),
    R("currentCompany", /current\s*(company|employer)|employer|company\s*name/i, { ac: ["organization"] }),
    R("currentTitle", /current\s*(job\s*)?(title|role|position)|job\s*title|headline/i, { ac: ["organization-title"] }),
    R("school", /school|university|college|institution/i),
    R("degree", /\bdegree\b|qualification/i),
    R("fieldOfStudy", /field\s*of\s*study|major|discipline|speciali[sz]ation/i),
    R("graduationDate", /graduat/i),
    R("gpa", /\bc?gpa\b|grade\s*point|cgpa/i),
    R("pronouns", /pronoun/i),
    R("gender", /\bgender\b|\bsex\b/i, { stakes: "high" }),
    R("ethnicity", /ethnic|\brace\b|hispanic|latino/i, { stakes: "high" }),
    R("veteranStatus", /veteran|military/i, { stakes: "high" }),
    R("disabilityStatus", /disabilit/i, { stakes: "high" }),
    R("resumeFile", /resume|\bcv\b|curriculum/i),
  ];

  // Questions an AI must never answer for you.
  AP.HUMAN_ONLY = /criminal|convicted|felony|background check|drug test|signature|sign here|certify that|i agree|agreement|arbitrat|consent|terms|\bpolicy\b|acknowledg|referred by|referral code|how did you hear|password|social security|ssn|aadhaar|passport|date of birth|\bdob\b|bank/i;

  AP.derive = function (key, p) {
    switch (key) {
      case "fullName": return [p.firstName, p.lastName].filter(Boolean).join(" ");
      case "preferredName": return p.preferredName || p.firstName;
      case "namePronunciation": return "";
      case "location": return [p.city, p.state, p.country].filter(Boolean).join(", ");
      case "phone": return p.phone;
      default: return p[key];
    }
  };

  // ---- Text utilities -------------------------------------------------------
  const STOP = new Set("a an the of to in on for and or your you are is do does did be what which please this that with at as by from have has will would can could if any we our us".split(" "));
  AP.norm = (s) => String(s || "").toLowerCase().replace(/[*:?()\[\]"'’.,!/\\|-]+/g, " ").replace(/\s+/g, " ").trim();
  AP.tokens = (s) => AP.norm(s).split(" ").filter((t) => t && !STOP.has(t));
  AP.similarity = function (a, b) {
    const A = new Set(AP.tokens(a)), B = new Set(AP.tokens(b));
    if (!A.size || !B.size) return 0;
    let inter = 0;
    for (const t of A) if (B.has(t)) inter++;
    return inter / (A.size + B.size - inter);
  };

  AP.classify = function (label, attrs = {}) {
    const ac = String(attrs.autocomplete || "").toLowerCase().split(/\s+/).pop();
    if (ac && ac !== "on" && ac !== "off") {
      const hit = AP.RULES.find((r) => r.ac.includes(ac));
      if (hit) return hit;
    }
    const text = label || "";
    // A long question is about its first sentence ("What is your address? If relocating, ..." is an address question).
    const first = text.split(/(?<=[?.!])\s+/)[0];
    if (first && first !== text) for (const r of AP.RULES) if (r.re.test(first)) return r;
    // Long questions are matched only on the label text; short ones may also use name/id.
    const hay = text.length > 0 ? text : [attrs.name, attrs.id].filter(Boolean).join(" ").replace(/[_\-\[\]]/g, " ");
    for (const r of AP.RULES) if (r.re.test(hay)) return r;
    if (!text) return null;
    const alt = [attrs.name, attrs.id].filter(Boolean).join(" ").replace(/[_\-\[\]]/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2");
    if (alt && text.length < 40) for (const r of AP.RULES) if (r.re.test(alt)) return r;
    return null;
  };

  // Whole-word containment: "India" is in "India +91" but not in "British Indian Ocean Territory".
  const wordIn = (hay, needle) => needle.length > 1 && new RegExp(`(^|[^a-z0-9])${needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}($|[^a-z0-9])`).test(hay);
  const YES = /^(yes|y|true|i am|i do|i will|i have|willing|open)\b/i;
  const NO = /^(no|n|false|i am not|i do not|i don'?t|not)\b/i;
  // Pick the option that best represents `value`. Returns {index, score} or null.
  AP.matchOption = function (options, value) {
    if (value == null || value === "") return null;
    const v = AP.norm(value);
    const numeric = /^\s*\d+(\.\d+)?\s*\+?\s*(years?|yrs?)?\s*$/i.test(String(value));
    const num = parseFloat(String(value));
    let best = null;
    options.forEach((o, i) => {
      const raw = String(o || "").toLowerCase();
      const t = AP.norm(o);
      if (!t || /^(select|choose|please select|--)/.test(t)) return;
      let s = 0;
      if (t === v) s = 1;
      else if (numeric) {
        const m = raw.match(/(\d+(?:\.\d+)?)\s*(?:-|to|–)\s*(\d+(?:\.\d+)?)/);
        const plus = raw.match(/(\d+(?:\.\d+)?)\s*\+|(?:more than|over|at least)\s*(\d+)/);
        const less = raw.match(/(?:less than|under|fewer than|<)\s*(\d+)/);
        const exact = raw.match(/^\s*(\d+(?:\.\d+)?)\b/);
        if (m) s = num >= +m[1] && num <= +m[2] ? 0.85 : 0;
        else if (plus) s = num >= +(plus[1] || plus[2]) ? 0.8 : 0;
        else if (less) s = num < +less[1] ? 0.8 : 0;
        else if (exact && +exact[1] === num) s = 0.9;
      }
      else if (YES.test(v) && YES.test(t)) s = 0.9;
      else if (NO.test(v) && NO.test(t)) s = 0.9;
      else if (/^\+\d{1,4}$/.test(v) && wordIn(t, v)) s = 0.95; // phone codes: "+91" in "India (+91)" is exact
      else if (wordIn(t, v) || wordIn(v, t)) s = 0.75 + (t.startsWith(v) ? 0.1 : 0);
      if (!s && !numeric) {
        const sim = AP.similarity(t, v);
        if (sim >= 0.7) s = sim * 0.7; // loose matches only when most words agree
      }
      if (s > 0.3 && (!best || s > best.score)) best = { index: i, score: s };
    });
    return best;
  };

  // Long dropdowns (3,000 universities) would be most of an AI request: too costly for Claude and
  // over the per-minute limits of free tiers. Keep the `max` choices closest to `text` (the profile),
  // weighting rare words ("Vellore") above common ones ("University"), plus catch-alls like "Other".
  // Original order is kept.
  const CATCH_ALL = /\b(other|none|not listed|not applicable|n\/a|prefer not|decline|does not apply)\b/i;
  AP.shortlistOptions = function (options, text, max = 25) {
    const have = new Set(AP.tokens(text));
    const hay = AP.norm(text);
    const toks = options.map((o) => [...new Set(AP.tokens(o))]);
    const df = new Map();
    toks.forEach((ts) => ts.forEach((t) => df.set(t, (df.get(t) || 0) + 1)));
    const weight = (t) => Math.log((options.length + 1) / df.get(t));
    const scored = options.map((o, i) => {
      const total = toks[i].reduce((s, t) => s + weight(t), 0);
      const hit = toks[i].reduce((s, t) => s + (have.has(t) ? weight(t) : 0), 0);
      const named = AP.norm(o).length > 3 && wordIn(hay, AP.norm(o)) ? 1 : 0; // the whole choice appears in the profile
      return { i, s: named + (total ? hit / total : 0) };
    });
    const keep = new Set(scored.filter((x) => x.s > 0).sort((a, b) => b.s - a.s).slice(0, max).map((x) => x.i));
    options.forEach((o, i) => { if (CATCH_ALL.test(String(o))) keep.add(i); });
    return options.filter((_, i) => keep.has(i));
  };

  // Is `a` the same job posting as `b`? A Lever or Ashby form is the posting's address plus /apply or /application.
  AP.samePosting = function (a, b) {
    const key = (u) => String(u || "").split(/[?#]/)[0].replace(/\/+$/, "").replace(/\/(apply|application)$/, "").toLowerCase();
    return !!key(a) && key(a) === key(b);
  };

  // The AI sees the profile as "graduationDate: June 2027" lines and may quote one whole: the value is what counts.
  AP.citedValue = (quote) => String(quote || "").replace(/^\s*[a-z][A-Za-z0-9]*:\s*/, "");

  // Checks an AI answer against the profile: each quoted piece of evidence and every number must be in it.
  AP.truthCheck = function (answer, evidence, profileText, jobText = "") {
    const warnings = [];
    const P = new Set(AP.tokens(profileText));
    const pnorm = AP.norm(profileText);
    for (const quote of evidence || []) {
      const q = AP.citedValue(quote);
      const t = AP.tokens(q);
      const hit = t.length ? t.filter((x) => P.has(x)).length / t.length : 0;
      if (hit < 0.8 && !pnorm.includes(AP.norm(q))) warnings.push(`Cited evidence not found in your profile: “${String(quote).slice(0, 80)}”`);
    }
    const nums = String(answer).match(/\d+(?:[.,]\d+)?%?/g) || [];
    for (const n of new Set(nums)) {
      const bare = n.replace(/[%,]/g, "");
      const known = profileText + "\n" + jobText;
      if (!known.includes(n) && !known.includes(bare)) warnings.push(`The number “${n}” does not appear in your profile`);
    }
    return warnings;
  };

  // ---- AI services ------------------------------------------------------------
  // ApplyPilot works with Claude or with a service that has a free tier. Every service but Claude is
  // called through the OpenAI-style chat API it offers ("base"). A model left empty here is picked
  // from the service's own list in Settings. The background worker and the pages share this list.
  AP.AI_PROVIDERS = {
    gemini: {
      name: "Gemini", label: "Google Gemini", company: "Google", price: "Free tier", model: "gemini-helium", effort: true,
      base: "https://generativelanguage.googleapis.com/v1beta/openai",
      keyUrl: "https://aistudio.google.com/apikey", keyHint: "AIza...",
      note: "Free with a Google account, within daily limits. On the free tier Google may use what you send, your resume included, to improve its products, and people at Google may read it.",
    },
    groq: {
      name: "Groq", label: "Groq", company: "Groq", price: "Free tier", model: "",
      base: "https://api.groq.com/openai/v1",
      keyUrl: "https://console.groq.com/keys", keyHint: "gsk_...",
      note: "Free within rate limits, no card needed. Groq's docs say it doesn't keep what you send by default. Pick a model after you add the key.",
    },
    openrouter: {
      name: "OpenRouter", label: "OpenRouter", company: "OpenRouter", price: "Free models", model: "", freeOnly: true, listIsPublic: true,
      base: "https://openrouter.ai/api/v1",
      keyUrl: "https://openrouter.ai/keys", keyHint: "sk-or-...",
      note: "Models whose name ends in :free cost nothing, within daily limits. Some free models' providers may keep or train on what you send.",
    },
    ollama: {
      name: "Ollama", label: "Ollama", price: "Free, private", model: "", noKey: true,
      base: "http://localhost:11434/v1",
      keyUrl: "https://ollama.com/download",
      note: "Runs a model on your own computer, so nothing you send leaves it. Install Ollama, download a model (for example: ollama pull llama3.2), and keep Ollama running. Slower, and less careful than the online services.",
    },
    anthropic: {
      name: "Claude", label: "Claude (Anthropic)", company: "Anthropic", price: "Paid", model: "claude-opus-5-5", effort: true, pdf: true,
      keyUrl: "https://platform.claude.com/keys/api-keys", keyHint: "sk-ant-...",
      note: "Paid per use from the credits in your Anthropic Console account. ApplyPilot was built and tested with Claude.",
    },
  };
  // The chosen service, its key and model. Older settings had only an Anthropic key ("apiKey").
  AP.ai = (settings) => {
    const s = settings || {};
    const id = AP.AI_PROVIDERS[s.provider] ? s.provider : s.apiKey ? "anthropic" : "gemini";
    const p = AP.AI_PROVIDERS[id];
    const key = String((s.keys || {})[id] || (id === "anthropic" && s.apiKey) || "").trim();
    const model = String((s.models || {})[id] || (id === "anthropic" && s.model) || p.model || "").trim();
    return { id, ...p, key, model, ready: p.noKey ? s.provider === id : !!key };
  };

  // ---- Storage --------------------------------------------------------------
  // Several people can use ApplyPilot in one browser. Each person has their own profile,
  // answer memory and application history, stored as "profile:<id>" and so on.
  // The API key ("settings") and the captured job ("activeJob") are shared.
  const hasChrome = typeof chrome !== "undefined" && chrome.storage;
  const raw = () => chrome.storage.local;
  AP.PERSONAL = ["profile", "memory", "ledger", "tailor"];
  let migrated = null;
  function migrate() {
    // Data saved before people existed belongs to the first person.
    return (migrated = migrated || (async () => {
      const got = await raw().get(["people", "activePerson", ...AP.PERSONAL]);
      if (got.people && got.people.length) return;
      const p = got.profile || {};
      const name = [p.firstName, p.lastName].filter(Boolean).join(" ") || "New person";
      const move = { people: [{ id: "p1", name, setupDone: !!p.firstName }], activePerson: "p1" };
      for (const k of AP.PERSONAL) if (got[k] !== undefined) move[`${k}:p1`] = got[k];
      await raw().set(move);
      if (raw().remove) await raw().remove(AP.PERSONAL.filter((k) => got[k] !== undefined));
    })());
  }
  AP.people = async () => {
    if (!hasChrome) return { people: [], active: null };
    await migrate();
    const { people = [], activePerson } = await raw().get(["people", "activePerson"]);
    const active = people.find((x) => x.id === activePerson) || people[0] || null;
    return { people, active };
  };
  const scoped = async () => {
    const { active } = await AP.people();
    const id = active ? active.id : "p1";
    return (k) => (AP.PERSONAL.includes(k) ? `${k}:${id}` : k);
  };
  AP.get = async (keys) => {
    if (!hasChrome) return {};
    const list = [].concat(keys);
    if (!list.some((k) => AP.PERSONAL.includes(k))) return raw().get(keys);
    const map = await scoped();
    const got = await raw().get(list.map(map));
    const out = {};
    for (const k of list) if (got[map(k)] !== undefined) out[k] = got[map(k)];
    return out;
  };
  AP.set = async (obj) => {
    if (!hasChrome) return;
    if (!Object.keys(obj).some((k) => AP.PERSONAL.includes(k))) return raw().set(obj);
    const map = await scoped();
    const out = {};
    for (const [k, v] of Object.entries(obj)) out[map(k)] = v;
    return raw().set(out);
  };
  AP.addPerson = async (name) => {
    const { people } = await AP.people();
    const id = "p" + Date.now().toString(36);
    people.push({ id, name: name || `Person ${people.length + 1}`, setupDone: false });
    await raw().set({ people, activePerson: id });
    return id;
  };
  AP.switchPerson = async (id) => { await migrate(); await raw().set({ activePerson: id }); };
  AP.updatePerson = async (id, patch) => {
    const { people } = await AP.people();
    const p = people.find((x) => x.id === id);
    if (p) Object.assign(p, patch);
    await raw().set({ people });
  };
  AP.removePerson = async (id) => {
    const { people, active } = await AP.people();
    const rest = people.filter((x) => x.id !== id);
    await raw().set({ people: rest, activePerson: active && active.id !== id ? active.id : (rest[0] || {}).id || null });
    if (raw().remove) await raw().remove(AP.PERSONAL.map((k) => `${k}:${id}`));
  };

  AP.companyKey = (s) => AP.norm(s).replace(/\b(inc|llc|ltd|pvt|private|limited|corp|corporation|co|gmbh|plc)\b/g, "").trim();

  if (typeof module !== "undefined" && module.exports) module.exports = AP;
})(typeof globalThis !== "undefined" ? globalThis : this);
