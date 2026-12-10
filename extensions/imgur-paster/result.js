import { imageKey, pendingImages } from "./jobs.js";
import { inspectUpload, submitImage } from "./imgur.js";

const el = (id) => document.getElementById(id);
const token = location.hash.slice(1);
let helperId;
let blob;

function show(heading, detail) {
  el("heading").textContent = heading;
  el("status").textContent = detail;
}

async function worker(type) {
  const reply = await chrome.runtime.sendMessage({ type });
  if (reply?.error) throw new Error(reply.error);
  return reply?.value;
}

function preview(src) {
  el("image").src = src;
  el("image").hidden = false;
  el("placeholder").hidden = true;
}

function complete(link) {
  el("link").value = link;
  el("link-row").hidden = false;
  el("actions").hidden = true;
  show("Your link is ready", "Anyone with the link can open this image.");
}

async function inHelper(func, args = []) {
  const [frame] = await chrome.scripting.executeScript({ target: { tabId: helperId }, func, args });
  return frame?.result;
}

async function monitor() {
  el("actions").hidden = true;
  try {
    helperId = await worker("start");
    if (helperId == null) throw new Error("This upload session has ended. Paste the image again.");
    const until = Date.now() + 90_000;
    while (Date.now() < until) {
      const tab = await chrome.tabs.get(helperId).catch(() => null);
      if (!tab) throw new Error("The Imgur upload tab was closed. Paste the image again.");
      const state = await inHelper(inspectUpload).catch(() => null);
      if (state?.link && sessionStorage.sent) {
        sessionStorage.link = state.link;
        complete(state.link);
        await worker("done");
        return;
      }
      if (state?.ready && !sessionStorage.sent) {
        const reader = new FileReader();
        const data = await new Promise((resolve, reject) => {
          reader.onload = () => resolve(reader.result);
          reader.onerror = () => reject(reader.error);
          reader.readAsDataURL(blob);
        });
        // Mark before dispatch. A navigation or reload must never submit the same paste twice.
        sessionStorage.sent = "1";
        show("Uploading to Imgur", "Your direct link will appear here.");
        if ((await inHelper(submitImage, [data])) === false) sessionStorage.removeItem("sent");
      }
      await new Promise((resolve) => setTimeout(resolve, 600));
    }
    throw new Error(
      "Imgur hasn’t returned a direct link yet. View the upload to check its status.",
    );
  } catch (error) {
    show("Upload needs attention", error.message);
    el("actions").hidden = helperId == null;
  }
}

el("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText(el("link").value);
    el("copy").textContent = "Copied ✓";
    el("status").textContent = "Direct link copied to your clipboard.";
  } catch {
    el("link").focus();
    el("link").select();
    el("status").textContent = "The link is selected. Use your copy shortcut.";
  }
};
el("link").onclick = () => el("link").select();
el("check").onclick = monitor;
el("open-imgur").onclick = () =>
  chrome.tabs
    .update(helperId, { active: true })
    .catch(() => show("Upload tab closed", "Paste the image again to start a new upload."));

async function init() {
  if (!token) return;
  if (token === "too-large") {
    show("Image is too large", "Paste an image under 20 MiB.");
    return;
  }
  if (sessionStorage.link) {
    preview(sessionStorage.link);
    complete(sessionStorage.link);
    return;
  }
  const pending = await (await pendingImages()).match(imageKey(token));
  if (!pending) {
    show("Paste your image again", "This upload session has ended.");
    return;
  }
  blob = await pending.blob();
  preview(URL.createObjectURL(blob));
  show(
    sessionStorage.sent ? "Waiting for Imgur" : "Opening Imgur",
    "Your direct link will appear here.",
  );
  await monitor();
}
init().catch((error) => show("Couldn’t open this paste", error.message));
