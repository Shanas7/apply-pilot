const test = require("node:test");
const assert = require("node:assert");
const AP = require("../content/shared.js");

const key = (label, attrs) => (AP.classify(label, attrs) || {}).key;

test("classifies common labels", () => {
  assert.equal(key("First Name *"), "firstName");
  assert.equal(key("Last name"), "lastName");
  assert.equal(key("Full name"), "fullName");
  assert.equal(key("Email address"), "email");
  assert.equal(key("Mobile phone number"), "phone");
  assert.equal(key("Country code"), "phoneCountryCode");
  assert.equal(key("LinkedIn Profile"), "linkedin");
  assert.equal(key("Will you now or in the future require visa sponsorship?"), "needsSponsorship");
  assert.equal(key("Are you legally authorized to work in India?"), "workAuthorization");
  assert.equal(key("How many years of professional experience do you have?"), "yearsExperience");
  assert.equal(key("Expected annual salary (INR)"), "expectedSalary");
  assert.equal(key("Resume/CV"), "resumeFile");
  assert.equal(key("", { autocomplete: "given-name" }), "firstName");
  assert.equal(key("", { name: "postal_code" }), "postalCode");
  assert.equal(key("Why do you want to work here?"), undefined);
});

test("high-stakes flags", () => {
  assert.equal(AP.classify("Do you require sponsorship?").stakes, "high");
  assert.equal(AP.classify("Email").stakes, "normal");
  assert.ok(AP.HUMAN_ONLY.test("Have you ever been convicted of a felony?"));
  assert.ok(AP.HUMAN_ONLY.test("How did you hear about us?"));
});

test("option matching", () => {
  const exp = ["Select...", "Less than 1 year", "1-2 years", "3-5 years", "5+ years"];
  assert.equal(exp[AP.matchOption(exp, "1").index], "1-2 years");
  assert.equal(exp[AP.matchOption(exp, "4").index], "3-5 years");
  assert.equal(exp[AP.matchOption(exp, "7").index], "5+ years");
  assert.equal(exp[AP.matchOption(exp, "0.5").index], "Less than 1 year");
  const yn = ["Yes", "No"];
  assert.equal(yn[AP.matchOption(yn, "No").index], "No");
  assert.equal(yn[AP.matchOption(yn, "yes, I am").index], "Yes");
  assert.equal(AP.matchOption(yn, ""), null);
});

test("regressions found on live forms", () => {
  assert.equal(key("Name Pronunciation | How do you pronounce your name?"), "namePronunciation");
  assert.equal(AP.derive("namePronunciation", { firstName: "A" }), "");
  assert.equal(AP.derive("preferredName", { firstName: "Asha" }), "Asha");
  assert.equal(key("Agreement to Arbitrate"), undefined);
  assert.ok(AP.HUMAN_ONLY.test("Agreement to Arbitrate"));
  assert.ok(AP.HUMAN_ONLY.test("AI Policy for Application"));
  // A loose word overlap must not pick the wrong university out of a long list.
  assert.equal(AP.matchOption(["Select...", "Army Institute of Technology"], "Example Institute of Technology"), null);
  const unis = ["Indian Institute of Technology Madras", "Vellore Institute of Technology"];
  assert.equal(unis[AP.matchOption(unis, "Vellore Institute of Technology").index], "Vellore Institute of Technology");
});

test("similarity for answer memory", () => {
  assert.ok(AP.similarity("How did you hear about us?", "How did you hear about this job?") >= 0.6);
  assert.ok(AP.similarity("What is your notice period?", "Notice period") >= 0.85);
  assert.ok(AP.similarity("Why this company?", "Describe your Kubernetes experience") < 0.2);
});

test("long questions classify by their first sentence", () => {
  assert.equal(key("What is the address from which you plan on working? If you would be relocating, please provide your expected relocation address."), "address");
  assert.equal(key("Are you open to relocation for this role?"), "willingToRelocate");
});

test("country names match whole words", () => {
  const c = ["Select...", "British Indian Ocean Territory+246", "India+91", "Indonesia+62"];
  assert.equal(c[AP.matchOption(c, "India").index], "India+91");
});

test("phone country codes match exactly", () => {
  const c = ["Select an option", "United States (+1)", "British Indian Ocean Territory (+246)", "India (+91)"];
  const m = AP.matchOption(c, "+91");
  assert.equal(c[m.index], "India (+91)");
  assert.ok(m.score >= 0.9);
  assert.equal(c[AP.matchOption(c, "+1").index], "United States (+1)");
});

test("long dropdowns are cut to the choices closest to the profile", () => {
  const unis = [
    ...Array.from({ length: 300 }, (_, i) => `University of Place${i}`),
    "Indian Institute of Technology Bombay", "Vellore Institute of Technology", "Other (not listed)",
  ];
  const profile = "School: Vellore Institute of Technology\nDegree: B.Tech Computer Science\nCountry: India";
  const short = AP.shortlistOptions(unis, profile);
  assert.deepEqual(short, ["Indian Institute of Technology Bombay", "Vellore Institute of Technology", "Other (not listed)"]);

  // Many partial matches: the one named in full stays, the list stays short, rare words count most.
  const many = [...Array.from({ length: 100 }, (_, i) => `Institute of Technology ${i}`), "Vellore Institute of Technology"];
  const cut = AP.shortlistOptions(many, profile, 10);
  assert.equal(cut.length, 10);
  assert.ok(cut.includes("Vellore Institute of Technology"));

  // Nothing in common: only the catch-alls are left, so the AI hands the question back.
  assert.deepEqual(AP.shortlistOptions(unis, ""), ["Other (not listed)"]);
});

test("evidence check: quoted profile lines pass, made-up facts are flagged", () => {
  const profileText = "Graduation date: June 2027\nCurrent title: Machine Learning Intern\nSkills: Python, SQL";
  // Some models quote whole profile lines, field name included, the way the AI sees them.
  assert.deepEqual(AP.truthCheck("I graduate in June 2027.", ["graduationDate: June 2027", "currentTitle: Machine Learning Intern", "Python, SQL"], profileText), []);
  const w = AP.truthCheck("I led a team of 12 at Google.", ["Led a team at Google"], profileText);
  assert.ok(w.some((x) => x.includes("Cited evidence not found in your profile: “Led a team at Google”")));
  assert.ok(w.some((x) => x.includes("“12”")));
});

test("a job post and its application form are the same posting", () => {
  const post = "https://jobs.lever.co/palantir/0a1b2c";
  assert.ok(AP.samePosting(post, "https://jobs.lever.co/palantir/0a1b2c/apply"));
  assert.ok(AP.samePosting(post + "/", "https://jobs.lever.co/palantir/0a1b2c/apply/?lever-source=LinkedIn#form"));
  assert.ok(AP.samePosting("https://jobs.ashbyhq.com/acme/77", "https://jobs.ashbyhq.com/acme/77/application"));
  assert.ok(!AP.samePosting(post, "https://jobs.lever.co/palantir/9z8y7x/apply"));
  assert.ok(!AP.samePosting("", "https://jobs.lever.co/palantir/0a1b2c/apply"));
});
