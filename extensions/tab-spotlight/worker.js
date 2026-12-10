const newTabPage = chrome.runtime.getURL("newtab.html");
const panelPage = chrome.runtime.getURL("panel.html");
const session = chrome.storage.session;

function isLauncherTab(tab) {
  return (
    [newTabPage, "chrome://newtab/", "chrome://new-tab-page/"].includes(tab.url) &&
    (!tab.pendingUrl || tab.pendingUrl === tab.url || tab.pendingUrl === newTabPage)
  );
}

// Only a freshly-created New Tab can be removed. Visiting the override in an
// existing tab, or restoring an older tab, leaves the original tab intact.
chrome.tabs.onCreated.addListener((tab) => {
  if (!tab.incognito) session.set({ ["birth-" + tab.id]: Date.now() });
});
chrome.tabs.onRemoved.addListener((id) => session.remove("birth-" + id));

let launching = Promise.resolve();
async function launch(tab, fromNewTab) {
  const parent = await chrome.windows.get(tab.windowId);
  if (parent.type !== "normal" || tab.incognito) return;
  const live = await chrome.tabs.get(tab.id);
  if (fromNewTab && (!live.active || !isLauncherTab(live))) return;
  const siblings = await chrome.tabs.query({ windowId: parent.id });
  const key = "birth-" + tab.id;
  const born = (await session.get(key))[key];
  const temporary = fromNewTab && !live.pinned && Date.now() - born < 15000 && siblings.length > 1;
  const width = Math.min(780, parent.width || 780);
  const height = Math.min(420, parent.height || 420);
  const source = new URLSearchParams({ window: String(parent.id) });
  if (fromNewTab && !temporary) source.set("blank", String(tab.id));

  const address = panelPage + "?" + source;
  const popups = await chrome.tabs.query({ windowType: "popup" });
  const existing = popups.find((t) => t.url === address || t.pendingUrl === address);
  const panelId =
    existing?.windowId ??
    (
      await chrome.windows.create({
        type: "popup",
        focused: true,
        url: address,
        width,
        height,
        left: Math.round((parent.left || 0) + ((parent.width || width) - width) / 2),
        top: Math.round((parent.top || 0) + ((parent.height || height) - height) / 3),
      })
    ).id;
  if (temporary) {
    const current = await chrome.tabs.get(tab.id).catch(() => null);
    if (
      current?.active &&
      !current.pinned &&
      current.windowId === parent.id &&
      isLauncherTab(current)
    ) {
      // If the original window has become empty in the meantime, keep its last tab.
      const others = await chrome.tabs.query({ windowId: parent.id });
      if (others.length > 1) await chrome.tabs.remove(current.id);
    }
  }
  await chrome.windows.update(panelId, { focused: true });
}

function enqueue(tab, fromNewTab) {
  const task = launching.then(() => launch(tab, fromNewTab));
  launching = task.catch((error) => console.warn("Tab Spotlight:", error.message));
  return task;
}

chrome.action.onClicked.addListener((tab) => enqueue(tab, false));
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (message !== "launch" || sender.url !== newTabPage || !sender.tab || sender.frameId !== 0)
    return;
  enqueue(sender.tab, true).then(
    () => reply(true),
    () => reply(false),
  );
  return true;
});
