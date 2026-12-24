// "Should I even apply?": looks for warning signs in a job post before you spend time on its form,
// and says apply, maybe or skip, with the reasons. Plain rules, no AI and no network, so it is
// instant and free. Every rule that reads the post keeps the sentence it found, so you can judge it.
(function (root) {
  const AP = root.AP;
  if (!AP || AP.__jobcheck) return;
  AP.__jobcheck = true;

  const DAY = 86400000;
  const clip = (s, n = 180) => { s = String(s || "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, "") + "…" : s; };
  const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
  const day = (t) => new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
  const list = (a, max = 5) => (a.length > max ? `${a.slice(0, max).join(", ")} and ${a.length - max} more` : a.join(", "));

  // ---- Dates and status shown around a post ("Reposted 2 weeks ago · Over 100 applicants") -------------
  const UNIT = { minute: DAY / 1440, hour: DAY / 24, day: DAY, week: 7 * DAY, month: 30 * DAY, year: 365 * DAY };
  const CLOSED = /\bno longer (accepting|taking) applications\b|\b(job|position|posting|role|vacancy) (is )?no longer (available|open|active)\b|\b(job|position|posting|role|vacancy) (has been|has|is|was) (now )?(filled|closed|expired)\b|\bapplications? (are|is|have|has) (now |been )?closed\b/i;
  AP.postingFacts = function (text, now = Date.now()) {
    const t = String(text || "").replace(/\s+/g, " ");
    const out = {};
    const ago = /\b(?:(re-?posted|posted)(?: on)?:?\s+)?(\d+|an?|one)\+?\s*(minute|hour|day|week|month|year)s?\s+ago\b/i.exec(t);
    if (ago) {
      const n = /^\d/.test(ago[2]) ? +ago[2] : 1;
      out.postedAt = now - n * UNIT[ago[3].toLowerCase()];
    } else if (/\bposted:?\s+(today|just now)\b/i.test(t)) out.postedAt = now;
    else if (/\bposted:?\s+yesterday\b/i.test(t)) out.postedAt = now - DAY;
    if (/\bre-?posted\b/i.test(t)) out.reposted = true;
    if (CLOSED.test(t)) out.closed = true;
    return out;
  };

  // ---- Jobs seen before ---------------------------------------------------------------------------------
  // The same job put up again under a new link is only visible to someone who remembers the first one.
  const sameTitle = (a, b) => AP.norm(a) === AP.norm(b) || AP.similarity(a || "", b || "") >= 0.9;
  AP.seenBefore = function (seen, job, now = Date.now()) {
    const key = AP.jobKey(job), ck = AP.companyKey(job.company || "");
    const own = (seen || {})[key];
    const twin = !ck ? null : Object.entries(seen || {}).filter(([k, s]) => k !== key && AP.companyKey(s.company || "") === ck && sameTitle(s.title, job.title)
      && (!s.location || !job.location || AP.norm(s.location) === AP.norm(job.location)) && now - s.firstAt >= 14 * DAY)
      .map(([, s]) => s).sort((a, b) => a.firstAt - b.firstAt)[0];
    return { firstAt: own ? own.firstAt : null, earlier: twin ? twin.firstAt : null };
  };
  // Remembers this job, and returns what was known about it before.
  AP.noteSeen = async function (job, now = Date.now()) {
    const key = AP.jobKey(job);
    const { jobSeen = {} } = await AP.get("jobSeen");
    const before = AP.seenBefore(jobSeen, job, now);
    const old = jobSeen[key];
    jobSeen[key] = { title: job.title || "", company: job.company || "", location: job.location || "", firstAt: old ? old.firstAt : now, lastAt: now };
    const keep = Object.entries(jobSeen).sort((a, b) => b[1].lastAt - a[1].lastAt).slice(0, 400);
    await AP.set({ jobSeen: Object.fromEntries(keep) });
    return { ...before, lastAt: old ? old.lastAt : null };
  };

  // ---- Reading the post -----------------------------------------------------------------------------------
  const sentences = (text) => AP.postLines(text).flatMap((l) => l.split(/(?<=[.!?])(?<!\b(?:rs|no|e\.g|i\.e|approx|min|max)\.)\s+(?=[A-Z₹$\d])/i)).filter((s) => s.length > 3);
  // "We never charge a fee" and "Beware of fake offers" are good signs. The "no" in
  // "No experience needed, pay ₹500 registration fee" is not about the fee, so only the same clause counts.
  const WARNS_OF_FRAUD = /\b(never|beware|fraud\w*|scam\w*|fake|impersonat\w*|unauthori[sz]ed)\b/i;
  function denied(s, m) {
    if (WARNS_OF_FRAUD.test(s)) return true;
    const before = s.slice(0, m.index).split(/[,;:.!?]/).pop() + m[0];
    const after = s.slice(m.index + m[0].length, m.index + m[0].length + 30);
    return /\b(no|not|don'?t|doesn'?t|won'?t|cannot|can'?t|without|zero|free of)\b/i.test(before.replace(/[\u2018\u2019]/g, "'")) || /^\W*(is |are )?(not |nil\b|none\b|waived)/i.test(after);
  }
  const find = (lines, re, also = () => true) => {
    for (const s of lines) { const m = re.exec(s); if (m && !denied(s, m) && also(s)) return s; }
    return null;
  };

  const CASH = "(?:₹|\\$|€|£|\\b(?:rs\\.?|inr|usd|eur|gbp)\\b|\\bfees?\\b|\\bcharges?\\b|\\bamount\\b|\\bmoney\\b|\\bdeposit\\b)";
  const FEE = /\b(registration|application|processing|training|joining|enrol?lment|onboarding|documentation|security|background[ -](?:check|verification)|interview|placement|certification|kit|laptop|uniform|refundable)\s+(fees?|charges?|deposits?)\b/i;
  const TO_YOU = /\b(you|your|candidates?|applicants?|pay|payable|refundable)\b|₹|\$|€|£|\brs\.?\s?\d|\binr\b/i;
  const THEIR_WORK = /\b(collect|manage|handle|reduce|calculate|reconcile|tenants?|customers?|clients?|borrowers?|loans?|merchants?|students?)\b/i; // a job about fees, not a fee for the job
  const PAY_US = new RegExp(`\\b(?:(?:you|candidates?|applicants?)\\s+(?:must|(?:will )?(?:have|need) to|will|should|(?:are|is) required to)\\s+(?:first\\s+)?|^\\s*(?:please\\s+)?)(?:pay|transfer|deposit)\\b(?!\\s+(?:close|careful|special|attention))[^.]{0,50}${CASH}`, "i");
  const MULE = /\b(buy|purchase)\b[^.]{0,40}\bgift cards?\b|\b(receive|process|transfer|forward)\b[^.]{0,50}\byour (own|personal) (bank )?account\b|\b(receive|reship|forward|repackage)\b[^.]{0,30}\b(packages|parcels)\b[^.]{0,30}\bhome\b/i;
  const SEND = "(?:share|send|provide|submit|give|e-?mail|whatsapp|enter|confirm)";
  const BANK_WORDS = "(?:bank(?:ing)?(?: account)? (?:details|info(?:rmation)?|number|statements?|passbook|login)|(?:credit|debit) card|card (?:number|details)|cvv|otp|upi (?:id|pin)|net ?banking)";
  const BANK = new RegExp(`\\b${SEND}\\b[^.]{0,50}\\byour (?:\\S+ ){0,4}?${BANK_WORDS}\\b|\\b(?:candidates?|applicants?)\\b[^.]{0,40}\\b${SEND}\\b[^.]{0,40}\\b${BANK_WORDS}\\b`, "i");
  const ID_DOC = new RegExp(`\\b${SEND}\\b[^.]{0,60}\\b(aadhaa?r|pan card|passport|social security|ssn|driver'?s licen[cs]e|id proof)\\b`, "i");
  const CHAT = /\b(whats ?app|telegram)\b/i;
  const CHAT_US = /\b(your|resume|cv|hr|interview|apply|contact)\b|\bus (on|at|via)\b|\+?\d[\d\s-]{8,}\d/i;
  const FREE_MAIL = /[\w.+-]+@(gmail|yahoo|hotmail|outlook|rediffmail|protonmail|proton|aol|ymail)\.[a-z.]{2,6}\b/i;
  const EASY = /\bearn\b[^.]{0,30}\d[\d,]*\s?k?[^.\d]{0,15}\b(per|a|every|\/)\s?(day|week)\b|\bdaily (payouts?|payments?|income|earnings?)\b|\bguaranteed (income|job|placement|offer)\b|\bcopy[ -]paste\b|\b(quick|easy) money\b|\bunlimited earnings?\b/i;
  const NO_INTERVIEW = /\b(no|without( any)?) interviews?\b/i;
  const NO_PAY = /\bcommission[ -]only\b|\bunpaid\b(?=\s*(intern|role|position|work|trial|opportunity|training|[.,;)]|$))|\bno (stipend|salary)\b/i;

  // ---- Places -----------------------------------------------------------------------------------------------
  // [name, words in any case, words that need their capitals ("US", state codes)]
  const COUNTRIES = [
    ["India", /\b(india|bengaluru|bangalore|mumbai|delhi|hyderabad|chennai|pune|kolkata|noida|gurgaon|gurugram|ahmedabad|kochi|jaipur)\b/i],
    ["the United States", /\b(united states|usa|new york|san francisco|los angeles|seattle|boston|chicago|austin)\b|\bu\.s\./i, /\bUS\b|, (NY|TX|WA|MA|IL|CO|GA|FL|NC|VA|PA|NJ|OH|MI|AZ|MN|OR|MD|UT)\b/],
    ["the United Kingdom", /\b(united kingdom|england|scotland|london|manchester)\b/i, /\b(UK|GB)\b/],
    ["Canada", /\b(canada|toronto|vancouver|montreal)\b/i], ["Germany", /\b(germany|deutschland|berlin|munich|hamburg)\b/i],
    ["Australia", /\b(australia|sydney|melbourne|brisbane)\b/i], ["Singapore", /\bsingapore\b/i], ["Ireland", /\b(ireland|dublin)\b/i],
    ["the Netherlands", /\b(netherlands|amsterdam)\b/i], ["France", /\b(france|paris)\b/i], ["Spain", /\b(spain|madrid|barcelona)\b/i], ["Poland", /\b(poland|warsaw|krakow)\b/i],
    ["the United Arab Emirates", /\b(united arab emirates|dubai|abu dhabi|uae)\b/i], ["Japan", /\b(japan|tokyo)\b/i],
  ];
  const countriesIn = (s) => COUNTRIES.filter(([, re, exact]) => re.test(String(s || "")) || (exact && exact.test(String(s || "")))).map(([n]) => n);
  const CITY_ALIAS = { bangalore: "bengaluru", gurgaon: "gurugram", bombay: "mumbai", madras: "chennai", "new delhi": "delhi" };
  const city = (s) => Object.entries(CITY_ALIAS).reduce((t, [a, b]) => t.replace(new RegExp(`\\b${a}\\b`, "g"), b), AP.norm(s));
  const yes = (v) => /^\s*(yes|y|true)\b/i.test(v || "");
  const no = (v) => /^\s*(no|n|false)\b/i.test(v || "");

  const NO_SPONSOR = /\bno (visa )?sponsorship\b|\b(not|unable to|cannot|can'?t|won'?t|don'?t|doesn'?t)\b[^.]{0,40}\bsponsor|\bsponsorship\b[^.]{0,20}\b(not (available|offered|provided|possible)|unavailable)\b|\bwithout\b[^.]{0,30}\bsponsorship\b/i;
  const CITIZEN = /\bcitizens? only\b|\bmust be (a |an )?[\w. ]{0,14}\bcitizens?\b|\bcitizenship (is )?required\b|\b(active|current|obtain|hold)\b[^.]{0,30}\bclearance\b|\bclearance (is )?required\b/i;

  // ---- Years and degrees asked for -------------------------------------------------------------------------
  const YEARS = /(\d{1,2})\s*\+?\s*(?:(?:-|–|—|to)\s*\d{1,2}\s*)?\+?\s*(?:years?|yrs?)\b/gi;
  function yearsAsked(req) {
    let best = null;
    for (const { l } of req) {
      if (!/\d\s*\+?\s*(?:years?|yrs?) (?:of|in|with)\b|experience|exp\b|hands.on|background|working (with|in|as)|track record|minimum|at least/i.test(l) || /\b(our|we have|we've|company|founded|history|in business)\b/i.test(l)) continue;
      const nums = [...l.matchAll(YEARS)].map((m) => +m[1]).filter((n) => n <= 25);
      if (!nums.length) continue;
      const n = /\bor\b/i.test(l) ? Math.min(...nums) : Math.max(...nums); // "5 years, or a Master's and 2 years": the easier way in
      if (!best || n > best.n) best = { n, l };
    }
    return best;
  }
  const DEGREES = [[3, /\bph\.?\s?d\b|\bdoctora/i, "a PhD"], [2, /\bmaster'?s\b(?! (?:the|our|your|and maintain))|\bmasters?(?: degree| of (?:science|arts|technology|engineering|business))|\bm\.?\s?tech\b|\bm\.?\s?sc\b|\bmba\b|\bm\.?s\.?\s+(?:in|degree|or ph\.?d)\b|\bpost.?graduate/i, "a Master's degree"], [1, /\bbachelor'?s?\b|\bb\.?[sa]\.?(?=[\s,/)])|\bb\.?\s?tech\b|\bb\.?\s?sc\b|\bb\.?e\.?\s+(?:in|degree)\b|\bb\.?a\.?\s+(?:in|degree)\b|\bundergraduate degree|\b(?:college|university) degree/i, "a Bachelor's degree"]];
  const levelsIn = (s) => DEGREES.filter(([, re]) => re.test(String(s || "").replace(/[\u2018\u2019]/g, "'")));
  function degreeAsked(req) {
    for (const { l } of req) {
      if (/\bor (equivalent|similar|comparable|relevant)[^.]{0,30}experience|equivalent (work |practical )?experience|\bscrum master|\bmasters? of (your|the)\b/i.test(l)) continue;
      const lv = levelsIn(l).filter(([n]) => n > 1 || /degree|bachelor|b\.?\s?tech|b\.?\s?sc|b\.?e|b\.?s|b\.?a/i.test(l));
      if (lv.length) { const [n, , name] = lv[lv.length - 1]; return { n, name, l }; } // the lowest one accepted
    }
    return null;
  }

  // ---- The check ---------------------------------------------------------------------------------------------
  // keywords: the job's keywords as AP.matchKeywords returns them (left out: a quick read of the post).
  // seen: what AP.noteSeen returned. fields: labels of the form's boxes, when a form is open.
  // Returns { verdict, title, line, reasons: [{ id, level, title, detail, quote }], unknown: [] }.
  // level: "stop" (enough to skip on its own), "warn" (counts toward the verdict) or "good".
  AP.checkJob = function ({ job, profile = {}, keywords = null, ledger = [], seen = {}, fields = [], now = Date.now() }) {
    const reasons = [], unknown = [];
    const text = String((job && job.description) || "");
    const lines = sentences(text);
    const add = (id, points, title, detail = "", quote = "") => reasons.push({ id, level: points >= 9 ? "stop" : points > 0 ? "warn" : "good", points, title, detail, quote: quote ? clip(quote) : "" });

    // 1. Money, bank details and other signs of a scam.
    const fee = find(lines, FEE, (s) => TO_YOU.test(s) && !THEIR_WORK.test(s)) || find(lines, PAY_US);
    if (fee) add("money", 9, "It asks you to pay", "A real employer doesn't charge you to apply, train or join.", fee);
    const mule = find(lines, MULE);
    if (mule) add("mule", 9, "It wants you to move money or parcels", "This is a common way to pull people into fraud.", mule);
    const bank = find(lines, BANK);
    if (bank) add("bank", 9, "It asks for bank or card details", "Nobody needs these before you have a signed offer.", bank);
    const FORM_BANK = new RegExp(`\\b${BANK_WORDS}\\b|\\b(bank account|account number|ifsc|iban|routing number)\\b`, "i");
    const bankField = fields.find((l) => FORM_BANK.test(l));
    if (bankField && !bank) add("bank-field", 9, "The form asks for bank or card details", "Nobody needs these before you have a signed offer. Leave it empty.", bankField);
    const scam = [];
    const sign = (id, title, detail, quote) => { scam.push(id); add(id, 2, title, detail, quote); };
    const idDoc = find(lines, ID_DOC, (s) => !/\b(joining|onboarding|after|upon|offer|travel|valid passport)\b/i.test(s));
    const idField = fields.find((l) => /\b(aadhaa?r|pan (card|number)|passport (number|no)|social security|ssn)\b/i.test(l));
    if (idDoc || idField) sign("id", `${idDoc ? "It" : "The form"} asks for an ID number or document`, "Share these only after an offer, with a company you have checked.", idDoc || idField);
    const chat = find(lines, CHAT, (s) => CHAT_US.test(s));
    if (chat) sign("chat", "It moves you to WhatsApp or Telegram", "Some small companies do this, and so do most job scams. Look the company up first.", chat);
    const mail = lines.find((s) => FREE_MAIL.test(s));
    if (mail) sign("mail", "The contact is a personal email address", `${FREE_MAIL.exec(mail)[0]} isn't a company address. Check that the company lists this job on its own site.`);
    const easy = find(lines, EASY) || lines.find((s) => NO_INTERVIEW.test(s) && !WARNS_OF_FRAUD.test(s));
    if (easy) sign("easy", "It promises easy money or a job without an interview", "Real jobs rarely do.", easy);
    if (scam.length >= 3) add("scam", 9, "Several signs of a scam together", "Any one of them can be innocent. Three or more rarely are.");

    // 2. Is the job still open?
    if (job && job.closed) add("closed", 9, "It's closed", "The page says it no longer takes applications.");
    const until = job && job.validThrough;
    if (until && until < now - DAY && !(job && job.closed)) add("ended", 3, `Its closing date was ${day(until)}`, "Check that it's still open before you fill anything in.");
    // The oldest date known: the post's own, or the day you first came across it.
    const posted = job && job.postedAt && job.postedAt <= now + DAY ? job.postedAt : null;
    const first = [posted, seen.firstAt].filter(Boolean).sort((a, b) => a - b)[0];
    const age = first ? Math.max(0, Math.floor((now - first) / DAY)) : null;
    const how = first && first === posted ? `Posted ${age ? `${plural(age, "day")} ago` : "today"}` : `You first saw it ${plural(age, "day")} ago`;
    if (age != null && age >= 30) add("old", age >= 120 ? 3 : age >= 60 ? 2 : 1, how, age >= 60 ? "Jobs open this long are often filled, on hold, or never taken down." : "Many jobs have a shortlist by now, so apply soon if you want it.");
    else if (posted && !job.closed) add("fresh", 0, how, job.reposted ? "" : "Still early.");
    if (!posted) unknown.push("when it was posted");
    if (seen.earlier) add("repost", 2, "The same job was up before", `You saw it on ${day(seen.earlier)} under another link. It may be hard to fill, or always open to collect resumes.`);
    else if (job && job.reposted) add("repost", 1, "It has been reposted", "It may be hard to fill, or always open to collect resumes. Its real age is older than the date shown.");

    // 3. Have you applied already?
    const ck = AP.companyKey((job && job.company) || "");
    const before = ck ? ledger.filter((a) => a.job && AP.companyKey(a.job.company || "") === ck).sort((a, b) => b.at - a.at) : [];
    const same = before.find((a) => sameTitle(a.job.title, job.title));
    if (same) add("applied", now - same.at < 180 * DAY ? 5 : 1, `You applied to this on ${day(same.at)}`, "It's in your History, with what you answered.");

    // 4. Must-haves you don't meet.
    const req = AP.readPost(text).filter((x) => x.kind !== "nice");
    const asked = yearsAsked(req);
    const have = parseFloat(String(profile.yearsExperience || "").replace(",", "."));
    if (asked && Number.isNaN(have)) unknown.push(`the ${plural(asked.n, "year")} of experience it asks for (yours isn't in your profile)`);
    else if (asked) {
      const gap = asked.n - have;
      if (gap <= 0) add("years", 0, `You have the experience it asks for`, `${plural(asked.n, "year")} asked, ${have} in your profile.`);
      else add("years", gap <= 1 || have >= asked.n * 0.66 ? 1 : gap <= 3 ? 2 : gap < 5 ? 3 : 5, `It asks for ${asked.n}+ years, you have ${have}`, gap <= 3 ? "Employers often bend on this when the rest fits." : "That's a big gap, so expect to be screened out.", asked.l);
    }

    const kws = (keywords || AP.matchKeywords(AP.quickJob(job || {}).keywords, profile.resumeText || "", profile)).filter((k) => k.importance !== "nice" && k.category !== "soft");
    const haveText = `${AP.factsText(profile)}`;
    const got = kws.filter((k) => k.where !== "missing" || AP.hasKeyword(haveText, k));
    // "PyTorch or scikit-learn" is one requirement: having either is enough.
    const optional = (k) => req.some(({ l }) => AP.hasKeyword(l, k) && /\bor\b|\//i.test(l) && got.some((g) => AP.hasKeyword(l, g)));
    const miss = kws.filter((k) => !got.includes(k) && !optional(k));
    const total = got.length + miss.length;
    const thin = text.trim().length < 200 && total < 4; // a short post that still names its requirements can be judged
    if (!haveText.trim()) unknown.push("your skills (your profile is empty)");
    else if (total < 4) unknown.push("your skills against it (the post names few)");
    else {
      const share = got.length / total, names = list(miss.map((k) => k.term));
      if (share >= 0.7) add("skills", 0, `You show ${got.length} of its ${total} main keywords`, miss.length ? `Not in your profile: ${names}.` : "");
      else add("skills", share >= 0.5 ? 1 : share >= 0.3 ? 2 : 4, `You show only ${got.length} of its ${total} main keywords`, `Not in your profile: ${names}. If you have any of these, add them to your profile.`);
    }

    const deg = degreeAsked(req);
    const mine = Math.max(0, ...levelsIn(profile.degree).map(([n]) => n));
    if (deg && !profile.degree) unknown.push(`${deg.name} (yours isn't in your profile)`);
    else if (deg && mine && mine < deg.n) add("degree", deg.n === 3 ? 4 : 2, `It asks for ${deg.name}`, `Your profile says ${profile.degree}.`, deg.l);
    else if (deg && mine === deg.n && !/\bintern|trainee|graduate|student/i.test((job && job.title) || "")) {
      const done = Date.parse(profile.graduationDate || "");
      if (done > now + 60 * DAY) add("degree", 1, `It asks for ${deg.name}, and yours isn't finished yet`, `Your profile says ${profile.graduationDate}. Ask whether they take final-year students.`, deg.l);
    }

    // 5. Where it is, and whether you may work there.
    const loc = String((job && job.location) || "");
    const remote = /\bremote\b/i.test(loc) || /\b(fully|100%|completely) remote\b|\bremote (role|position|job|first)\b/i.test(text);
    const at = countriesIn(loc), home = countriesIn(profile.country)[0] || String(profile.country || "").trim();
    const allowed = countriesIn(profile.workAuthorization);
    const abroad = at.length && home && !at.includes(home) && !at.some((c) => allowed.includes(c)) ? at[0] : null;
    const noVisa = lines.find((s) => NO_SPONSOR.test(s.replace(/[\u2018\u2019]/g, "'")) && !/\bexport\b/i.test(s)); // "sponsorship for an export license" is not a visa
    const citizen = find(lines, CITIZEN, (s) => !/\b(encouraged|preferred|a plus|nice to have|desirable|ideally)\b/i.test(s));
    if (noVisa && (abroad || yes(profile.needsSponsorship))) add("visa", 9, "It won't sponsor a visa", abroad ? `The job is in ${abroad}, and your profile says you're in ${home}.` : "Your profile says you need sponsorship.", noVisa);
    else if (abroad && remote) add("abroad", 1, `It's remote, but based in ${abroad}`, `Ask whether they hire people in ${home}.`);
    else if (abroad) add("abroad", no(profile.willingToRelocate) ? 4 : 2, `It's in ${abroad}, and you're in ${home}`, no(profile.willingToRelocate) ? "Your profile says you won't relocate." : "You would probably need a visa. Ask about sponsorship early.");
    else if (loc && profile.city && !remote && no(profile.willingToRelocate) && !city(loc).includes(city(profile.city)) && AP.norm(loc) !== AP.norm(profile.country)) add("move", 2, `It's in ${clip(loc, 60)}, and you're in ${profile.city}`, "Your profile says you won't relocate.");
    if (citizen) {
      const mineToo = /citizen/i.test(profile.workAuthorization || "") && !abroad && !/clearance/i.test(citizen);
      if (!mineToo) add("citizen", abroad ? 9 : 2, "It's limited to citizens or cleared people", abroad ? `Your profile says you're in ${home}.` : "Check that you qualify.", citizen);
    }
    if (!loc) unknown.push("where it is");

    // 6. Pay.
    const pay = lines.find((s) => NO_PAY.test(s) && !/\b(not|isn'?t|never) (an? )?(unpaid|commission)/i.test(s));
    if (pay) add("pay", 2, "It's unpaid or commission only", "Make sure that works for you.", pay);

    // The verdict.
    const stops = reasons.filter((r) => r.level === "stop");
    const warns = reasons.filter((r) => r.level === "warn").sort((a, b) => b.points - a.points);
    const good = reasons.filter((r) => r.level === "good");
    const points = warns.reduce((n, r) => n + r.points, 0);
    const verdict = stops.length || points >= 6 ? "skip" : thin ? "unknown" : points >= 2 ? "maybe" : "apply";
    const top = [...stops, ...warns];
    const line = {
      skip: stops.length ? `${stops[0].title}.` : `${plural(warns.length, "thing")} count${warns.length === 1 ? "s" : ""} against it.`,
      maybe: `${plural(warns.length, "thing")} to weigh up first.`,
      apply: good.some((r) => r.id === "skills" || r.id === "years") ? "No warning signs found, and you match what it asks for." : "No warning signs found, but the post says little to check your fit against.",
      unknown: "The job description is missing or too short to judge.",
    }[verdict];
    return { verdict, title: { apply: "Worth applying", maybe: "Maybe", skip: "Probably skip", unknown: "Can't tell yet" }[verdict], line, reasons: [...top, ...good], unknown: thin ? [] : unknown, points };
  };

  if (typeof module !== "undefined" && module.exports) module.exports = AP;
})(typeof globalThis !== "undefined" ? globalThis : this);
