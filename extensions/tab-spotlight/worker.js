import { showOverlay } from "./overlay.js";

const panelPage = chrome.runtime.getURL("panel.html");
const nativeNewTabs = new Set(["chrome://newtab/", "chrome://new-tab-page/"]);
const launches = new Map();
let pending = Promise.resolve();

async function launch(tab, temporaryId) {
  if (!tab || tab.incognito) return;
  const owner = await chrome.windows.get(tab.windowId);
  if (owner.type !== "normal") return;
  if (temporaryId === undefined && /^https?:/.test(tab.url)) {
    const token = crypto.randomUUID();
    launches.set(token, tab.id);
    try {
      const [injection] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: showOverlay,
        args: [panelPage + "#" + token],
      });
      if (injection?.result) return;
    } catch {
      // Chrome-protected pages can use the same search UI in the toolbar.
    } finally {
      launches.delete(token);
    }
  }
  if (temporaryId !== undefined) {
    const siblings = await chrome.tabs.query({ windowId: owner.id });
    const current = siblings.find((item) => item.id === temporaryId);
    if (!current?.active || current.pinned || !nativeNewTabs.has(current.pendingUrl || current.url))
      return;
    if (siblings.length > 1) await chrome.tabs.remove(temporaryId);
  }
  await chrome.action.openPopup({ windowId: owner.id });
}

function queue(tab, temporaryId) {
  pending = pending
    .then(() => launch(tab, temporaryId))
    .catch((error) => console.warn(error.message));
}
chrome.commands.onCommand.addListener((name, tab) => {
  if (name === "open-spotlight") queue(tab);
});
chrome.tabs.onCreated.addListener((tab) => {
  if (tab.active && !tab.incognito && !tab.pinned && nativeNewTabs.has(tab.pendingUrl || tab.url)) {
    queue(tab, tab.id);
  }
});

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.url?.split("#")[0] !== panelPage) return;
  if (message.type === "authorize-frame") {
    const token = sender.url.split("#")[1];
    if (sender.frameId > 0 && sender.tab && launches.get(token) === sender.tab.id) {
      launches.delete(token);
      reply({ windowId: sender.tab.windowId });
    } else reply(null);
    return;
  }
  // Creating/activating a tab dismisses a toolbar popup. Finish the operation
  // in the worker so the default-engine search can complete after dismissal.
  if (message.type === "open-result") {
    openResult(message).then(
      () => reply(true),
      () => reply(false),
    );
    return true;
  }
});

async function openResult({ tabId, windowId, url, text }) {
  if (tabId !== undefined) {
    const target = await chrome.tabs.update(tabId, { active: true });
    await chrome.windows.update(target.windowId, { focused: true });
  } else {
    const tab = await chrome.tabs.create({ windowId, active: true, url: url || "about:blank" });
    if (!url) await chrome.search.query({ text, tabId: tab.id });
  }
}
