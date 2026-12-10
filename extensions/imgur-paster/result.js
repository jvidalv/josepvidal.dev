import { imageKey, pendingImages } from "./jobs.js";
import { inspectUpload, submitImage } from "./imgur.js";
import { readHistory, saveUpload, thumbnail } from "./history.js";

const tab = await chrome.tabs.getCurrent();
const session = await chrome.storage.session.get("view:" + tab.id);
const sourceId = session["view:" + tab.id]?.sourceId ?? tab.openerTabId;
const rows = new Map();
const previous = document.querySelector("#previous");
const current = document.querySelector("#rows");
const noHistory = document.querySelector("#no-history");
const channel = new BroadcastChannel("imgur-paster-history-" + Boolean(tab.incognito));
const time = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
let queue = Promise.resolve();

function makeRow(record, list) {
  const row = document.querySelector("#row").content.firstElementChild.cloneNode(true);
  row.dataset.created = record.created;
  const before = Array.from(list.children).find((child) =>
    list === previous
      ? Number(child.dataset.created) < record.created
      : Number(child.dataset.created) > record.created,
  );
  list.insertBefore(row, before ?? null);
  rows.set(record.token, row);
  noHistory.hidden = !!previous.children.length;
  return row;
}

function renderLink(row, record) {
  const status = row.querySelector(".status");
  const input = row.querySelector("input");
  const image = row.querySelector("img");
  if (!image.src) {
    image.loading = "lazy";
    image.src = record.thumb ? URL.createObjectURL(record.thumb) : record.link;
    image.hidden = false;
  }
  input.value = record.link;
  input.hidden = false;
  input.onclick = () => input.select();
  status.textContent = record.imported ? "Earlier upload" : time.format(record.created);
  for (const button of row.querySelectorAll(".copy,.back")) {
    button.hidden = false;
    const goBack = button.classList.contains("back");
    button.disabled = goBack && sourceId == null;
    if (goBack)
      button.title = button.disabled
        ? "No originating tab for this page"
        : "Copy this link and return to the originating tab";
    button.onclick = async () => {
      try {
        await navigator.clipboard.writeText(record.link);
      } catch {
        input.focus();
        input.select();
        status.textContent = "Link selected. Use your copy shortcut.";
        return;
      }
      status.textContent = "Copied";
      if (goBack) {
        try {
          const source = await chrome.tabs.update(sourceId, { active: true });
          await chrome.windows.update(source.windowId, { focused: true });
        } catch {
          status.textContent = "Copied · original tab closed";
        }
      }
    };
  }
}

async function worker(type, token) {
  const reply = await chrome.runtime.sendMessage({ type, token });
  if (reply?.error) throw new Error(reply.error);
  return reply?.value;
}

function showPrevious(record) {
  if (!rows.has(record.token)) renderLink(makeRow(record, previous), record);
}

async function remember(record) {
  // A result tab can be reopened even when its pending transfer has already been cleaned up.
  sessionStorage.setItem("ready:" + record.token, JSON.stringify({ ...record, thumb: undefined }));
  if (!tab.incognito) {
    await saveUpload(record);
    channel.postMessage(record);
  }
}

async function runUpload(job, row) {
  const status = row.querySelector(".status");
  const inspect = row.querySelector(".inspect");
  const check = row.querySelector(".check");
  let helperId;
  const exec = async (func, args = []) =>
    (
      await chrome.scripting.executeScript({
        target: { tabId: helperId },
        func,
        args,
      })
    )[0]?.result;
  const sent = "sent:" + job.token;
  try {
    inspect.hidden = check.hidden = true;
    const response = await (await pendingImages()).match(imageKey(job.token));
    if (!response) throw new Error("Paste this image again. Its upload session has ended.");
    const blob = await response.blob();
    const image = row.querySelector("img");
    if (!image.src) {
      image.src = URL.createObjectURL(blob);
      image.hidden = false;
    }
    status.textContent = "Waiting for Imgur…";
    helperId = await worker("start", job.token);
    if (helperId != null) sessionStorage.setItem("helper:" + job.token, String(helperId));
    if (helperId == null) throw new Error("Paste this image again. Its upload session has ended.");
    const until = Date.now() + 90_000;
    while (Date.now() < until) {
      if (!(await chrome.tabs.get(helperId).catch(() => null)))
        throw new Error("Upload tab closed. Paste this image again.");
      const state = await exec(inspectUpload).catch(() => null);
      if (state?.link && sessionStorage.getItem(sent)) {
        const record = {
          token: job.token,
          created: job.created,
          link: state.link,
          thumb: await thumbnail(blob).catch(() => null),
        };
        renderLink(row, record);
        try {
          await remember(record);
        } catch {
          status.textContent = "Link ready · couldn’t save history";
        }
        const originalPreview = image.src;
        if (record.thumb) {
          image.src = URL.createObjectURL(record.thumb);
          URL.revokeObjectURL(originalPreview);
        }
        await worker("done", job.token);
        sessionStorage.removeItem(sent);
        sessionStorage.removeItem("pending:" + job.token);
        sessionStorage.removeItem("helper:" + job.token);
        return;
      }
      if (state?.ready && !sessionStorage.getItem(sent)) {
        const data = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(blob);
        });
        sessionStorage.setItem(sent, "1");
        status.textContent = "Uploading…";
        if ((await exec(submitImage, [data])) === false) sessionStorage.removeItem(sent);
      }
      await new Promise((resolve) => setTimeout(resolve, 600));
    }
    throw new Error("Still waiting for the direct link.");
  } catch (error) {
    status.textContent = error.message;
    inspect.hidden = check.hidden = helperId == null;
    inspect.onclick = () =>
      chrome.tabs.update(helperId, { active: true }).catch(() => {
        status.textContent = "Upload tab closed.";
      });
    check.onclick = () => runUpload(job, row);
  }
}

function addJob(job) {
  if (job?.tabId !== tab.id || !job.token || rows.has(job.token)) return;
  const row = makeRow(job, current);
  if (job.tooLarge) {
    row.querySelector(".status").textContent = "Image exceeds 20 MiB.";
    return;
  }
  sessionStorage.setItem("pending:" + job.token, String(job.created));
  row.querySelector(".status").textContent = "Queued…";
  queue = queue.then(() => runUpload(job, row));
}

chrome.storage.session.onChanged.addListener((changes) => {
  for (const change of Object.values(changes)) addJob(change.newValue);
});
channel.onmessage = (event) => showPrevious(event.data);

const legacy = location.hash.slice(1);
if (legacy && sessionStorage.link && !sessionStorage.getItem("ready:" + legacy)) {
  await remember({ token: legacy, link: sessionStorage.link, created: Date.now(), imported: true });
}
for (const key of Object.keys(sessionStorage).filter((key) => key.startsWith("ready:"))) {
  const record = JSON.parse(sessionStorage.getItem(key));
  renderLink(makeRow(record, current), record);
}
const jobs = await chrome.storage.session.get(null);
if (legacy && jobs[tab.id]?.token === legacy) {
  const migrated = { ...jobs[tab.id], tabId: tab.id, created: Date.now() };
  if (sessionStorage.sent) sessionStorage.setItem("sent:" + legacy, "1");
  await chrome.storage.session.set({ [legacy]: migrated });
  await chrome.storage.session.remove(String(tab.id));
}
const pendingTokens = Object.keys(sessionStorage)
  .filter((key) => key.startsWith("pending:"))
  .map((key) => key.slice(8));
if (legacy && !pendingTokens.includes(legacy)) pendingTokens.push(legacy);
for (const token of pendingTokens) {
  if (rows.has(token) || jobs[token] || jobs[tab.id]?.token === token) continue;
  const created = Number(sessionStorage.getItem("pending:" + token)) || Date.now();
  const helper = sessionStorage.getItem("helper:" + token);
  const reply = await chrome.runtime.sendMessage({
    type: "restore",
    token,
    created,
    helperId: helper === null ? null : Number(helper),
  });
  if (!reply?.value && !rows.has(token)) {
    const row = makeRow({ token, created }, current);
    row.querySelector(".status").textContent =
      token === "too-large"
        ? "Image exceeds 20 MiB."
        : "The saved image is no longer available. Paste it again.";
  }
}
for (const job of Object.values(jobs).sort((a, b) => a.created - b.created)) addJob(job);
if (!tab.incognito) {
  try {
    for (const record of await readHistory()) {
      const existing = rows.get(record.token);
      if (existing && record.thumb) {
        const preview = existing.querySelector("img");
        if (!preview.src.startsWith("blob:")) preview.src = URL.createObjectURL(record.thumb);
      } else showPrevious(record);
    }
  } catch {
    noHistory.textContent = "Local history couldn’t be loaded.";
  }
} else document.querySelector("#history").hidden = true;
