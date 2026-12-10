const HOUR = 60 * 60 * 1000;
const KEEP = 30 * 24 * HOUR;
const HOURS = [12, 24, 168, 720];
const defaults = { enabled: false, hours: 12, since: 0 };
const local = chrome.storage.local;
const session = chrome.storage.session;
const alarmName = "check-tabs";

// Serialize extension events across asynchronous storage reads and writes.
let pending = Promise.resolve();
function run(task) {
  const result = pending.then(task);
  pending = result.catch((error) => console.error("Tab Archive:", error.message));
  return result;
}

async function setup() {
  if (!(await chrome.alarms.get(alarmName))) {
    await chrome.alarms.create(alarmName, { periodInMinutes: 1 });
  }
  const active = await chrome.tabs.query({ active: true, windowType: "normal" });
  for (const tab of active) {
    await session.set({ ["window-" + tab.windowId]: tab.id });
  }
}

chrome.runtime.onInstalled.addListener(() => run(setup));
chrome.runtime.onStartup.addListener(() => run(setup));

// Chrome's lastAccessed can describe when a visit started. Measure from when
// the user leaves the tab as well, even if a visit lasted longer than the timer.
chrome.tabs.onActivated.addListener(({ windowId, tabId }) => {
  const leftAt = Date.now();
  run(async () => {
    const key = "window-" + windowId;
    const previous = (await session.get(key))[key];
    const change = { [key]: tabId };
    if (previous !== undefined && previous !== tabId) change["seen-" + previous] = leftAt;
    await session.set(change);
  });
});
chrome.tabs.onCreated.addListener((tab) => {
  const now = Date.now();
  run(() => session.set({ ["seen-" + tab.id]: now }));
});
chrome.tabs.onRemoved.addListener((id) => run(() => session.remove("seen-" + id)));
chrome.windows.onRemoved.addListener((id) => run(() => session.remove("window-" + id)));

function eligible(tab, settings, lastSeen) {
  const ordinaryPage = /^https?:\/\//i.test(tab.url || "") || tab.url === "chrome://newtab/";
  if (
    !settings.enabled ||
    !ordinaryPage ||
    tab.incognito ||
    tab.active ||
    tab.highlighted ||
    tab.pinned ||
    tab.groupId !== -1 ||
    tab.splitViewId >= 0 ||
    tab.audible ||
    tab.autoDiscardable === false ||
    tab.pendingUrl ||
    tab.status === "loading"
  )
    return false;
  const lastUse = Math.max(settings.since, tab.lastAccessed || 0, lastSeen || 0);
  return lastUse > 0 && Date.now() - lastUse >= settings.hours * HOUR;
}

async function sweep() {
  const data = await local.get(null);
  const expired = Object.keys(data).filter(
    (key) => key.startsWith("archive-") && Date.now() - data[key].time >= KEEP,
  );
  if (expired.length) await local.remove(expired);
  const settings = data.settings || defaults;
  if (!settings.enabled) return;
  const activity = await session.get(null);
  const tabs = await chrome.tabs.query({ windowType: "normal" });
  for (const tab of tabs) {
    const seen = activity["seen-" + tab.id];
    if (!eligible(tab, settings, seen)) continue;
    // Keep an independently restorable URL before removing anything. A worker
    // restart between write and close can leave a recovery link, never a lost URL.
    const key =
      "archive-" + tab.id + "-" + Math.max(tab.lastAccessed || 0, seen || 0, settings.since);
    await local.set({ [key]: { title: tab.title || tab.url, url: tab.url, time: Date.now() } });
    try {
      const current = await chrome.tabs.get(tab.id);
      if (
        current.url === tab.url &&
        current.windowId === tab.windowId &&
        eligible(current, settings, seen)
      ) {
        await chrome.tabs.remove(tab.id);
        continue;
      }
    } catch (error) {
      // The tab may have closed or moved while Chrome was saving the link.
      if (!/No tab with id|Invalid tab ID/i.test(error.message)) throw error;
    }
    await local.remove(key);
  }
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === alarmName) run(sweep);
});

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.url !== chrome.runtime.getURL("popup.html")) return;
  run(async () => {
    if (message.type === "settings") {
      if (!HOURS.includes(message.hours) || typeof message.enabled !== "boolean")
        throw Error("Invalid settings.");
      const { settings } = await local.get({ settings: defaults });
      const since = message.enabled && !settings.enabled ? Date.now() : settings.since;
      await local.set({ settings: { enabled: message.enabled, hours: message.hours, since } });
    } else if (
      message.type === "restore" &&
      typeof message.key === "string" &&
      message.key.startsWith("archive-")
    ) {
      const entry = (await local.get(message.key))[message.key];
      if (!entry || Date.now() - entry.time >= KEEP) throw Error("This archive entry has expired.");
      await chrome.tabs.create({ url: entry.url });
      await local.remove(message.key);
    } else throw Error("Unknown action.");
  }).then(
    () => respond({ ok: true }),
    (error) => respond({ error: error.message }),
  );
  return true;
});
