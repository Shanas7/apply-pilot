// Service worker: toolbar/shortcut handling and every AI call (Claude or the service chosen in Settings).
import { makeCtx, answerQuestions, parseResume, chat, analyzeJob, tailorResume, listModels, describeError } from "./ai.mjs";

async function client() {
  const { settings = {} } = await chrome.storage.local.get("settings");
  return makeCtx(settings);
}

// The profile of whoever is using ApplyPilot right now (see AP.people in content/shared.js).
async function activeProfile() {
  const { people = [], activePerson } = await chrome.storage.local.get(["people", "activePerson"]);
  const id = (people.find((p) => p.id === activePerson) || people[0] || { id: "p1" }).id;
  const key = `profile:${id}`;
  const got = await chrome.storage.local.get([key, "profile"]);
  return got[key] || got.profile || {};
}

// ---- Messaging ----------------------------------------------------------------
chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  const handlers = {
    AP_AI_ANSWER: async (m) => answerQuestions(await client(), await activeProfile(), m),
    AP_AI_PARSE_RESUME: async (m) => parseResume(await client(), m),
    AP_AI_CHAT: async (m) => chat(await client(), await activeProfile(), m),
    AP_AI_JOB: async (m) => analyzeJob(await client(), m),
    AP_AI_TAILOR: async (m) => tailorResume(await client(), await activeProfile(), m),
    // Settings asks for the models of a service before saving it, which also checks the key.
    AP_AI_MODELS: async (m) => listModels(makeCtx(m.settings || {}, { needModel: false })),
    AP_OPEN_OPTIONS: async (m) => {
      // The options page reads optionsJump to open the right section (also when it is already open).
      if (m.tab) await chrome.storage.local.set({ optionsJump: { tab: m.tab, at: Date.now() } });
      await chrome.runtime.openOptionsPage();
      return {};
    },
  };
  const h = handlers[msg.type];
  if (!h) return false;
  h(msg)
    .then((data) => reply({ ok: true, ...data }))
    .catch((err) => reply({ ok: false, error: describeError(err) }));
  return true; // async reply
});

async function runOnTab(tab) {
  if (!tab || !tab.id || /^(chrome|edge|about):/.test(tab.url || "")) return;
  try {
    await chrome.tabs.sendMessage(tab.id, { type: "AP_RUN" });
  } catch {
    // Tab was open before the extension loaded: inject, then run.
    await chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: ["content/shared.js", "content/ui.js", "content/jobmatch.js", "content/jobcheck.js", "content/jobcard.js", "content/jobcapture.js", "content/filler.js", "content/review.js"] });
    await chrome.tabs.sendMessage(tab.id, { type: "AP_RUN" });
  }
}

chrome.action.onClicked.addListener(runOnTab);
chrome.commands.onCommand.addListener(async (cmd) => {
  if (cmd !== "fill-form") return;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  runOnTab(tab);
});

chrome.runtime.onInstalled.addListener((d) => {
  chrome.contextMenus.create({ id: "ap-job", title: "ApplyPilot: use as job description", contexts: ["selection"] });
  chrome.contextMenus.create({ id: "ap-fill", title: "ApplyPilot: fill this application", contexts: ["page", "editable"] });
  if (d.reason === "install") chrome.runtime.openOptionsPage();
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId === "ap-fill") return runOnTab(tab);
  if (info.menuItemId === "ap-job" && info.selectionText) {
    const [{ result } = {}] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => ({ title: (document.querySelector("h1") || {}).innerText || document.title, site: location.hostname }),
    }).catch(() => [{}]);
    const job = {
      id: "", title: (result && result.title) || tab.title, company: (result && result.site) || "",
      description: info.selectionText.slice(0, 15000), url: tab.url, source: "selection", capturedAt: Date.now(),
    };
    await chrome.storage.local.set({ activeJob: job });
    chrome.tabs.sendMessage(tab.id, { type: "AP_TOAST", text: `ApplyPilot: job description saved (${job.description.length} chars).` }).catch(() => {});
  }
});
