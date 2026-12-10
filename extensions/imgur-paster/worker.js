import { imageKey, pendingImages, receipt, uploadPage } from "./jobs.js";

const isReceipt = (sender) => sender.url?.split("#")[0] === receipt;
const viewKey = (id) => "view:" + id;

async function createView(source) {
  const tab = await chrome.tabs.create({
    url: "about:blank",
    active: false,
    windowId: source.windowId,
    openerTabId: source.id,
  });
  try {
    await chrome.storage.session.set({ [viewKey(tab.id)]: { sourceId: source.id } });
    return tab.id;
  } catch (error) {
    await chrome.tabs.remove(tab.id).catch(() => {});
    throw error;
  }
}

async function stage(message, sender) {
  let tabId;
  let created = false;
  if (isReceipt(sender)) tabId = sender.tab.id;
  else if (message.destination != null) {
    const key = viewKey(message.destination);
    if ((await chrome.storage.session.get(key))[key]?.sourceId !== sender.tab.id)
      throw new Error("The result tab was closed.");
    tabId = message.destination;
  } else {
    tabId = await createView(sender.tab);
    created = true;
  }
  const token = crypto.randomUUID();
  const tooLarge = message.type === "too-large";
  const cache = await pendingImages();
  try {
    if (!tooLarge) {
      if (
        typeof message.data !== "string" ||
        message.data.length > 28_000_000 ||
        !/^data:image\/[\w.+-]+;base64,/.test(message.data)
      )
        throw new Error("Invalid pasted image.");
      await cache.put(imageKey(token), await fetch(message.data));
    }
    await chrome.storage.session.set({ [token]: { token, tabId, created: Date.now(), tooLarge } });
    if (created) await chrome.tabs.update(tabId, { url: receipt, active: true });
    else await chrome.tabs.get(tabId);
    return tabId;
  } catch (error) {
    await cache.delete(imageKey(token));
    await chrome.storage.session.remove(token);
    if (created) await chrome.tabs.remove(tabId).catch(() => {});
    throw error;
  }
}

const starting = new Map();

async function openHelper(job) {
  const helper = await chrome.tabs.create({
    url: uploadPage,
    active: false,
    openerTabId: job.tabId,
    windowId: (await chrome.tabs.get(job.tabId)).windowId,
  });
  try {
    await chrome.storage.session.set({ [job.token]: { ...job, helperId: helper.id } });
    await chrome.tabs.get(job.tabId);
    return helper.id;
  } catch (error) {
    await chrome.tabs.remove(helper.id).catch(() => {});
    await chrome.storage.session.remove(job.token);
    throw error;
  }
}

async function discard(key, job) {
  if (job.helperId != null) await chrome.tabs.remove(job.helperId).catch(() => {});
  await (await pendingImages()).delete(imageKey(job.token));
  await chrome.storage.session.remove(key);
}

async function handle(message, sender) {
  if (!sender.tab || sender.id !== chrome.runtime.id) return;
  if (message.type === "paste" || message.type === "too-large") return stage(message, sender);
  if (!isReceipt(sender) || typeof message.token !== "string") return;
  let job = (await chrome.storage.session.get(message.token))[message.token];
  if (message.type === "restore" && !job) {
    if (
      !/^[a-f0-9-]{36}$/i.test(message.token) ||
      !(await (await pendingImages()).match(imageKey(message.token)))
    )
      return false;
    job = { token: message.token, tabId: sender.tab.id, created: message.created || Date.now() };
    if (Number.isInteger(message.helperId)) {
      const helper = await chrome.tabs.get(message.helperId).catch(() => null);
      if (helper?.openerTabId === sender.tab.id && helper.url?.startsWith("https://imgur.com/"))
        job.helperId = helper.id;
    }
    await chrome.storage.session.set({ [job.token]: job });
  }
  if (message.type === "restore") return job?.tabId === sender.tab.id;
  if (!job || job.tabId !== sender.tab.id) return;
  if (message.type === "done") return discard(job.token, job);
  if (message.type === "start") {
    if (job.helperId != null) return job.helperId;
    if (!starting.has(job.token))
      starting.set(
        job.token,
        openHelper(job).finally(() => starting.delete(job.token)),
      );
    return starting.get(job.token);
  }
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  handle(message, sender).then(
    (value) => reply({ value }),
    (error) => reply({ error: error.message }),
  );
  return true;
});
chrome.action.onClicked.addListener(async (source) => {
  const id = await createView(source);
  await chrome.tabs.update(id, { url: receipt, active: true });
});
chrome.tabs.onRemoved.addListener(async (id) => {
  const jobs = await chrome.storage.session.get(null);
  await Promise.all(
    Object.entries(jobs)
      .filter(([key, job]) => job.token && (job.tabId === id || key === String(id)))
      .map(([key, job]) => discard(key, job)),
  );
  await chrome.storage.session.remove(viewKey(id));
});
chrome.runtime.onStartup.addListener(async () => {
  const cache = await pendingImages();
  const live = new Set(
    Object.values(await chrome.storage.session.get(null))
      .filter((job) => job.token)
      .map((job) => imageKey(job.token)),
  );
  for (const key of await cache.keys()) if (!live.has(key.url)) await cache.delete(key);
});
