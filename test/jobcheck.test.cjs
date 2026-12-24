// "Should I even apply?": the warning signs, and just as important, what must not set them off.
const test = require("node:test");
const assert = require("node:assert");
const AP = require("../content/shared.js");
require("../content/jobmatch.js");
require("../content/jobcheck.js");

const NOW = Date.parse("2026-12-25T10:00:00Z"), DAY = 86400000;
const me = {
  firstName: "Asha", city: "Bengaluru", country: "India", yearsExperience: "1", degree: "M.Tech", graduationDate: "June 2027", needsSponsorship: "No", willingToRelocate: "Yes",
  workAuthorization: "Indian citizen, authorized to work in India", skills: "Python, SQL, PyTorch, AWS, SageMaker, Lambda, LLMs, FastAPI, Docker",
  resumeText: "Machine Learning Intern: fine-tuned models. GenAI intern: text-to-SQL with LLMs. Python, SQL, PyTorch, AWS SageMaker, Lambda, FastAPI.",
};
const BASE = "Northwind Analytics is hiring a Data Scientist to build machine learning tools for hospitals and clinics across India.\nRequirements:\n- Strong Python and SQL\n- Experience with PyTorch and FastAPI\n- AWS (SageMaker, Lambda)\n- Docker\n";
const job = (extra = "", over = {}) => ({ id: "1", title: "Data Scientist", company: "Northwind Analytics", location: "Bengaluru, India", postedAt: NOW - 3 * DAY, description: BASE + extra, ...over });
const run = (j, over = {}) => AP.checkJob({ job: j, profile: me, now: NOW, ...over });
const ids = (r) => r.reasons.filter((x) => x.level !== "good").map((x) => x.id);

test("a fresh job that fits is worth applying to", () => {
  const r = run(job("- 1+ years of experience with Python\n"));
  assert.equal(r.verdict, "apply", JSON.stringify(r));
  assert.deepEqual(ids(r), []);
  assert.ok(r.reasons.some((x) => x.id === "fresh" && /3 days ago/.test(x.title)));
  assert.ok(r.reasons.some((x) => x.id === "years") && r.reasons.some((x) => x.id === "skills"));
  assert.deepEqual(r.unknown, []);
});

test("requests for money or bank details mean skip, with the sentence as proof", () => {
  for (const [line, id] of [
    ["Selected candidates must pay a refundable security deposit of ₹2,000.", "money"],
    ["No experience needed, pay ₹500 registration fee to confirm your seat.", "money"],
    ["You will have to pay for the laptop, amount Rs. 3000.", "money"],
    ["Training fee of Rs. 4999 is payable before joining.", "money"],
    ["Please share your bank account details on WhatsApp to receive the offer letter.", "bank"],
    ["Candidates should send their resume and bank details to HR.", "bank"],
    ["You will receive payments in your personal bank account and forward them.", "mule"],
    ["Your first task is to purchase Amazon gift cards for clients.", "mule"],
  ]) {
    const r = run(job(line));
    assert.equal(r.verdict, "skip", line);
    const hit = r.reasons.find((x) => x.id === id);
    assert.ok(hit && hit.level === "stop", `${line} -> ${ids(r)}`);
    assert.ok(line.startsWith(hit.quote.slice(0, 30)), "quotes the post");
  }
});

test("honest posts that mention fees, banks or WhatsApp are not scams", () => {
  for (const line of [
    "Northwind never charges any registration fee from candidates.",
    "We do not charge candidates any application fee or security deposit.",
    "Beware of fraud: we don’t ask you to pay a training fee.",
    "There is no application fee.",
    "Candidates should never share their bank account details with anyone claiming to be us.",
    "Build models that predict loan processing fees for customers.",
    "You will collect security deposits from tenants.",
    "Provide credit card support to our customers.",
    "Competitive pay, and we pay for your training.",
    "Send your resume to apply.",
    "Candidates must pay attention to detail.",
    "Build a WhatsApp chatbot with our API.",
    "Work on bank account verification systems.",
    "Design payment flows where users transfer money.",
    "Earn $45 per hour.",
    "20 days of paid leave plus unpaid leave.",
    "You will work closely with your bank and card partners.",
  ]) assert.deepEqual(ids(run(job(line))), [], line);
});

test("softer scam signs add up: one is a maybe, three are a skip", () => {
  const one = run(job("WhatsApp your resume to +91 98765 43210."));
  assert.deepEqual(ids(one), ["chat"]);
  assert.equal(one.verdict, "maybe");
  const three = run(job("WhatsApp your resume to +91 98765 43210.\nOr mail not-a-real-address.northwind@gmail.com.\nNo interview, daily payout.\n"));
  assert.equal(three.verdict, "skip");
  assert.ok(ids(three).includes("scam"));
});

test("the form itself asking for bank details or an ID number", () => {
  assert.equal(run(job(), { fields: ["First name", "Bank account number *"] }).verdict, "skip");
  assert.deepEqual(ids(run(job(), { fields: ["Email", "Aadhaar number"] })), ["id"]);
  assert.deepEqual(ids(run(job(), { fields: ["First name", "LinkedIn", "Current company", "Phone number"] })), []);
});

test("old, closed and reposted jobs", () => {
  const at = (days, over = {}) => run(job("", { postedAt: NOW - days * DAY, ...over }));
  assert.equal(at(35).verdict, "apply");
  assert.equal(at(35, { reposted: true }).verdict, "maybe");
  assert.equal(at(75).verdict, "maybe");
  assert.match(at(75).reasons[0].title, /Posted 75 days ago/);
  assert.equal(run(job("", { closed: true })).verdict, "skip");
  assert.deepEqual(ids(run(job("", { validThrough: NOW - 5 * DAY }))), ["ended"]);
  const noDate = run(job("", { postedAt: undefined }));
  assert.deepEqual(noDate.unknown, ["when it was posted"]);
  assert.match(run(job("", { postedAt: undefined }), { seen: { firstAt: NOW - 70 * DAY } }).reasons[0].title, /You first saw it 70 days ago/);
});

test("reading the dates a page shows", () => {
  const f = (t) => AP.postingFacts(t, NOW);
  assert.deepEqual(f("Bengaluru, India · Reposted 2 weeks ago · Over 100 applicants"), { postedAt: NOW - 14 * DAY, reposted: true });
  assert.equal(f("Posted a month ago").postedAt, NOW - 30 * DAY);
  assert.equal(f("Posted 30+ days ago").postedAt, NOW - 30 * DAY);
  assert.equal(f("Posted yesterday").postedAt, NOW - DAY);
  assert.deepEqual(f("No longer accepting applications"), { closed: true });
  assert.deepEqual(f("This position has been filled."), { closed: true });
  assert.deepEqual(f("We are hiring. Apply now."), {});
});

test("the same job put up again under a new link", async () => {
  const seen = { "id:old": { title: "Data Scientist", company: "Northwind Analytics Pvt Ltd", location: "Bengaluru, India", firstAt: NOW - 50 * DAY, lastAt: NOW - 40 * DAY } };
  const s = AP.seenBefore(seen, job(), NOW);
  assert.equal(s.earlier, NOW - 50 * DAY);
  assert.ok(ids(run(job(), { seen: s })).includes("repost"));
  assert.equal(AP.seenBefore(seen, job("", { location: "Pune, India" }), NOW).earlier, null, "another city is another job");
  assert.equal(AP.seenBefore({ "id:x": { ...seen["id:old"], firstAt: NOW - 2 * DAY } }, job(), NOW).earlier, null, "two openings at once");
  assert.equal(AP.seenBefore(seen, job("", { title: "Data Engineer" }), NOW).earlier, null);
});

test("years, skills and degree you don't have", () => {
  assert.equal(run(job("- 3+ years of experience in Python\n")).verdict, "maybe");
  assert.ok(ids(run(job("- 8+ years of experience in Python\n"))).includes("years"));
  assert.deepEqual(ids(run(job("- 3+ years of Python in production\n"))), ["years"]);
  assert.deepEqual(ids(run(job("- 0-2 years of experience\n"))), []);
  assert.deepEqual(ids(run(job("- 5+ years of experience, or a Master's degree and 1 year\n"))).filter((x) => x === "years"), []);
  assert.deepEqual(ids(run(job("About us:\n- Our company has 25 years of experience in health\n"))), []);
  assert.deepEqual(ids(run(job("Nice to have:\n- 5 years of Kubernetes experience\n"))), []);
  assert.ok(run(job("- 3+ years of experience\n"), { profile: { ...me, yearsExperience: "" } }).unknown.some((u) => /3 years/.test(u)));

  const far = { id: "2", title: "Platform Engineer", company: "Contoso", location: "Bengaluru, India", postedAt: NOW - DAY,
    description: "Contoso runs a large container platform and needs an engineer to own it end to end with the rest of the team, across several regions.\nRequirements:\n- Kubernetes, Terraform and Ansible\n- Golang and Rust\n- Kafka, Cassandra and Redis\n- 6+ years of experience\n" };
  const r = run(far);
  assert.equal(r.verdict, "skip");
  assert.match(r.reasons.find((x) => x.id === "skills").detail, /Kubernetes/);

  assert.ok(!/scikit/.test(JSON.stringify(run(job("- PyTorch or scikit-learn\n")).reasons)), "either one is enough");
  assert.ok(ids(run(job("- PhD in Computer Science\n"))).includes("degree"));
  assert.deepEqual(ids(run(job("- Bachelor's or Master's degree in Computer Science\n"))), []);
  assert.deepEqual(ids(run(job("- PhD or equivalent experience\n"))), []);
  // Lines from real posts that an earlier version read as a Master's degree.
  for (const l of ["Master our sales methodology and manage deal velocity", "Experience with master lease agreements", "Strong master-data modeling", "B.S. or M.S in Computer Science or other quantitative fields", "BS, Master's or other advanced degree in Computer Science"]) assert.deepEqual(ids(run(job(`- ${l}\n`))), [], l);
  assert.deepEqual(ids(run(job("- Master’s degree in Data Science\n"))), ["degree"], "not finished until June 2027");
});

test("country, sponsorship and citizenship", () => {
  const us = (extra, over = {}) => run(job(extra, { location: "San Francisco, CA", ...over }));
  assert.equal(us("We are unable to sponsor visas.").verdict, "skip");
  assert.equal(us("").verdict, "maybe");
  assert.deepEqual(ids(us("", { location: "United States (Remote)" })), ["abroad"]);
  assert.equal(us("Must be a US citizen.").verdict, "skip");
  assert.deepEqual(ids(us("Candidates with an active Secret clearance are strongly encouraged to apply.")), ["abroad"]);
  assert.deepEqual(ids(us("Offers may be conditioned on your authorization to receive technology without sponsorship for an export license.")), ["abroad"]);
  assert.deepEqual(ids(run(job("No visa sponsorship.\n"))), [], "no visa needed at home");
  assert.deepEqual(ids(run(job("Must be an Indian citizen.\n"))), []);
  assert.deepEqual(ids(run(job("We hire regardless of citizenship, race or gender.\n"))), []);
  assert.equal(run(job("No visa sponsorship.\n"), { profile: { ...me, needsSponsorship: "Yes" } }).verdict, "skip");
  assert.deepEqual(ids(run(job("", { location: "Pune, India" }), { profile: { ...me, willingToRelocate: "No" } })), ["move"]);
  assert.deepEqual(ids(run(job("", { location: "Bangalore Urban" }), { profile: { ...me, willingToRelocate: "No" } })), []);
});

test("already applied, unpaid, and too little to go on", () => {
  const ledger = [{ at: NOW - 10 * DAY, job: { title: "Data Scientist", company: "Northwind Analytics" } }];
  assert.deepEqual(ids(run(job(), { ledger })), ["applied"]);
  assert.deepEqual(ids(run(job("", { title: "Sales Lead" }), { ledger })), []);
  assert.deepEqual(ids(run(job("This is an unpaid internship.\n"))), ["pay"]);
  const thin = run({ title: "Data Scientist", company: "X", description: "Great job. Apply now." });
  assert.equal(thin.verdict, "unknown");
  const short = run(job("", { description: "Build ML models for clinics. Strong Python and SQL; PyTorch; AWS SageMaker; LLMs; 3+ years of Kubernetes in production." }));
  assert.equal(short.verdict, "maybe", "short, but it says what it wants");
  const empty = run(job(), { profile: {} });
  assert.equal(empty.verdict, "apply");
  assert.match(empty.line, /says little|check your fit/);
  assert.ok(empty.unknown.some((u) => /profile is empty/.test(u)));
});
