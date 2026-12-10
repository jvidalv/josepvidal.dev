const toggle = document.querySelector("#enabled");
const period = document.querySelector("#hours");
const archive = document.querySelector("#archive");
const empty = document.querySelector("#empty");
const errorText = document.querySelector("#error");

async function send(message) {
  const response = await chrome.runtime.sendMessage(message);
  if (!response?.ok) throw Error(response?.error || "Could not save your change.");
}

async function render() {
  const data = await chrome.storage.local.get(null);
  toggle.checked = data.settings?.enabled ?? false;
  period.value = String(data.settings?.hours ?? 12);
  const cutoff = Date.now() - 30 * 86400000;
  const entries = Object.entries(data)
    .filter(([key, entry]) => key.startsWith("archive-") && entry.time > cutoff)
    .sort(([, a], [, b]) => b.time - a.time);
  const rows = entries.map(([key, entry]) => {
    const item = document.createElement("li");
    const button = document.createElement("button");
    const title = document.createElement("span");
    const detail = document.createElement("small");
    title.textContent = entry.title;
    detail.textContent =
      new URL(entry.url).hostname + " · " + new Date(entry.time).toLocaleDateString();
    button.title = "Reopen " + entry.url;
    button.addEventListener("click", async () => {
      button.disabled = true;
      try {
        await send({ type: "restore", key });
      } catch (error) {
        errorText.textContent = error.message;
        button.disabled = false;
      }
    });
    button.append(title, detail);
    item.append(button);
    return item;
  });
  archive.replaceChildren(...rows);
  empty.hidden = rows.length > 0;
}

async function save() {
  errorText.textContent = "";
  try {
    await send({ type: "settings", enabled: toggle.checked, hours: Number(period.value) });
  } catch (error) {
    errorText.textContent = error.message;
    await render();
  }
}
toggle.addEventListener("change", save);
period.addEventListener("change", save);
chrome.storage.local.onChanged.addListener(render);
await render();
