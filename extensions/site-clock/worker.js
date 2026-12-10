import { dayKey, portions, siteFor } from "./ledger.js";

let writes = Promise.resolve();
async function checkpoint(at) {
  let { sessionId } = await chrome.storage.session.get("sessionId");
  if (!sessionId) {
    sessionId = crypto.randomUUID();
    await chrome.storage.session.set({ sessionId });
  }
  const win = await chrome.windows.getLastFocused().catch(() => null);
  const [tab] = win?.focused ? await chrome.tabs.query({ active: true, windowId: win.id }) : [];
  const site = tab?.url && siteFor(tab.url);
  const { active } = await chrome.storage.local.get("active");
  const today = dayKey(at);
  // A single cursor belongs to the foreground tab. Commit it with its daily counters.
  const parts =
    active?.sessionId === sessionId && active.site && at - active.since <= 65_000
      ? portions(active.since, at)
      : [];
  const days = await chrome.storage.local.get([...new Set([today, ...parts.map((p) => p.day)])]);
  const updates = {};
  for (const { day, elapsed } of parts) {
    const totals = (days[day] ??= {});
    totals[active.site] = (totals[active.site] || 0) + elapsed;
    updates[day] = totals;
  }
  updates.active = site ? { sessionId, site, since: at, tabId: tab.id } : null;
  await chrome.storage.local.set(updates);
  return { totals: days[today] || {}, day: today, at, activeTab: site ? tab.id : null };
}
function sync() {
  const at = Date.now();
  const next = writes.then(() => checkpoint(at));
  writes = next.catch(() => {});
  return next;
}
chrome.tabs.onActivated.addListener(sync);
chrome.windows.onFocusChanged.addListener(sync);
chrome.tabs.onUpdated.addListener((_id, change, tab) => {
  if (tab.active && (change.url || change.status === "complete")) sync();
});
chrome.tabs.onRemoved.addListener(sync);
chrome.runtime.onStartup.addListener(sync);
const openHistory = () => chrome.tabs.create({ url: chrome.runtime.getURL("history.html") });
chrome.action.onClicked.addListener(openHistory);
chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.frameId !== 0 || !sender.tab || !sender.url || !siteFor(sender.url)) return;
  if (message.type === "history") {
    openHistory();
    return;
  }
  if (message.type !== "clock") return;
  sync().then(
    (data) =>
      reply({ ...data, running: data.activeTab === sender.tab.id, site: siteFor(sender.url) }),
    () => reply(null),
  );
  return true;
});
chrome.runtime.onInstalled.addListener(async () => {
  const matches = chrome.runtime.getManifest().host_permissions;
  const tabs = await chrome.tabs.query({ url: matches });
  await Promise.all(
    tabs.map((tab) =>
      chrome.scripting
        .executeScript({ target: { tabId: tab.id }, files: ["clock.js"] })
        .catch(() => {}),
    ),
  );
  await sync();
});
