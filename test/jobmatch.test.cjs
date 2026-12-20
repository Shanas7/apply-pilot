// Job match, resume edits and the PDF writer.
const test = require("node:test");
const assert = require("node:assert");
const AP = require("../content/shared.js");
require("../content/jobmatch.js");
require("../options/pdf.js");

const k = (term, variants = [], extra = {}) => ({ term, variants, importance: "must", ...extra });

test("keywords match whole words, other spellings and plurals", () => {
  assert.ok(AP.hasKeyword("Built models with PyTorch, SQL.", k("PyTorch")));
  assert.ok(AP.hasKeyword("deployed on k8s clusters", k("Kubernetes", ["K8s"])));
  assert.ok(AP.hasKeyword("Fine tuning of LLMs", k("fine-tuning")));
  assert.ok(AP.hasKeyword("finetuning", k("fine-tuning")));
  assert.ok(AP.hasKeyword("Built LLM tools", k("LLMs")));
  assert.ok(AP.hasKeyword("REST APIs", k("API")));
  assert.ok(!AP.hasKeyword("Pythonic code", k("Python")));
  assert.ok(!AP.hasKeyword("JavaScript", k("Java")));
  assert.ok(!AP.hasKeyword("MySQL and PostgreSQL", k("SQL")));
  assert.ok(!AP.hasKeyword("C++ and C#", k("C")));
  assert.ok(AP.hasKeyword("C++ and C#", k("C++")));
  assert.ok(AP.hasKeyword("ML/AI work", k("ML")));
  assert.ok(!AP.hasKeyword("html markup", k("ML")), "two-letter terms keep their case");
  assert.ok(!AP.hasKeyword("you will excel at this", k("Excel", [], { cs: true })));
  assert.ok(AP.hasKeyword("Advanced Excel", k("Excel", [], { cs: true })));
  assert.ok(AP.hasKeyword("Café-style A/B testing", k("A/B testing")));
  const at = AP.findKeyword("Python, then python again", k("Python"));
  assert.deepEqual(at, [[0, 6], [13, 19]]);
});

test("where each keyword stands and the match score", () => {
  const profile = { skills: "Python, SQL, Docker", resumeText: "I use Python and SQL." };
  const m = AP.matchKeywords([k("Python"), k("Docker"), k("Kubernetes"), k("Rust", [], { importance: "nice" })], profile.resumeText, profile);
  assert.deepEqual(m.map((x) => x.where), ["resume", "profile", "missing", "missing"]);
  assert.equal(AP.matchScore(m), 29); // 2 of 7 weighted points
});

test("a quick read of a job post finds requirements and keywords", () => {
  const job = {
    title: "Senior Data Scientist", company: "Northwind Analytics", location: "Bengaluru, India (Hybrid)",
    description: "Northwind Analytics is hiring a Data Scientist to build machine learning models for healthcare clients.\n"
      + "Requirements:\n- Strong Python and SQL; experience with PyTorch or scikit-learn\n- Experience deploying models on AWS (SageMaker, Lambda)\n- 3+ years of experience with Kubernetes and Spark in production\n"
      + "Nice to have:\n- Medical imaging experience\n- FHIR\nBenefits:\n- Free lunch with Docker stickers\nSalary: ₹25-35 LPA",
  };
  const q = AP.quickJob(job);
  const terms = q.keywords.map((x) => x.term);
  for (const t of ["Python", "SQL", "PyTorch", "scikit-learn", "AWS", "SageMaker", "Lambda", "Kubernetes", "Spark", "Medical imaging", "FHIR"]) assert.ok(terms.includes(t), `found ${t}`);
  assert.ok(!terms.includes("Docker"), "benefits are not requirements");
  assert.equal(q.keywords.find((x) => x.term === "FHIR").importance, "nice");
  assert.equal(q.keywords.find((x) => x.term === "Python").importance, "must");
  assert.match(q.summary.one_line, /hiring a Data Scientist/);
  assert.match(q.summary.seniority, /Senior · 3\+ years/);
  assert.match(q.summary.work_mode, /Hybrid/);
  assert.match(q.summary.salary, /25-35 LPA/);
  assert.equal(q.summary.must_have.length, 3);
});

test("a nice-to-have at the end of a list only marks its own part", () => {
  const r = AP.quickJob({ title: "Data Scientist", description: "Build ML models. Strong Python and SQL; PyTorch; 3+ years of Spark in production; medical imaging a plus." });
  const imp = Object.fromEntries(r.keywords.map((x) => [x.term, x.importance]));
  assert.equal(imp.Python, "must");
  assert.equal(imp.PyTorch, "must");
  assert.equal(imp.Spark, "must");
  assert.equal(imp["Medical imaging"], "nice");
  assert.deepEqual(r.summary.must_have, ["Strong Python and SQL", "3+ years of Spark in production"]);
});

test("word diff", () => {
  const d = AP.wordDiff("Built ML models for clients.", "Built machine learning models for healthcare clients.");
  assert.equal(d.filter((p) => p.t !== "del").map((p) => p.s).join(""), "Built machine learning models for healthcare clients.");
  assert.equal(d.filter((p) => p.t !== "ins").map((p) => p.s).join(""), "Built ML models for clients.");
  assert.ok(d.some((p) => p.t === "ins" && /healthcare/.test(p.s)));
});

test("edit checks: the passage must exist, and nothing new may be claimed", () => {
  const profile = { skills: "Python, SQL, Docker", resumeText: "- Built ML models in Python.\nSkills: Python, SQL" };
  const resume = profile.resumeText;
  const keywords = [k("Python"), k("Docker"), k("Kubernetes"), k("machine learning", ["ML"])];
  const good = AP.checkEdit({ original: "Skills: Python, SQL", replacement: "Skills: Python, SQL, Docker", keywords: ["Docker"] }, { resume, profile, keywords });
  assert.ok(good.applies);
  assert.deepEqual(good.gained, ["Docker"]);
  assert.deepEqual(good.warnings, []);
  const bad = AP.checkEdit({ original: "Skills: Python, SQL", replacement: "Skills: Python, SQL, Kubernetes (5 years)", keywords: [] }, { resume, profile, keywords });
  assert.deepEqual(bad.unbacked, ["Kubernetes"], "an unlisted keyword is caught too");
  assert.ok(bad.warnings.some((w) => /“5”/.test(w)));
  const gone = AP.checkEdit({ original: "Led a team of 9 engineers", replacement: "x" }, { resume, profile, keywords });
  assert.equal(gone.applies, false);
  const loose = AP.checkEdit({ original: "• Built ML  models in Python.", replacement: "- Built machine learning models in Python." }, { resume, profile, keywords });
  assert.ok(loose.applies, "different spacing and bullet mark still found");
  // Evidence quoted as a whole profile line ("skills: ...") counts by its value; a made-up quote doesn't.
  const cites = (evidence) => AP.checkEdit({ original: "Skills: Python, SQL", replacement: "Skills: Python, SQL, Docker", evidence }, { resume, profile, keywords }).warnings;
  assert.deepEqual(cites(["skills: Python, SQL, Docker"]), []);
  assert.ok(cites(["currentTitle: Staff Engineer at Google"]).some((w) => w.startsWith("It cites “currentTitle: Staff Engineer at Google”")));
});

test("applying accepted edits", () => {
  const resume = "Summary: ML engineer.\n- Built ML models in Python.\nSkills: Python, SQL";
  const edits = [
    { id: "a", original: "- Built ML models in Python.", replacement: "- Built machine learning models in Python.", decision: "accepted" },
    { id: "b", original: "Skills: Python, SQL", replacement: "Skills: Python, SQL, Docker", decision: "rejected" },
    { id: "c", original: "Summary: ML engineer.", replacement: "x", final: "Summary: Machine learning engineer.", decision: "accepted" },
    { id: "d", original: "Built ML models", replacement: "overlaps a", decision: "accepted" },
  ];
  const r = AP.applyEdits(resume, edits);
  assert.equal(r.text, "Summary: Machine learning engineer.\n- Built machine learning models in Python.\nSkills: Python, SQL");
  assert.deepEqual(r.applied.sort(), ["a", "c"]);
  assert.equal(r.text.slice(r.marks[0].start, r.marks[0].end), "Summary: Machine learning engineer.");
});

test("quick fix adds profile skills to the skills line", () => {
  const resume = "GenAI Intern (2025): built tools. Skills: Python, SQL, PyTorch.";
  const e = AP.localEdits(resume, [{ term: "Docker", where: "profile", category: "tool" }, { term: "Healthcare", where: "profile", category: "domain" }]);
  assert.equal(e.length, 1);
  assert.equal(e[0].original, "Skills: Python, SQL, PyTorch");
  assert.equal(e[0].replacement, "Skills: Python, SQL, PyTorch, Docker");
  assert.equal(AP.applyEdits(resume, [{ ...e[0], decision: "accepted" }]).text, "GenAI Intern (2025): built tools. Skills: Python, SQL, PyTorch, Docker.");
});

test("job keys and saved versions", () => {
  const li = { id: "4476", title: "Data Scientist", company: "Northwind Analytics Pvt Ltd" };
  const page = { id: "", title: "Data Scientist (ML)", company: "Northwind Analytics", url: "https://boards.example.com/northwind/jobs/9/apply" };
  assert.equal(AP.jobKey(li), "id:4476");
  assert.equal(AP.jobKey(page), AP.jobKey({ ...page, url: "https://boards.example.com/northwind/jobs/9" }));
  const v = [{ id: "v1", jobKey: "id:4476", job: li, pdf: "x", at: 1 }, { id: "v0", jobKey: "id:4476", job: li, pdf: "x", at: 0, attach: false }];
  assert.equal(AP.findVersion(v, li).id, "v1");
  assert.equal(AP.findVersion(v, page).id, "v1", "same company and title on another site");
  assert.equal(AP.findVersion(v, { title: "Designer", company: "Contoso" }), null);
});

test("PDF is well formed and keeps the text", () => {
  const text = "Asha Verma\nasha@example.com · +91 98765 43210\n\nSKILLS\nPython, SQL, PyTorch — and (some) C++\n\nExperience\nML Intern, Example Labs   Jan 2025 – Present\n- Fine-tuned MONAI models for knee MRI\n"
    + Array.from({ length: 70 }, (_, i) => `- Line ${i} with enough words to wrap across the page width at ten points, and then some more words.`).join("\n");
  const pdf = AP.resumePdf(text, { title: "Asha Verma – Resume" });
  assert.ok(pdf.startsWith("%PDF-1.4"));
  assert.ok(pdf.trimEnd().endsWith("%%EOF"));
  assert.ok(pdf.includes("(Asha Verma) Tj"));
  assert.ok(pdf.includes("\\(some\\)"), "parentheses escaped");
  assert.ok(pdf.includes("\\227"), "em dash in WinAnsi");
  const count = +/\/Count (\d+)/.exec(pdf)[1];
  assert.ok(count >= 2, "long text flows onto a second page");
  // Every xref offset points at its object.
  const xref = +/startxref\n(\d+)/.exec(pdf)[1];
  const rows = pdf.slice(xref).split("\n").slice(3).filter((r) => / 00000 n $/.test(r));
  rows.forEach((r, i) => assert.ok(pdf.startsWith(`${i + 1} 0 obj`, +r.slice(0, 10)), `object ${i + 1} offset`));
  for (const m of pdf.matchAll(/<< \/Length (\d+) >>\nstream\n/g)) {
    const start = m.index + m[0].length;
    assert.equal(pdf.slice(start + +m[1], start + +m[1] + 10), "\nendstream");
  }
  for (const c of pdf) assert.ok(c.charCodeAt(0) < 256);
});
