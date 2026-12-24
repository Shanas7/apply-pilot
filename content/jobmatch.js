// Job match: what a job post asks for, where each of its keywords shows up in your resume,
// and the checks behind suggested resume edits. Plain functions shared by the review panel
// and the options page. Nothing here calls the network.
(function (root) {
  const AP = root.AP;
  if (!AP || AP.__jobmatch) return;
  AP.__jobmatch = true;

  const hash = (s) => { let h = 2166136261; for (const ch of String(s)) h = Math.imul(h ^ ch.codePointAt(0), 16777619) >>> 0; return h.toString(36); };
  AP.hash = hash;
  const clip = (s, n) => {
    s = String(s || "").replace(/\s+/g, " ").trim();
    return s.length > n ? s.slice(0, n - 1).replace(/\s+\S*$/, "") + "…" : s;
  };
  const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1).toLowerCase() : "");
  const escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

  // ---- Finding a keyword in text ------------------------------------------------------
  // Same length as the input, so a position found in it is a position in the original:
  // lower case, no accents, straight quotes, and - / _ read as spaces.
  function lite(s) {
    let out = "";
    for (const c of String(s || "")) {
      if (c.length > 1) { out += c; continue; }
      if (/[\u2010-\u2015\u2212_/-]/.test(c)) { out += " "; continue; }
      if (c === "\u2019" || c === "\u2018") { out += "'"; continue; }
      const l = c.toLowerCase();
      if (l.length !== 1) { out += c; continue; }
      const base = l.normalize("NFKD")[0];
      out += base && base.length === 1 ? base : l;
    }
    return out;
  }
  AP.lite = lite;

  // A whole-word pattern for one spelling: "Kubernetes" finds "kubernetes,"; "fine-tuning" finds
  // "fine tuning" and "finetuning"; "Python" does not find "Pythonic". Very short words ("R", "Go",
  // "ML") and terms marked cs only match with the same letter case.
  const reCache = new Map();
  function termRe(form, cs) {
    const raw = String(form || "").trim();
    const exact = !!cs || /^[A-Za-z]{1,2}$/.test(raw);
    const key = (exact ? "=" : "") + raw;
    if (reCache.has(key)) return reCache.get(key);
    let re = null;
    if (raw) {
      if (exact) {
        re = new RegExp(`(?<![A-Za-z0-9])${raw.split(/\s+/).map(escRe).join("\\s*")}(?![A-Za-z0-9+#])`, "g");
      } else {
        let t = lite(raw).replace(/\s+/g, " ").trim();
        if (t.length > 3 && /[a-rt-z]s$/.test(t)) t = t.slice(0, -1); // "LLMs" also finds "LLM", and the other way round
        if (t) re = new RegExp(`(?<![a-z0-9])${t.split(" ").map(escRe).join("\\s*")}${/[a-z]$/.test(t) ? "(?:e?s)?" : ""}(?![a-z0-9+#])`, "g");
      }
    }
    reCache.set(key, re);
    return re;
  }

  let memoSrc = null, memoLow = "";
  const lower = (s) => { if (s !== memoSrc) { memoSrc = s; memoLow = lite(s); } return memoLow; };

  // Every place a keyword, or another spelling of it, appears: [[start, end], ...] in the original text.
  AP.findKeyword = function (text, k) {
    const src = String(text || "");
    if (!src || !k || !k.term) return [];
    const out = [];
    for (const form of [k.term, ...(k.variants || [])]) {
      const raw = String(form || "").trim();
      const re = termRe(raw, k.cs);
      if (!re) continue;
      const hay = k.cs || /^[A-Za-z]{1,2}$/.test(raw) ? src : lower(src);
      re.lastIndex = 0;
      for (let m; (m = re.exec(hay)); ) {
        if (!m[0].length) { re.lastIndex++; continue; }
        out.push([m.index, m.index + m[0].length]);
      }
    }
    return out.sort((a, b) => a[0] - b[0]);
  };
  AP.hasKeyword = (text, k) => AP.findKeyword(text, k).length > 0;

  // Everything you told ApplyPilot about yourself as one text. withResume:false leaves the resume text out.
  AP.factsText = (p, { withResume = true } = {}) => Object.entries(p || {})
    .filter(([k, v]) => typeof v === "string" && v.trim() && (withResume || k !== "resumeText"))
    .map(([, v]) => v).join("\n");

  // Where each job keyword stands for you: in your resume, only elsewhere in your profile, or nowhere.
  AP.matchKeywords = function (keywords, resumeText, profile) {
    const other = AP.factsText(profile, { withResume: false });
    return (keywords || []).filter((k) => k && k.term).map((k) => ({
      ...k,
      where: AP.hasKeyword(resumeText, k) ? "resume" : AP.hasKeyword(other, k) ? "profile" : "missing",
    }));
  };
  // Required keywords count twice as much as nice-to-haves.
  AP.matchScore = function (list) {
    let got = 0, all = 0;
    for (const k of list || []) {
      const w = k.importance === "nice" ? 1 : 2;
      all += w;
      if (k.where === "resume") got += w;
    }
    return all ? Math.round((got / all) * 100) : 0;
  };

  // ---- Jobs: identity and the saved AI reading ----------------------------------------------
  AP.jobKey = function (job) {
    if (!job) return "";
    if (job.id) return `id:${job.id}`;
    let u = "";
    try { const x = new URL(job.url); u = x.hostname + x.pathname.replace(/\/(apply|application)\/?$/, "").replace(/\/$/, ""); } catch { /* no usable link */ }
    return `j:${hash(u || `${AP.companyKey(job.company || "")}|${AP.norm(job.title || "")}`)}`;
  };
  AP.sameJob = function (a, b) {
    if (!a || !b) return false;
    if (AP.jobKey(a) === AP.jobKey(b)) return true;
    const ca = AP.companyKey(a.company || ""), cb = AP.companyKey(b.company || "");
    return !!ca && ca === cb && AP.similarity(a.title || "", b.title || "") >= 0.6;
  };
  // The AI summary and keywords for a job are kept, so the same job isn't read (or paid for) twice.
  AP.loadJobInfo = async function (job) {
    const key = AP.jobKey(job);
    if (!key) return null;
    const { jobInfo = {} } = await AP.get("jobInfo");
    return jobInfo[key] || null;
  };
  AP.saveJobInfo = async function (job, info) {
    const key = AP.jobKey(job);
    if (!key) return;
    const { jobInfo = {} } = await AP.get("jobInfo");
    jobInfo[key] = { ...info, at: Date.now(), title: job.title || "", company: job.company || "" };
    const keep = Object.entries(jobInfo).sort((a, b) => (b[1].at || 0) - (a[1].at || 0)).slice(0, 40);
    await AP.set({ jobInfo: Object.fromEntries(keep) });
  };
  // The tailored resume saved for this job, if any (newest first, only ones you left attached).
  AP.findVersion = function (versions, job) {
    if (!job || !versions || !versions.length) return null;
    const key = AP.jobKey(job);
    const live = versions.filter((v) => v && v.attach !== false && v.pdf).sort((a, b) => (b.at || 0) - (a.at || 0));
    return live.find((v) => v.jobKey === key) || live.find((v) => AP.sameJob(v.job || {}, job)) || null;
  };

  // ---- A quick read of a job post, without AI ---------------------------------------------
  // "Term|other spelling|..." separated by ";". A leading "=" means letter case matters.
  const GROUPS = {
    tool: "Python;Java;JavaScript|JS;TypeScript;C++;C#;.NET|dotnet;Golang;Rust;Ruby;PHP;Kotlin;Scala;MATLAB;SQL;NoSQL;Bash|shell scripting;PowerShell;HTML|HTML5;CSS|CSS3;SAS;VBA;=Excel|MS Excel|Microsoft Excel;"
      + "PyTorch;TensorFlow;Keras;scikit-learn|sklearn;XGBoost;LightGBM;Pandas;NumPy;SciPy;Matplotlib;=Spark|PySpark|Apache Spark;Hadoop;Hive;Kafka;Airflow;dbt;Databricks;Snowflake;BigQuery;Redshift;Tableau;Power BI|PowerBI;Looker;"
      + "MLflow;Kubeflow;Hugging Face|HuggingFace;LangChain;LlamaIndex;Pinecone;FAISS;OpenCV;MONAI;ONNX;CUDA;Jupyter;AWS|Amazon Web Services;Azure;GCP|Google Cloud;SageMaker;=Lambda|AWS Lambda;EC2;S3;Docker;Kubernetes|K8s;"
      + "Terraform;Ansible;Jenkins;GitHub Actions;GitLab;Git;Linux;Helm;Prometheus;Grafana;Elasticsearch;Redis;RabbitMQ;PostgreSQL|Postgres;MySQL;MongoDB;SQL Server|MSSQL;=Oracle;SQLite;DynamoDB;Cassandra;Neo4j;"
      + "React|React.js|ReactJS;React Native;Angular;Vue|Vue.js;Next.js|NextJS;Node.js|NodeJS;Express.js|ExpressJS;Django;Flask;FastAPI;Spring Boot;Ruby on Rails;Laravel;Tailwind;Redux;GraphQL;gRPC;Flutter;iOS;Android;"
      + "Figma;Adobe XD;Photoshop;Illustrator;Jira;Confluence;Salesforce;SAP;HubSpot;Google Analytics;Postman;Selenium;Cypress;Playwright;Jest;JUnit;pytest;AutoCAD;SolidWorks",
    skill: "Machine learning|ML;Deep learning;AI|artificial intelligence;NLP|natural language processing;Computer vision;LLM|large language model;RAG|retrieval-augmented generation;Generative AI|GenAI;Prompt engineering;Fine-tuning;Transformers;"
      + "Reinforcement learning;Time series;Forecasting;Recommendation systems|recommender systems;Embeddings;Vector database|vector DB;Statistics|statistical;A/B testing|experimentation;Data visualization|data visualisation;Data analysis|data analytics;"
      + "ETL|ELT;Data pipeline;Data modeling|data modelling;Data engineering;Data warehouse|data warehousing;Feature engineering;MLOps;DevOps;CI/CD|continuous integration;Microservices;REST|RESTful;API design|APIs;System design;Distributed systems;"
      + "Data structures;Algorithms;Object-oriented programming|OOP;Design patterns;Unit testing;Test automation|automated testing;TDD|test-driven development;Agile;Scrum;Kanban;Cloud computing;Serverless;Cybersecurity|information security;"
      + "Product management;Project management;Roadmap;User research;UX|user experience;UI design;Wireframing|wireframes;Prototyping;Accessibility|WCAG;SEO;SEM;Content marketing;Copywriting;Market research;Financial modeling|financial modelling;Budgeting;CRM;B2B;SaaS",
    domain: "Healthcare|health care;Medical imaging;Clinical;HIPAA;HL7;FHIR;EHR|EMR|electronic health records;ICD-10;GDPR;Fintech;Banking;Payments;E-commerce|ecommerce;Insurance;Supply chain;Logistics;Retail;Telecom;Automotive;Edtech;"
      + "Biotech|biotechnology;Pharma|pharmaceutical;Genomics;Bioinformatics;Gaming;Robotics;IoT|internet of things;Blockchain;Embedded systems",
    qualification: "Bachelor's degree|bachelor's|bachelors|B.Tech|BTech|B.E.|B.Sc|BSc;Master's degree|master's|masters|M.Tech|MTech|M.Sc|MSc;PhD|Ph.D.|doctorate;MBA;Computer Science;PMP;CFA;CPA;AWS Certified;Security clearance",
    soft: "Communication;Leadership;Mentoring|mentorship;Cross-functional;Stakeholder management|stakeholders;Problem solving",
  };
  let DICT = null;
  const dict = () => DICT || (DICT = Object.entries(GROUPS).flatMap(([category, s]) => s.split(";").map((e) => {
    const cs = e.startsWith("=");
    const [term, ...variants] = e.replace(/^=/, "").split("|").map((x) => x.trim());
    return cs ? { term, variants, category, cs } : { term, variants, category };
  })));

  // Lines of a job post: bullets and sentences, without their bullet marks.
  const SENTENCE = /(?<=[.!?;])(?<!\b(?:e\.g|i\.e|vs|approx|incl|Dr|Mr|Ms|Mrs|St)\.)\s+(?=[A-Z(\d])/;
  const CLAUSE = /(?<=;)\s+|(?<=[.!?])(?<!\b(?:e\.g|i\.e|vs|approx|incl|Dr|Mr|Ms|Mrs|St)\.)\s+(?=[A-Z(\d])/;
  function jobLines(text) {
    const out = [];
    for (let line of String(text || "").replace(/\r/g, "").split(/\n+/)) {
      line = line.replace(/^[\s•●▪◦‣*·–—-]+/, "").trim();
      if (!line) continue;
      // "Python; SQL; medical imaging a plus": only the last part is a nice-to-have, so such lines are split into clauses.
      const parts = C_NICE.test(line) ? line.split(CLAUSE) : line.length > 200 ? line.split(SENTENCE) : [line];
      for (const p of parts) { const t = p.trim().replace(/;$/, ""); if (t.length > 2) out.push(t); }
    }
    return out;
  }
  // Section headings: the whole line ("Requirements", "Nice to have:"), or any line ending in ":" that starts like one.
  const HEADS = [
    ["nice", /^(nice.to.haves?|preferred( qualifications| skills| experience)?|bonus( points)?|good.to.haves?|pluses|(it'?s )?a plus|desired( skills| qualifications)?|extra credit|additional (qualifications|skills))/i],
    ["must", /^(((minimum|basic|required|essential|key|technical|core)\s+)?(qualifications|requirements|skills|experience)(\s*(&|and)\s*(qualifications|requirements|skills|experience))?|what you('ll| will)? (need|bring)|must.haves?|who you are|about you|what we('re| are) looking for|you (have|should have|bring)|your profile|(the )?ideal candidate)/i],
    ["do", /^((key |main |your )?responsibilities|what you('ll| will)( be)? (do|doing|work on)|the role|your role|role overview|(a )?day.to.day|duties|about the (role|job|position)|job description|in this role|what the job involves)/i],
    ["stop", /^(benefits|perks|what we offer|why (join|work)|about\b|compensation|salary|pay range|equal (opportunity|employment)|eeo|how to apply|our (values|mission|culture)|life at)/i],
  ];
  function heading(l) {
    if (l.length > 70) return null;
    const colon = /:\s*$/.test(l);
    const bare = l.replace(/[\s:?!.]+$/, "");
    for (const [kind, re] of HEADS) {
      const m = re.exec(bare);
      if (m && (colon || m[0].length === bare.length || (kind === "stop" && bare.split(/\s+/).length <= 4))) return kind;
    }
    return null;
  }
  const C_NICE = /\b(a plus|plus\b|preferred|nice to have|bonus|ideally|good to have|desirable|an advantage|advantageous)/i;
  const C_MUST = /(\d+\+?\s*(?:(?:-|–|to)\s*\d+\s*)?\+?\s*(years?|yrs)|^(experience|exposure|background|understanding|fluency|comfort)\b|experience (with|in|of|using|\w+ing)\b|proficien|knowledge of|familiar(ity)? with|expertise|\bstrong\b|degree in|bachelor|master'?s|\bmust\b|required|hands.on|ability to|skilled in|solid understanding|working knowledge|track record)/i;
  const C_DO = /^(you will|you'll|build|design|develop|lead|own|work (closely )?with|collaborate|drive|create|manage|implement|analy[sz]e|deploy|maintain|partner|support|deliver|write|research|improve|define|ship|mentor|translate)\b/i;
  const WATCH = /\b(contract(ual)? (role|position|basis)|fixed.term|temporary|on.call|night shift|rotational shift|shift work|travel (up to|required|\d)|security clearance|clearance required|relocation (is )?required|no (visa )?sponsorship|not (able to )?sponsor|unable to sponsor|must be (a )?(us |u\.s\. )?citizen|commission.only|unpaid)\b/i;
  const SALARY = /(?:₹|\$|€|£|\b(?:INR|USD|EUR|GBP|Rs\.?))\s?\d[\d,.]*\s?(?:LPA|lpa|lakhs?|million|cr|k|K|L|M)?(?:\s?(?:-|–|to)\s?(?:₹|\$|€|£|(?:INR|USD|EUR|GBP|Rs\.?)\s?)?\d[\d,.]*\s?(?:LPA|lpa|lakhs?|million|cr|k|K|L|M)?)?(?:\s?(?:\/|per|a)\s?(?:year|yr|annum|month|hour|hr))?|\b\d{1,3}(?:\.\d)?\s?(?:-|–|to)\s?\d{1,3}(?:\.\d)?\s?(?:LPA|lpa|lakhs?)\b/;
  const STOP_ACRO = new Set("US USA UK EU EEO EOE HR PTO WFH CEO CTO CFO COO CMO VP SVP OTE LPA CTC INR USD EUR GBP AM PM IST PST EST CET GMT UTC NA ASAP TBD FAQ LLC INC LTD PVT JD BA BS MS MA IT OR AND THE FOR WITH OUR YOU ALL NEW API APIS KPI KPIS OKR OKRS LINKEDIN YOUTUBE IPHONE".split(" "));

  AP.postLines = jobLines;
  // Each line of a post with what it is: "must", "nice", "do" or "info". Benefits and company blurbs are left out.
  AP.readPost = function (text) {
    const tagged = [];
    let sec = null;
    for (const l of jobLines(text)) {
      const h = heading(l);
      if (h) { sec = h; continue; }
      if (sec === "stop") continue;
      tagged.push({ l, kind: C_NICE.test(l) ? "nice" : sec || (C_MUST.test(l) ? "must" : C_DO.test(l) ? "do" : "info") });
    }
    return tagged;
  };

  AP.quickJob = function (job) {
    const text = String((job && job.description) || "");
    const tagged = AP.readPost(text);
    const pick = (kind, n) => tagged.filter((x) => x.kind === kind).slice(0, n).map((x) => clip(x.l, 170));
    const lead = tagged.find((x) => /\b(hiring|looking for|seeking|join|we are|we're|you will|as an?)\b/i.test(x.l)) || tagged[0];
    const all = `${job.title || ""}\n${job.location || ""}\n${text}`;
    const years = (text.match(/\d{1,2}\s*\+?\s*(?:(?:-|–|to)\s*\d{1,2}\s*)?\+?\s*(?:years?|yrs)/i) || [])[0];
    const level = ((job.title || "").match(/\b(intern(ship)?|junior|associate|mid.level|senior|lead|staff|principal|head|director|manager)\b/i) || [])[0];
    const mode = (all.match(/\b(fully remote|remote|hybrid|on.?site|in.office)\b/i) || [])[0];
    const summary = {
      one_line: lead ? clip(lead.l, 220) : "",
      what_you_do: pick("do", 4),
      must_have: pick("must", 6),
      nice_to_have: pick("nice", 4),
      seniority: [cap(level), years ? years.replace(/\s+/g, " ").trim() : ""].filter(Boolean).join(" · "),
      work_mode: [mode && !new RegExp(escRe(mode), "i").test(job.location || "") ? cap(mode) : "", job.location].filter(Boolean).join(" · "),
      salary: ((all.match(SALARY) || [])[0] || "").trim(),
      watch_outs: tagged.filter((x) => WATCH.test(x.l)).slice(0, 3).map((x) => clip(x.l, 150)),
    };

    // Keywords: terms from the built-in list that the post mentions, plus tool-like names in its requirements.
    const found = new Map();
    tagged.forEach((x, i) => {
      for (const k of dict()) {
        if (!AP.hasKeyword(x.l, k)) continue;
        const f = found.get(k.term) || { k, at: i, kinds: new Set() };
        f.kinds.add(x.kind);
        found.set(k.term, f);
      }
    });
    const kws = [...found.values()].map(({ k, at, kinds }) => ({ ...k, importance: [...kinds].every((t) => t === "nice") ? "nice" : "must", _at: at }));
    const company = AP.norm(job.company || "");
    const extra = new Map();
    tagged.forEach((x, i) => {
      if (x.kind !== "must" && x.kind !== "nice") return;
      for (const m of x.l.matchAll(/\b([A-Z][a-z]+(?:[A-Z][a-z0-9]+)+|[A-Z]{2,6}\d{0,4}|[A-Z][a-z]*\d+[A-Za-z]*)\b/g)) {
        const t = m[1];
        if (STOP_ACRO.has(t.toUpperCase()) || (company && company.includes(t.toLowerCase())) || extra.has(t)) continue;
        if (kws.some((k) => AP.hasKeyword(t, k))) continue;
        extra.set(t, { term: t, variants: [], category: "tool", importance: x.kind, _at: i + 0.5 });
      }
    });
    kws.push(...[...extra.values()].slice(0, 6));
    kws.sort((a, b) => (a.importance === b.importance ? a._at - b._at : a.importance === "must" ? -1 : 1));
    return { source: "quick", summary, keywords: kws.slice(0, 30).map(({ _at, ...k }) => k) };
  };

  // ---- Resume edits ------------------------------------------------------------------------
  // Word-level difference between two texts: [{t: "same"|"del"|"ins", s}].
  AP.wordDiff = function (a, b) {
    const tok = (s) => String(s || "").match(/[\p{L}\p{N}_]+\s*|[^\p{L}\p{N}_\s]\s*|\s+/gu) || [];
    const A = tok(a), B = tok(b);
    let s = 0;
    while (s < A.length && s < B.length && A[s] === B[s]) s++;
    let e = 0;
    while (e < A.length - s && e < B.length - s && A[A.length - 1 - e] === B[B.length - 1 - e]) e++;
    const a2 = A.slice(s, A.length - e), b2 = B.slice(s, B.length - e);
    const out = [];
    const push = (t, x) => { const last = out[out.length - 1]; if (last && last.t === t) last.s += x; else out.push({ t, s: x }); };
    A.slice(0, s).forEach((x) => push("same", x));
    const n = a2.length, m = b2.length;
    if (n * m > 250000) { a2.forEach((x) => push("del", x)); b2.forEach((x) => push("ins", x)); }
    else {
      const L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
      for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a2[i] === b2[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
      let i = 0, j = 0;
      while (i < n && j < m) {
        if (a2[i] === b2[j]) { push("same", a2[i]); i++; j++; }
        else if (L[i + 1][j] >= L[i][j + 1]) push("del", a2[i++]);
        else push("ins", b2[j++]);
      }
      while (i < n) push("del", a2[i++]);
      while (j < m) push("ins", b2[j++]);
    }
    A.slice(A.length - e).forEach((x) => push("same", x));
    // A lone space between two changes reads better as part of them: "ML" -> "machine learning", not a patchwork.
    const tidy = [];
    out.forEach((p, i) => {
      if (p.t === "same" && /^\s*$/.test(p.s) && i > 0 && i < out.length - 1 && out[i - 1].t !== "same" && out[i + 1].t !== "same") {
        tidy.push({ t: "del", s: p.s }, { t: "ins", s: p.s });
      } else tidy.push({ ...p });
    });
    const merged = [];
    for (let i = 0; i < tidy.length; ) {
      if (tidy[i].t === "same") { merged.push(tidy[i++]); continue; }
      let del = "", ins = "";
      while (i < tidy.length && tidy[i].t !== "same") { if (tidy[i].t === "del") del += tidy[i].s; else ins += tidy[i].s; i++; }
      if (del) merged.push({ t: "del", s: del });
      if (ins) merged.push({ t: "ins", s: ins });
    }
    return merged;
  };

  // Where the passage an edit replaces is in the resume: exact first, then allowing other spacing
  // or a different bullet mark.
  const BULLET = /^[-•*●▪◦–]\s*/;
  function locate(text, original) {
    const src = String(text || ""), o = String(original || "").trim();
    if (o.length < 6) return null;
    const i = src.indexOf(o);
    if (i >= 0) return { start: i, end: i + o.length };
    const words = o.replace(BULLET, "").split(/\s+/).filter(Boolean);
    if (!words.length) return null;
    const m = new RegExp(words.map(escRe).join("\\s+")).exec(src);
    return m ? { start: m.index, end: m.index + m[0].length } : null;
  }
  AP.locateEdit = locate;
  // A replacement keeps the bullet style of the passage it replaces.
  const fixBullet = (found, text) => (BULLET.test(text) && !BULLET.test(found) ? text.replace(BULLET, "") : text);
  AP.editText = (e) => (e.final != null ? e.final : e.replacement) || "";

  const quoteList = (a) => {
    const q = a.map((t) => `“${t}”`);
    return q.length <= 2 ? q.join(" and ") : `${q.slice(0, -1).join(", ")} and ${q[q.length - 1]}`;
  };
  // "medical imaging" is backed by "medical images": every word of a multi-word keyword starts like a word you wrote.
  function looselyBacked(k, factWords) {
    return [k.term, ...(k.variants || [])].some((form) => {
      const words = lite(form).match(/[a-z0-9+#]+/g) || [];
      if (words.length < 2) return false;
      return words.every((w) => {
        if (w.length < 4) return factWords.has(w);
        const p = w.slice(0, Math.max(4, w.length - 3));
        for (const f of factWords) if (f.startsWith(p)) return true;
        return false;
      });
    });
  }
  function backed(cited, facts) {
    const quote = AP.citedValue(cited);
    const t = AP.tokens(quote);
    if (!t.length) return true;
    const F = new Set(AP.tokens(facts));
    return t.filter((x) => F.has(x)).length / t.length >= 0.8 || AP.norm(facts).includes(AP.norm(quote));
  }

  // Can this edit be applied, and does it stay true to your profile? We check; we don't take the model's word.
  AP.checkEdit = function (edit, { resume = "", profile = {}, keywords = [] } = {}) {
    const facts = `${AP.factsText(profile)}\n${resume}`;
    const at = locate(resume, edit.original);
    const was = at ? resume.slice(at.start, at.end) : String(edit.original || "");
    const text = AP.editText(edit);
    const byTerm = new Map(keywords.map((k) => [String(k.term).toLowerCase(), k]));
    const added = new Map();
    for (const term of edit.keywords || []) if (term) added.set(String(term).toLowerCase(), byTerm.get(String(term).toLowerCase()) || { term, variants: [] });
    for (const k of keywords) if (AP.hasKeyword(text, k) && !AP.hasKeyword(was, k)) added.set(String(k.term).toLowerCase(), k);
    const gained = [...added.values()].filter((k) => AP.hasKeyword(text, k) && !AP.hasKeyword(was, k));
    const factWords = new Set(lite(facts).match(/[a-z0-9+#]+/g) || []);
    const unbacked = gained.filter((k) => !AP.hasKeyword(facts, k) && !looselyBacked(k, factWords)).map((k) => k.term);
    const warnings = [];
    if (unbacked.length) warnings.push(`Adds ${quoteList(unbacked)}, which ${unbacked.length === 1 ? "isn't" : "aren't"} in your profile. Only accept if it's true.`);
    for (const n of new Set(text.match(/\d+(?:[.,]\d+)?%?/g) || [])) {
      const bare = n.replace(/[%,]/g, "");
      if (!facts.includes(n) && !facts.includes(bare)) warnings.push(`The number “${n}” isn't in your profile.`);
    }
    for (const q of edit.evidence || []) if (q && !backed(q, facts)) warnings.push(`It cites “${clip(q, 70)}”, which isn't in your profile.`);
    return { applies: !!at, at, was, gained: gained.map((k) => k.term), unbacked, warnings };
  };

  // The resume with the accepted edits in it, and where each change landed (for highlighting).
  AP.applyEdits = function (resume, edits) {
    const src = String(resume || "");
    const chosen = [];
    for (const e of edits || []) {
      if (e.decision !== "accepted") continue;
      const at = locate(src, e.original);
      if (!at || chosen.some((c) => at.start < c.end && c.start < at.end)) continue; // two edits can't change the same passage
      chosen.push({ ...at, id: e.id, text: fixBullet(src.slice(at.start, at.end), AP.editText(e)) });
    }
    chosen.sort((a, b) => a.start - b.start);
    let text = "", pos = 0;
    const marks = [];
    for (const c of chosen) {
      text += src.slice(pos, c.start);
      marks.push({ start: text.length, end: text.length + c.text.length, id: c.id });
      text += c.text;
      pos = c.end;
    }
    return { text: text + src.slice(pos), marks, applied: chosen.map((c) => c.id) };
  };
  AP.editsOverlap = function (resume, a, b) {
    const x = locate(resume, a.original), y = locate(resume, b.original);
    return !!(x && y && x.start < y.end && y.start < x.end);
  };

  // A fix that needs no AI: skills from your profile that the job asks for, added to your resume's skills line.
  AP.localEdits = function (resume, matched) {
    const add = (matched || []).filter((k) => k.where === "profile" && (!k.category || k.category === "tool" || k.category === "skill")).map((k) => k.term);
    const src = String(resume || "");
    const m = /\bskills?\b[^:\n]{0,24}:[ \t]*[^\n]+/i.exec(src);
    if (!add.length || !m) return [];
    let seg = m[0];
    const cut = seg.search(/[.;]\s+[A-Z]/); // the list ends where the next sentence starts
    if (cut > 0) seg = seg.slice(0, cut);
    seg = seg.replace(/[\s.;,]+$/, "");
    if (seg.length > 400) return [];
    const sep = seg.includes("|") ? " | " : seg.includes("•") ? " • " : ", ";
    return [{
      id: "quick-skills", section: "Skills", original: seg, replacement: seg + sep + add.join(sep), keywords: add,
      reason: "The job asks for these, and your profile says you have them, but your resume doesn't list them.", evidence: [], quick: true,
    }];
  };

  if (typeof module !== "undefined" && module.exports) module.exports = AP;
})(typeof globalThis !== "undefined" ? globalThis : this);
