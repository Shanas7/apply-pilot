# ApplyPilot

A Chrome extension that fills job application forms from your profile and the job post you're applying to, then stops for your review. **It never clicks Submit.** The site's Submit button stays blocked until you have checked everything and clicked Approve; then you submit it yourself.

## How it works

1. **Open the job on LinkedIn.** ApplyPilot captures the title, company and description automatically (a toast confirms it). On other boards it reads the job from the page, preferring the site's embedded `JobPosting` data. You can also select any job description, right-click it and choose **ApplyPilot: use as job description**.
2. **Open the application form** (LinkedIn Easy Apply, Greenhouse, Lever, Workday, Ashby, a company site) and press **Alt+Shift+F** or click the toolbar icon.
3. Fields are filled from, in order: your **answer memory** (an almost identical question you answered before), your **profile**, then the **AI helper** you chose (a free service such as Google Gemini, or Claude) for open questions such as "Why do you want to work here?", tailored to the job post.
4. A **review panel** lists every field, colour-coded and outlined on the page:
   - red: required but empty, or a question only you may answer
   - amber: needs your tick (high-stakes, AI-written, or low confidence)
   - green: done
5. Click **Approve & unlock Submit**, then click the site's own Submit button.

## First-run setup and several people

- The first time ApplyPilot opens, a **step-by-step setup** collects your details: name, an AI helper (optional, and free options are marked), resume, contact details, links, work and education, work eligibility, and resume text.
- Each step **moves on only when you click Next**, and only once its required boxes are filled correctly (for example, a real email address and a phone code like +91). Pressing Enter doesn't skip ahead. Back keeps what you typed.
- With Claude, **"Fill the next steps from my resume"** reads your PDF and fills the empty boxes. You still check each one as you click through. The free services can't read PDFs: paste your resume into **Resume text** and use **Fill empty boxes with …** on the Profile page instead.
- **Nothing is filled on any form until setup is finished.** Pressing the shortcut before then opens setup instead.
- **More than one person can use ApplyPilot** in the same browser. Open the person switcher at the top of the options page's sidebar and choose **Add a person**; each person gets their own setup, profile, saved answers and application history. Switch people in that same switcher or in the review panel ("Applying as …"). The AI service and its key are shared (with Claude, so is the bill).

## Should I even apply?

Before you spend time on a form, ApplyPilot checks the job post and says **Worth applying**, **Maybe** or **Probably skip**, with the reasons. It uses plain rules in your browser: no AI, no key, and nothing is sent anywhere.

- **On LinkedIn, and on job pages that carry `JobPosting` data,** a short message shows the result when you open the job. **See why** opens a card with every reason. On a job page without a form, Alt+Shift+F opens the same card.
- **In the review panel,** the result is a banner above your answers when it's Maybe or Probably skip, and always at the top of the **Job** tab.

What it looks for:

| | Examples |
|---|---|
| **Scam signs** | You have to pay a fee or deposit; it asks for bank, card or OTP details (in the post or in the form's own boxes); gift cards or moving money; contact only by WhatsApp, Telegram or a personal email address; easy money, or no interview |
| **Old or reposted** | Posted 30, 60 or 120+ days ago; marked as reposted; closed, or past its closing date; the same job you saw weeks ago under another link (ApplyPilot remembers the jobs you opened) |
| **Must-haves you don't meet** | Years of experience, main keywords, degree, country, visa sponsorship, citizenship or clearance |
| **Other** | You already applied; unpaid or commission only |

- One serious sign (it asks for money, it's closed, it won't sponsor the visa you need) is enough for **Probably skip**. Smaller ones add up.
- Each reason read from the post **quotes the sentence it came from**, so you can judge it yourself. What couldn't be checked, such as a missing date, is listed too.
- It's advice. It never blocks you from applying, and no warning signs doesn't prove a job is genuine. The rules read English posts only.

The scam rules raised no alarm on 1,697 public posts from 9 large companies. How many real scams they catch hasn't been measured.

## Job summary and keyword check

For the job you captured (or one you paste in), ApplyPilot shows:

- **A summary:** one line on what the job is, what you'd do, must-haves, nice-to-haves, seniority, work mode, salary when the post gives one, and things to know before applying (no visa sponsorship, contract role, travel and so on).
- **Its keywords, checked against your resume,** in three groups: **in your resume**, **in your profile but not your resume** (tailoring can add these honestly), and **not in your profile** (don't claim these). A match score counts required keywords twice as much as nice-to-haves.

Without an AI helper this is a **quick read** done in the browser, with no AI. **Summarize with …** (the button names your AI service) reads the post properly. The AI's reading is kept for that job, so the same job isn't read, or paid for, twice.

It's in the **Tailor resume** section of the options page, and in a **Job** tab in the review panel while you apply. The Job tab shows the match for the resume that form will actually get.

## Tailor your resume to a job

In **Tailor resume** on the options page:

1. **Suggest edits.** The AI helper proposes up to 8 small edits to your resume text for this job, such as rewording a bullet or adding a skill to your skills line. Each edit shows:
   - a word-by-word before/after diff
   - the job keywords it adds, and why
   - **Accept**, **Edit** (change the wording, then save) or **Reject**
2. **Honesty checks run on every edit,** not just on the AI's word. ApplyPilot warns you when an edit adds a keyword that isn't anywhere in your profile, adds a number you never wrote, or quotes evidence that isn't in your profile. You can still accept a warned edit if it's true, but you have to look at it first. The AI is told never to change names, dates or employers. Keywords you don't have are listed as "left out", not slipped in.
3. Without an AI helper there's still one quick fix: adding skills from your profile to your resume's skills line.
4. **Watch the score move.** The preview shows your resume with the accepted edits highlighted, and the keyword check updates as you accept edits ("+7 from your edits").
5. **Save for this job.** This makes a clean one-column PDF (A4, or Letter for the US and Canada) that application systems read easily. When you apply to that job, ApplyPilot puts this PDF in the form's resume field instead of your main resume, and the review panel marks it **Tailored for this job**. Turn **Attach** off to send your main resume instead. Saved versions can be downloaded, copied as text or deleted (with undo).

Your main resume is never changed. Your choices for each job are kept, so you can come back to them.

## Application history

The **History** section lists every application you approved, newest first, under **Today**, **Yesterday**, **This week**, **Earlier this month** and then month by month.

- **Status:** Applied, Interviewing, Offer, Rejected or No reply, with a small timeline of when it changed. Clicking straight back to the status you just left, within two minutes, undoes the change instead of logging it. (An offer gets confetti.)
- **Notes** for each application, saved as you type.
- The **keyword match** when you applied, which keywords were found and missing, and **which resume you sent** (tailored or main).
- Counts at the top (applications, last 7 days, interviewing, offers), filter chips by status, and search over job, company, site and notes.
- **Add application** for jobs you applied to without ApplyPilot.
- **Export as CSV** for a spreadsheet (opens cleanly in Excel; cells that look like formulas are made safe) or as **JSON**.
- Every answer you sent, the job description and the fit gaps are still there to prepare for interviews. Deleting a record can be undone.

## The interface

- **Options page:** a sidebar with the person switcher, the five sections (Profile, Tailor resume, Answer memory, History, Settings) and a profile-strength ring.
  - **Profile:** saves by itself as you type. A completeness bar has one-click chips that jump to the boxes still empty. Format checks (email, phone code, links) show inline, and you can drag your resume PDF onto the page.
  - **Tailor resume** and **History:** described above.
  - **Answer memory:** searchable, and saves your edits by themselves. Deleting an answer can be undone from the toast.
  - **Settings:** the AI helper: pick a service, paste its key (with a show/hide button) and choose a model. **Check and load models** checks the key and lists the service's models without asking the AI anything. Gemini and Claude also have a Low / Medium / High switch for effort.
- **Setup:** one card per step with a progress bar. The next step slides in only after you click Next. A box with a problem shakes and says what's wrong. Finishing setup ends with a short confetti burst.
- **Review panel:**
  - Three tabs: **Review**, **Job** (summary, keyword match and a **Tailor my resume** button) and **Assistant**.
  - A progress bar ("4 left to check"), and filter chips to show only the answers that need you.
  - Answers move into place when their status changes. Pointing at an answer makes its box on the page glow.
  - **–** shrinks the panel to a floating button that shows how many answers are left.
  - Filled boxes on the page glow briefly as ApplyPilot writes them.
- Everything follows your system's light or dark mode, can be used with the keyboard, and turns animations off when your system asks for reduced motion.

## AI assistant while applying

Open the **Assistant** tab in the review panel. It knows the job post, the form and your profile.

- Ask anything: "Am I a good fit for this job?", "What should I highlight?", "Which answers look weak?"
- Click **Ask AI** on a field to get help with that answer: write it, make it shorter, or make it more specific to the job.
- A written answer comes with **Put this in the field**. Inserted answers get the same truth check as other AI answers (numbers and facts must be in your profile) and need your tick before you can move on.
- It won't write legal declarations, consent, criminal-history or demographic answers. The chat is not saved after you close the panel.

## LinkedIn Easy Apply

Easy Apply is a pop-up with several steps (contact info, resume, questions, review). ApplyPilot handles it step by step:

- It **starts by itself** when the Easy Apply pop-up opens, as long as your profile is set up. No shortcut needed.
- Each step is filled as soon as it appears. **You click LinkedIn's own Next, Review and Submit buttons**; ApplyPilot never clicks them.
- LinkedIn's **Next / Review button is blocked** while that step still has answers you haven't ticked, because once you move on those fields leave the screen.
- On the last step, **Submit stays blocked until you click Approve**. The saved record includes the answers from every step.
- It **doesn't upload your resume** in Easy Apply. LinkedIn keeps the resumes you've uploaded, so pick one from LinkedIn's list. If you saved a tailored resume for the job, download it from the **Job** tab and upload it in LinkedIn yourself.
- The panel sits on the left in Easy Apply mode, so it doesn't cover LinkedIn's buttons. Use **–** to shrink it on small screens.

Because ApplyPilot only fills boxes and you do every click, it behaves like a form-filler rather than a bot that applies on its own. That keeps your LinkedIn account on the safe side.

## What's unusual about it

I don't know of other autofill tools that do these, though I can't promise nobody has:

- **Truth guard.** The AI must cite the exact phrases from your profile that back each answer. ApplyPilot then checks those phrases itself instead of trusting the model: a cited phrase that isn't in your profile, or a number that appears in neither your profile nor the job post, gets flagged. In testing it caught a made-up "served 400 analysts daily".
- **Fit check that tells you what not to claim.** Next to the answers, it lists the job's requirements your profile backs, and the ones it doesn't, so you don't overclaim. The AI leaves questions it has no facts for (e.g. "Describe your Kubernetes experience") empty and tells you why.
- **Submit gate.** Clicks on Submit or Apply buttons and form submits are blocked until approval. High-stakes answers (sponsorship, work authorization, salary, notice period, relocation, years of experience, EEO) each need an explicit tick, even when they come straight from your profile.
- **Questions it never answers for you.** Legal declarations, consent boxes, criminal-history questions, IDs, date of birth and the like are never filled from your profile or by AI. The only exception is reusing your own earlier answer to a harmless question like "How did you hear about us?".
- **Learns from your corrections.** When you approve, every answer you typed or fixed is saved to answer memory and reused on similar questions later. You can edit or delete these in Options.
- **Consistency across applications.** It warns you if you're about to give a different answer than you gave another employer (for example a different expected salary or notice period), with the date and company.
- **Application history.** Each approved application is saved locally with its status, your notes, the keyword match, the resume you sent, the job description, every answer you gave and the fit gaps, so you can prepare for interviews from what you actually wrote. It also warns you if you've already applied to the same company and role.
- **Tailoring that can't quietly invent things.** Resume edits are checked against your own profile by ApplyPilot, not by the model, and every edit waits for your Accept. The tailored PDF then goes to that one job's form by itself.

## Install

**The easy way (no build tools):**

1. Download `ApplyPilot-v0.2.0.zip` from the [latest release](https://github.com/Shanas7/apply-pilot/releases/latest).
2. Unzip it to a folder you'll keep, for example `Documents\ApplyPilot`. Chrome loads the extension from that folder, so don't delete it.
3. Open `chrome://extensions`, turn on **Developer mode** (top right), click **Load unpacked** and choose the unzipped folder (the one with `manifest.json` in it).
4. Pin ApplyPilot from Chrome's puzzle-piece menu so its button is always in the toolbar. Setup opens by itself.

To update later, unzip the new version over the same folder and click the reload arrow on ApplyPilot in `chrome://extensions`.

**From the source code:**

```powershell
cd apply-pilot
npm install
npm run build
```

1. Open `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and choose the `apply-pilot` folder.
2. The Options page opens with the first-run setup. It asks you to connect an AI helper (optional, see below) and for your resume PDF. Answer the eligibility questions yourself.
3. You can change anything later in the Profile and Settings sections. Without an AI helper, profile and memory filling still works; only AI-written answers are skipped.

Tabs that were open before you installed the extension get the scripts injected on first use, so you don't need to reload them.

## Choosing an AI helper

The AI writes open answers, reads job posts, suggests resume edits and runs the assistant. Everything else works without it. Pick a service in **Settings → AI helper**, or during setup:

| Service | Cost | Key | Good to know |
|---|---|---|---|
| **Google Gemini** (recommended free option) | Free tier, within daily limits | Free at [aistudio.google.com/apikey](https://aistudio.google.com/apikey), with a Google account | On the free tier Google may use what you send, your resume included, to improve its products, and people at Google may read it. |
| **Groq** | Free tier, no card | [console.groq.com/keys](https://console.groq.com/keys) | Fast. Groq's docs say it doesn't keep what you send by default. Some models have low per-minute limits. |
| **OpenRouter** | Models whose name ends in `:free` cost nothing, within daily limits | [openrouter.ai/keys](https://openrouter.ai/keys) | Many models from many makers. Some free models' providers may keep or train on what you send. |
| **Ollama** | Free | None | Runs a model on your own computer, so nothing you send leaves it. Install [Ollama](https://ollama.com/download), run `ollama pull llama3.2` and keep it running. Slower, and less careful than the online services. |
| **Claude** (Anthropic) | Paid per use, from your Anthropic Console credits | [platform.claude.com](https://platform.claude.com/keys/api-keys) | ApplyPilot was built and tested with Claude. The only one that reads your resume PDF itself. |

- **Check and load models** tests the key and picks a model for you. You can choose another.
- Only Claude reads PDFs. With the other services, paste your resume into **Resume text** in your profile; that text is what the AI sees.
- Free tiers allow only so many requests a minute and a day. If you reach a limit, ApplyPilot says so; wait a minute and try again.
- Requests are kept small: a long dropdown, such as a list of 3,000 universities, is cut to the 25 choices closest to your profile (plus choices like "Other") before it goes to the AI. On a real Lever form this took a request from about 33,000 tokens to under 4,000.

## Privacy

Your profile, resume, tailored resumes, memory, application history and API keys are stored only in this browser's extension storage (`chrome.storage.local`). The only AI calls go to the service you chose: Google (`generativelanguage.googleapis.com`), Groq (`api.groq.com`), OpenRouter (`openrouter.ai`), Ollama on your own computer (`localhost:11434`) or Anthropic (`api.anthropic.com`). That service receives your profile, the job post and the form's questions when AI answers are needed, and your profile and resume text when you ask for a job summary or resume edits. Without an AI helper, no AI calls are made. What each service does with that data is in the table above. **Export everything** in Settings never includes your API keys. Keys are used directly from the extension, so only use this on your own computer and profile.

## Development

- `content/shared.js`: profile schema, field-classification rules, option matching and long-list shortlists, similarity, the truth guard's evidence check, the list of AI services, per-person storage
- `content/ui.js`: icons, toasts, glow, confetti and motion helpers shared by the review panel and the options page
- `content/jobmatch.js`: keyword matching and match score, the quick read of a job post, word diff, resume-edit checks and applying edits (no `chrome.*`, so it runs in Node too)
- `content/jobcheck.js`: the rules behind "Should I even apply?" (no `chrome.*` in the check itself, so it runs in Node too)
- `content/jobcard.js`: its message and card
- `content/jobcapture.js`: LinkedIn and page job capture
- `content/filler.js`: field discovery, React-safe writers, main flow
- `content/review.js`: review panel (Review, Job and Assistant tabs), submit gate, learning and application history records
- `options/`: options page and history (`options.js`), Tailor resume (`tailor.js`), the PDF writer (`pdf.js`), first-run setup and person switcher (`setup.js`), styles (`options.css`)
- `src/ai.mjs`: the AI calls themselves: Claude through the Anthropic SDK (`claude-opus-5-5`, JSON-schema output, server-side refusal fallback), the other services through their OpenAI-style chat API (JSON-schema output where the service supports it, plain JSON otherwise), prompts and error messages. No `chrome.*`, so they run in Node too
- `src/background.js`: wires `ai.mjs` to the extension with the service chosen in Settings, plus the toolbar, shortcut and context menu
- `test/options-harness.html`: the real options page with an in-memory `chrome` stub, for testing setup and person switching. Add `?legacy` to start from data saved before people existed, or `?tailor` for a set-up person with a captured job, sample history and canned AI replies (`#tailor` or `#ledger` opens that section). Add `&live` to use the test helper below instead: real AI replies, and the job, tailored resumes and history shared with a live job page.
- `test/mock-easy-apply.html`: a copy of LinkedIn's Easy Apply pop-up (4 steps) with the same stubs, for testing the step-by-step flow.
- `test/mock-application.html`: a mock application form with a stubbed `chrome` API and canned AI answers, for testing without an API key. Serve the folder (e.g. `python -m http.server`) and open `/test/mock-application.html`. Add `?tailored` to have a tailored resume saved for the job, or `?scam` or `?old` to see what the job check says about a bad post.

```powershell
npm test
```

`npm test` includes `test/ai.test.mjs`, which checks the requests sent to the free services, the fallbacks and the error messages against a fake network.

Testing one real AI call without installing the extension, with a made-up candidate. With Claude it uses `ant auth login` or `ANTHROPIC_API_KEY` and is billed; with another service, name it and paste its key when asked:

```powershell
node test/ai-proxy.mjs --once
```

```powershell
node test/ai-proxy.mjs --provider gemini --once
```

Testing on a live job form:

1. `node test/build-inject.mjs` builds `test/live-inject.js`: the content scripts with a stubbed `chrome` API and a made-up profile from `test/test-profile.mjs`.
2. `node test/ai-proxy.mjs --provider gemini --ask-key` starts the helper that page talks to, on `http://127.0.0.1:8787`. Paste the key into its terminal: it's never shown, saved or sent to the page, and it's checked for free before any AI call. Each call is printed with its token counts, and the helper stops after 30 (`--max-calls N`). `--model ID` picks a model, `--allow ORIGIN` lets another site's pages use it, and `GET /info` says which service and model it holds.
3. Load `test/live-inject.js` into the page from the browser console and call `AP.run()`. Some browsers block public pages from calling a local address; if so, save a copy of the page and test that.

Never click the site's Submit button in a test.

Known limits: custom dropdowns are handled for react-select-style widgets (tested on Greenhouse). Other widgets, such as Workday's prompts, may be left empty for you to finish. Location boxes that need you to pick from their own suggestions (such as Lever's) are flagged for you instead of filled. Eligibility answers (sponsorship, work authorization, relocation) get a warning when the job's location doesn't match your country. Site layouts change, so the LinkedIn selectors may need updating over time.
