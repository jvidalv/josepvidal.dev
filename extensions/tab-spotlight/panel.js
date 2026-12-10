import { completion, displayAddress, rank } from "./suggestions.js";
const params = new URLSearchParams(location.search);
const sourceWindow = Number(params.get("window"));
const blankId = params.has("blank") ? Number(params.get("blank")) : null;
const input = document.querySelector("#query");
const results = document.querySelector("#results");
const feedback = document.querySelector("#status");
const launcherPage = chrome.runtime.getURL("newtab.html");
let library = [];
let historyMatches = [];
let historyTimer;
let historyGeneration = 0;
let manuallySelected = false;
let choices = [];
let index = 0;
let working = false;

function typedAddress(text) {
  if (!text || /\s/.test(text)) return null;
  const explicit = /^https?:\/\//i.test(text);
  const local = /^(localhost|127(?:\.\d+){3}|\[::1\])(?=[:/?#]|$)/i.test(text);
  const domain = /^(?:[\p{L}\p{N}-]+\.)+[\p{L}\p{N}-]+(?=[:/?#]|$)/u.test(text);
  if (!explicit && !local && !domain) return null;
  try {
    const url = new URL(explicit ? text : (local ? "http://" : "https://") + text);
    return url.username || url.password ? null : url.href;
  } catch {
    return null;
  }
}

function render() {
  const text = input.value.trim();
  const previous = manuallySelected ? choices[index] : null;
  const url = typedAddress(text);
  const matches = rank([...library, ...historyMatches], text);
  choices = matches.slice(0, text ? 5 : 6);
  if (text) {
    const action = { url, text, title: text, hint: url ? "Open URL" : "Search the web" };
    if (url && !choices.some((result) => result.url === url)) choices.unshift(action);
    else choices.push(action);
  }
  index = 0;
  feedback.textContent = choices.length ? "" : "Type a search or web address.";
  results.replaceChildren(
    ...choices.map((choice, i) => {
      const row = document.createElement("div");
      row.className = "option";
      row.id = "choice-" + i;
      row.setAttribute("role", "option");
      const icon = document.createElement("span");
      icon.className = "icon";
      icon.setAttribute("aria-hidden", "true");
      if (choice.url && !choice.text) {
        const favicon = new URL(chrome.runtime.getURL("_favicon/"));
        favicon.searchParams.set("pageUrl", choice.url);
        favicon.searchParams.set("size", "32");
        const img = document.createElement("img");
        img.alt = "";
        img.src = favicon.href;
        icon.append(img);
      } else icon.textContent = choice.url ? "↗" : "⌕";
      const title = document.createElement("span");
      title.className = "title";
      const label = document.createElement("span");
      label.textContent = choice.title;
      title.append(label);
      if (!choice.text) {
        const domain = document.createElement("small");
        domain.textContent = displayAddress(choice.url);
        title.append(domain);
      }
      const hint = document.createElement("span");
      hint.className = "hint";
      hint.textContent = choice.hint + "  ↵";
      row.append(icon, title, hint);
      row.addEventListener("pointermove", () => {
        manuallySelected = true;
        select(i);
      });
      row.addEventListener("pointerdown", (event) => event.preventDefault());
      row.addEventListener("click", () => execute(choice));
      return row;
    }),
  );
  const keep = previous
    ? choices.findIndex(
        (item) =>
          item.url === previous.url &&
          item.hint === previous.hint &&
          item.tab?.id === previous.tab?.id,
      )
    : -1;
  select(Math.max(0, keep));
}

function select(next) {
  index = next;
  const suggestion = completion(choices[index], input.value);
  document.querySelector("#ghost span").textContent = input.value;
  document.querySelector("#ghost i").textContent = suggestion.slice(input.value.length);
  for (const [i, row] of Array.from(results.children).entries()) {
    row.setAttribute("aria-selected", String(i === index));
  }
  if (choices.length) input.setAttribute("aria-activedescendant", "choice-" + index);
  else input.removeAttribute("aria-activedescendant");
}

async function refresh() {
  const [all, tree] = await Promise.all([
    chrome.tabs.query({ windowType: "normal" }),
    chrome.bookmarks.getTree(),
  ]);
  library = all
    .filter(
      (t) =>
        t.id !== blankId &&
        !t.incognito &&
        t.url &&
        ![launcherPage, "chrome://newtab/", "chrome://new-tab-page/"].includes(t.url),
    )
    .map((tab) => ({
      tab,
      url: tab.url,
      title: tab.title || tab.url,
      hint: "Switch to Tab",
      time: tab.lastAccessed || 0,
    }));
  function collect(nodes) {
    for (const node of nodes) {
      if (node.children) collect(node.children);
      else if (/^https?:\/\//i.test(node.url))
        library.push({
          url: node.url,
          title: node.title || node.url,
          hint: "Bookmark",
          time: node.dateLastUsed || node.dateAdded || 0,
        });
    }
  }
  collect(tree);
  render();
}

function queryChanged() {
  manuallySelected = false;
  historyMatches = [];
  clearTimeout(historyTimer);
  const generation = ++historyGeneration;
  const text = input.value.trim();
  render();
  if (!text) return;
  historyTimer = setTimeout(async () => {
    const visits = await chrome.history.search({
      text,
      startTime: Date.now() - 90 * 86400000,
      maxResults: 40,
    });
    if (generation !== historyGeneration) return;
    historyMatches = visits
      .filter((item) => /^https?:\/\//i.test(item.url))
      .map((item) => ({
        url: item.url,
        title: item.title || displayAddress(item.url),
        hint: "History",
        time: item.lastVisitTime || 0,
      }));
    render();
  }, 100);
}

async function execute(choice) {
  if (!choice || working) return;
  working = true;
  try {
    if (choice.tab) {
      const current = await chrome.tabs.update(choice.tab.id, { active: true });
      await chrome.windows.update(current.windowId, { focused: true });
    } else {
      const reusable = blankId !== null && (await chrome.tabs.get(blankId).catch(() => null));
      const useBlank =
        reusable &&
        !reusable.pinned &&
        reusable.windowId === sourceWindow &&
        !reusable.pendingUrl &&
        [launcherPage, "chrome://newtab/", "chrome://new-tab-page/"].includes(reusable.url);
      const tab = useBlank
        ? await chrome.tabs.update(blankId, { active: true })
        : await chrome.tabs.create({
            windowId: sourceWindow,
            active: true,
            url: choice.url || "about:blank",
          });
      if (choice.url && useBlank) await chrome.tabs.update(tab.id, { url: choice.url });
      if (!choice.url) await chrome.search.query({ text: choice.text, tabId: tab.id });
      await chrome.windows.update(tab.windowId, { focused: true });
    }
    window.close();
  } catch {
    await refresh();
    feedback.textContent = "Could not open that result. Choose another tab or try again.";
  } finally {
    working = false;
  }
}

async function dismiss() {
  try {
    await chrome.windows.update(sourceWindow, { focused: true });
  } finally {
    window.close();
  }
}

document.querySelector("#dismiss").addEventListener("click", dismiss);
input.addEventListener("input", queryChanged);
document.addEventListener("keydown", (event) => {
  if (event.isComposing) return;
  if (event.key === "Escape") {
    event.preventDefault();
    dismiss();
    return;
  }
  if (event.target !== input || !choices.length) return;
  const suggestion = completion(choices[index], input.value);
  if (
    (event.key === "Tab" || event.key === "ArrowRight") &&
    !event.shiftKey &&
    suggestion &&
    input.selectionStart === input.value.length &&
    input.selectionEnd === input.value.length
  ) {
    event.preventDefault();
    input.value = suggestion;
    queryChanged();
    return;
  }
  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    manuallySelected = true;
    select((index + (event.key === "ArrowDown" ? 1 : -1) + choices.length) % choices.length);
  } else if (event.key === "Enter") {
    event.preventDefault();
    execute(choices[index]);
  }
});
window.addEventListener("focus", () => {
  input.focus();
  refresh();
});
input.focus();
await refresh();
