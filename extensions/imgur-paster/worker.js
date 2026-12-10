import { imageKey, pendingImages, receipt, uploadPage } from "./jobs.js";

async function openResult(message, sender) {
  if (message.type === "too-large") {
    await chrome.tabs.create({ url: receipt + "#too-large", windowId: sender.tab.windowId });
    return;
  }
  if (
    typeof message.data !== "string" ||
    message.data.length > 28_000_000 ||
    !/^data:image\/[\w.+-]+;base64,/.test(message.data)
  )
    throw new Error("Invalid pasted image.");
  const token = crypto.randomUUID();
  const response = await fetch(message.data);
  const cache = await pendingImages();
  await cache.put(imageKey(token), response);
  let tab;
  try {
    tab = await chrome.tabs.create({
      url: "about:blank",
      active: false,
      windowId: sender.tab.windowId,
    });
    await chrome.storage.session.set({ [tab.id]: { token } });
    await chrome.tabs.update(tab.id, { url: receipt + "#" + token, active: true });
  } catch (error) {
    await cache.delete(imageKey(token));
    if (tab) await chrome.tabs.remove(tab.id).catch(() => {});
    throw error;
  }
}

async function startHelper(tabId, job) {
  if (job.helperId != null) return job.helperId;
  const helper = await chrome.tabs.create({
    url: uploadPage,
    active: false,
    openerTabId: tabId,
    windowId: (await chrome.tabs.get(tabId)).windowId,
  });
  try {
    await chrome.storage.session.set({ [tabId]: { ...job, helperId: helper.id } });
    await chrome.tabs.get(tabId);
  } catch (error) {
    await chrome.tabs.remove(helper.id).catch(() => {});
    await chrome.storage.session.remove(String(tabId));
    throw error;
  }
  return helper.id;
}

async function cleanup(tabId, job) {
  if (job.helperId != null) await chrome.tabs.remove(job.helperId).catch(() => {});
  await (await pendingImages()).delete(imageKey(job.token));
  await chrome.storage.session.remove(String(tabId));
}

async function handle(message, sender) {
  if (!sender.tab || sender.id !== chrome.runtime.id) return;
  if (message.type === "paste" || message.type === "too-large") {
    return openResult(message, sender);
  }
  const id = sender.tab.id;
  const job = (await chrome.storage.session.get(String(id)))[id];
  if (!job || sender.url !== receipt + "#" + job.token) return;
  if (message.type === "start") return startHelper(id, job);
  if (message.type === "done") await cleanup(id, job);
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  handle(message, sender).then(
    (value) => reply({ value }),
    (error) => reply({ error: error.message }),
  );
  return true;
});
chrome.action.onClicked.addListener(() => chrome.tabs.create({ url: receipt }));
chrome.tabs.onRemoved.addListener(async (id) => {
  const job = (await chrome.storage.session.get(String(id)))[id];
  if (job) await cleanup(id, job);
});
// Discard interrupted transfers from previous browser sessions.
chrome.runtime.onStartup.addListener(async () => {
  const cache = await pendingImages();
  const live = new Set(
    Object.values(await chrome.storage.session.get(null)).map((job) => imageKey(job.token)),
  );
  for (const key of await cache.keys()) if (!live.has(key.url)) await cache.delete(key);
});
