// Job context capture.
// On LinkedIn job pages the job you are looking at is captured automatically and
// becomes the "active job" that AI answers are tailored to. On any other page the
// filler falls back to reading the job description from the page itself.
(function () {
  const AP = globalThis.AP;
  if (AP.__jobcapture) return;
  AP.__jobcapture = true;

  // The text of an element in a document without layout (one from DOMParser), with the line
  // breaks between paragraphs and list items that textContent drops ("PythonSQL").
  const BLOCK = /^(P|DIV|LI|UL|OL|H[1-6]|SECTION|ARTICLE|HEADER|FOOTER|BR|TR|TABLE|BLOCKQUOTE|PRE|DL|DT|DD)$/;
  AP.blockText = function (el) {
    let out = "";
    const walk = (n) => {
      if (n.nodeType === 3) { out += n.nodeValue.replace(/\s+/g, " "); return; }
      if (n.nodeType !== 1 || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/.test(n.tagName)) return;
      const block = BLOCK.test(n.tagName);
      if (block) out += "\n";
      for (const c of n.childNodes) walk(c);
      if (block) out += "\n";
    };
    walk(el);
    return out.split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n");
  };

  const txt = (sel, doc = document) => {
    for (const s of sel) {
      const el = doc.querySelector(s);
      const t = el && (doc === document ? el.innerText : AP.blockText(el));
      if (t && t.trim()) return t.replace(/\s+\n/g, "\n").trim();
    }
    return "";
  };

  AP.scrapeLinkedInJob = function () {
    const title = txt([
      ".job-details-jobs-unified-top-card__job-title h1", ".jobs-unified-top-card__job-title",
      ".top-card-layout__title", "h1.t-24", "main h1", "h1",
    ]);
    const company = txt([
      ".job-details-jobs-unified-top-card__company-name a", ".job-details-jobs-unified-top-card__company-name",
      ".jobs-unified-top-card__company-name", ".topcard__org-name-link", "[class*='company-name']",
    ]);
    const description = txt([
      "#job-details", ".jobs-description__content", ".jobs-description-content__text",
      ".show-more-less-html__markup", "[class*='jobs-description']",
    ]);
    const id = new URL(location.href).searchParams.get("currentJobId") || (location.pathname.match(/jobs\/view\/(?:[^/]*-)?(\d+)\/?$/) || [])[1] || "";
    const where = txt([".job-details-jobs-unified-top-card__primary-description-container .tvm__text", ".job-details-jobs-unified-top-card__bullet", ".jobs-unified-top-card__bullet", ".topcard__flavor--bullet"]);
    if (!title || description.length < 80) return null;
    // "Bengaluru, India · Reposted 2 weeks ago · Over 100 applicants", and the notice on closed jobs.
    const facts = AP.postingFacts(["[class*='unified-top-card__primary-description']", ".jobs-unified-top-card__posted-date", ".posted-time-ago__text", "[class*='jobs-details-top-card__apply-error']", ".jobs-details__main-content .artdeco-inline-feedback", ".closed-job"]
      .map((s) => txt([s])).filter(Boolean).join(" · "));
    return { id, title, company, location: where.slice(0, 200), description: description.slice(0, 15000), url: location.href, source: "linkedin", capturedAt: Date.now(), ...facts };
  };

  // Generic: the job description shown on the application page (Greenhouse, Lever, Workday, Ashby...).
  // Most job boards embed schema.org JobPosting data: the most reliable source when present.
  function jsonLdJob(doc = document) {
    for (const s of doc.querySelectorAll("script[type='application/ld+json']")) {
      try {
        const items = [].concat(JSON.parse(s.textContent));
        const jp = items.flatMap((x) => (x && x["@graph"]) || [x]).find((x) => x && x["@type"] === "JobPosting");
        if (jp) {
          // DOMParser gives an inert document: no scripts or image loads from the description HTML.
          const text = AP.blockText(new DOMParser().parseFromString(jp.description || "", "text/html").body);
          const locs = [].concat(jp.jobLocation || []).map((l) => {
            const a = (l && l.address) || {};
            return [a.addressLocality, a.addressRegion, typeof a.addressCountry === "object" ? a.addressCountry.name : a.addressCountry].filter(Boolean).join(", ");
          }).filter(Boolean);
          if (jp.jobLocationType === "TELECOMMUTE") locs.push("Remote");
          const when = (v) => Date.parse(typeof v === "string" ? v : "") || undefined;
          return { postedAt: when(jp.datePosted), validThrough: when(jp.validThrough), title: jp.title || "", company: (jp.hiringOrganization && jp.hiringOrganization.name) || "", location: locs.join("; "), description: text };
        }
      } catch { /* ignore malformed blocks */ }
    }
    return null;
  }

  AP.scrapePageJob = function (doc = document) {
    const ld = jsonLdJob(doc);
    // Dates from the site's own data come first; what the page says near the top fills the gaps.
    const facts = AP.postingFacts(String((doc.body && (doc === document ? doc.body.innerText : AP.blockText(doc.body))) || "").slice(0, 3000));
    if (ld && ld.postedAt) facts.postedAt = ld.postedAt;
    if (ld && ld.validThrough) facts.validThrough = ld.validThrough;
    if (ld && ld.description.length > 200) return { id: "", ...ld, ...facts, description: ld.description.slice(0, 15000), url: location.href, source: "page", capturedAt: Date.now() };
    // Some boards cut the JobPosting description short (Lever keeps only its first heading); its
    // title, company and location are still the most reliable ones, so they are kept below.
    const description = txt([
      // Lever: every section after the title bar (the first .section-wrapper is only the title bar).
      "#content .job__description", ".job-post", "#app_body #content", ".posting-page .section-wrapper:not(.accent-section)",
      "[data-automation-id='jobPostingDescription']", "[class*='job-description']", "[class*='jobDescription']",
      "[class*='description']", "main", "article",
    ], doc);
    const title = (ld && ld.title) || txt(["h1", "[data-automation-id='jobPostingHeader']", ".posting-headline h2"], doc) || doc.title;
    const company = (ld && ld.company) || (doc.querySelector("meta[property='og:site_name']") || {}).content || ((doc.title.match(/\bat\s+([^|–-]+?)\s*$/) || [])[1]) || (doc.title.split(/ - | \| /)[0] || "").trim() || location.hostname.replace(/^www\.|^jobs\.|^boards\./, "").split(".")[0];
    const where = (ld && ld.location) || txt([".posting-categories .location", ".job__location", "[class*='job-location']", "[data-automation-id='locations']", ".location"], doc);
    if (description.length < 200) return null;
    return { id: "", title, company, location: where.slice(0, 200), description: description.slice(0, 15000), url: location.href, source: "page", capturedAt: Date.now(), ...facts };
  };

  // Only a page that says itself it is one job post (schema.org JobPosting) is checked without being asked.
  AP.hasJobPosting = () => !!jsonLdJob();

  // ---- LinkedIn auto-capture -----------------------------------------------
  if (/(^|\.)linkedin\.com$/.test(location.hostname) && window === window.top) {
    let lastKey = "";
    const tick = async () => {
      if (!/\/jobs\//.test(location.pathname)) return;
      const job = AP.scrapeLinkedInJob();
      if (!job) return;
      const key = job.id + "|" + job.title + "|" + job.description.length;
      if (key === lastKey) return;
      lastKey = key;
      await AP.set({ activeJob: job });
      if (await AP.tellVerdict(job, { captured: true }).catch(() => false)) return;
      showToast(`Job captured: ${job.title}${job.company ? " · " + job.company : ""}`, {
        tone: "success",
        action: { label: "Check match", icon: "target", onClick: () => chrome.runtime.sendMessage({ type: "AP_OPEN_OPTIONS", tab: "tailor" }).catch(() => {}) },
      });
    };
    setInterval(tick, 2000);
  } else if (typeof chrome !== "undefined" && chrome.storage && window === window.top) {
    // Other job sites: say what the check found as soon as the post is there (some sites draw it late).
    let tries = 0;
    const look = async () => {
      const job = AP.hasJobPosting() && AP.scrapePageJob();
      if (job) await AP.tellVerdict(job).catch(() => {});
      else if (++tries < 4) setTimeout(look, 2000);
    };
    setTimeout(look, 600);
  }

  // Background asks for a job capture (context menu on selected text etc).
  if (typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((msg) => {
      if (msg.type === "AP_TOAST" && window === window.top) showToast(msg.text);
    });
  }

  // The toast itself lives in ui.js.
  function showToast(text, opts) {
    if (AP.toast) AP.toast(text, opts);
  }
})();
