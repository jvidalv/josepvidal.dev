import { completion, displayAddress, rank } from "./suggestions.js";
const embedded = window !== window.top;
const owner = embedded
  ? await chrome.runtime.sendMessage({ type: "authorize-frame" })
  : location.hash
    ? null
    : await chrome.windows.getCurrent().then(({ id }) => ({ windowId: id }));
if (!owner) throw new Error("Open Spotlight with its Chrome shortcut or toolbar button.");
const toolbar = !embedded && chrome.extension.getViews({ type: "popup" }).includes(window);
document.documentElement.classList.add(embedded ? "overlay" : toolbar ? "toolbar" : "standalone");
const input = document.querySelector("#query");
const results = document.querySelector("#results");
const feedback = document.querySelector("#status");
const removeMenu = document.querySelector("#remove-menu");
const removeButton = document.querySelector("#remove-suggestion");
const undoButton = document.querySelector("#undo-removal");
const preferences = chrome.storage?.local;
const emptyState = document.querySelector("#empty-state");
const emptyTitle = emptyState.querySelector("h2");
const emptyHint = emptyState.querySelector("p");
let tabsUnavailable = false;
let searchingHistory = false;
const hiddenPrefix = "hidden-suggestion:";
const hiddenUrls = new Set();
let menuUrl;
let lastRemoved;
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
  const matches = rank([...library, ...historyMatches], text, hiddenUrls);
  choices = matches.slice(0, text ? 5 : 6);
  if (text) {
    const action = { url, text, title: text, hint: url ? "Open URL" : "Search Google" };
    if (url && !choices.some((result) => result.url === url)) choices.unshift(action);
    else choices.push(action);
  }
  index = 0;
  feedback.textContent = "";
  emptyState.hidden = matches.length > 0 || searchingHistory;
  if (!emptyState.hidden) {
    emptyTitle.textContent = text
      ? "No matching suggestions"
      : tabsUnavailable
        ? "Tabs unavailable"
        : "No suggested tabs";
    emptyHint.textContent = text
      ? url
        ? "Press Enter to open this address."
        : "Press Enter to search Google."
      : "Type a search or enter a web address.";
  }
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
        domain.textContent = choice.hint === "Open site" ? "Homepage" : displayAddress(choice.url);
        title.append(domain);
      }
      const hint = document.createElement("span");
      hint.className = "hint";
      hint.textContent = choice.hint + "  ↵";
      row.append(icon, title, hint);
      if (!choice.text) {
        row.addEventListener("contextmenu", (event) => {
          event.preventDefault();
          manuallySelected = true;
          select(i);
          showRemoveMenu(choice.url, event.clientX, event.clientY);
        });
      }
      row.addEventListener("pointermove", () => {
        if (removeMenu.matches(":popover-open")) return;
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

function showRemoveMenu(url, x, y) {
  menuUrl = url;
  removeMenu.showPopover();
  removeMenu.style.left = Math.max(0, Math.min(x, innerWidth - removeMenu.offsetWidth)) + "px";
  removeMenu.style.top = Math.max(0, Math.min(y, innerHeight - removeMenu.offsetHeight)) + "px";
  removeButton.focus();
}

async function changeRemoval(url, hide) {
  removeMenu.hidePopover();
  input.focus();
  const key = hiddenPrefix + url;
  try {
    if (!preferences) {
      feedback.textContent = "Reload Tab Spotlight in Chrome Extensions to save removals.";
      return;
    }
    if (hide) await preferences.set({ [key]: true });
    else await preferences.remove(key);
    lastRemoved = hide ? url : null;
    undoButton.hidden = !hide;
  } catch {
    feedback.textContent = "Could not save this change. Try again.";
  }
}

removeButton.addEventListener("click", () => changeRemoval(menuUrl, true));
undoButton.addEventListener("click", () => changeRemoval(lastRemoved, false));

preferences?.onChanged.addListener((changes) => {
  for (const [key, change] of Object.entries(changes)) {
    if (!key.startsWith(hiddenPrefix)) continue;
    const url = key.slice(hiddenPrefix.length);
    if (change.newValue) hiddenUrls.add(url);
    else hiddenUrls.delete(url);
  }
  render();
});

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
  const [tabs, bookmarks] = await Promise.allSettled([
    chrome.tabs.query({ windowType: "normal" }),
    chrome.bookmarks.getTree(),
  ]);
  tabsUnavailable = tabs.status === "rejected";
  const all = tabs.status === "fulfilled" ? tabs.value : [];
  library = all
    .filter(
      (t) =>
        !t.incognito && t.url && !["chrome://newtab/", "chrome://new-tab-page/"].includes(t.url),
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
  if (bookmarks.status === "fulfilled") collect(bookmarks.value);
  render();
}

function queryChanged() {
  manuallySelected = false;
  historyMatches = [];
  clearTimeout(historyTimer);
  const generation = ++historyGeneration;
  const text = input.value.trim();
  searchingHistory = Boolean(text);
  render();
  if (!text) return;
  historyTimer = setTimeout(async () => {
    const visits = await chrome.history
      .search({
        text,
        startTime: Date.now() - 90 * 86400000,
        maxResults: 40,
      })
      .catch(() => []);
    if (generation !== historyGeneration) return;
    searchingHistory = false;
    historyMatches = visits
      .filter((item) => /^https?:\/\//i.test(item.url))
      .map((item) => ({
        url: item.url,
        title: item.title || displayAddress(item.url),
        hint: "History",
        time: item.lastVisitTime || 0,
        visits: item.visitCount || 0,
        typed: item.typedCount || 0,
      }));
    render();
  }, 100);
}

async function execute(choice) {
  if (!choice || working) return;
  working = true;
  try {
    const opened = await chrome.runtime.sendMessage({
      type: "open-result",
      tabId: choice.tab?.id,
      windowId: owner.windowId,
      url: choice.url,
      text: choice.text,
    });
    if (!opened) throw new Error("Could not open result");
    dismiss();
  } catch {
    await refresh();
    feedback.textContent = "Could not open that result. Choose another tab or try again.";
  } finally {
    working = false;
  }
}

function dismiss() {
  if (embedded) window.parent.postMessage("spotlight-dismiss", "*");
  else window.close();
}

document.querySelector("#dismiss").addEventListener("click", dismiss);
input.addEventListener("input", queryChanged);
document.addEventListener("keydown", (event) => {
  if (event.isComposing) return;
  if (removeMenu.matches(":popover-open")) {
    if (event.key === "Escape") {
      event.preventDefault();
      removeMenu.hidePopover();
      input.focus();
    }
    return;
  }
  if (event.key === "Escape") {
    event.preventDefault();
    dismiss();
    return;
  }
  if (event.target !== input || !choices.length) return;
  const selected = choices[index];
  if (!selected.text && event.shiftKey && (event.key === "Delete" || event.key === "Backspace")) {
    event.preventDefault();
    if (!event.repeat) changeRemoval(selected.url, true);
    return;
  }
  if (!selected.text && (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10"))) {
    event.preventDefault();
    const box = results.children[index].getBoundingClientRect();
    showRemoveMenu(selected.url, box.left + 12, box.bottom);
    return;
  }
  const suggestion = completion(selected, input.value);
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
const savedPreferences = await preferences?.get(null).catch(() => ({}));
for (const key of Object.keys(savedPreferences ?? {})) {
  if (key.startsWith(hiddenPrefix)) hiddenUrls.add(key.slice(hiddenPrefix.length));
}
input.focus();
await refresh();

if (embedded) {
  window.addEventListener("message", (event) => {
    if (event.source === window.parent && event.data === "spotlight-focus") input.focus();
  });
  const content = document.querySelector("main");
  const notifySize = () =>
    window.parent.postMessage(
      {
        type: "spotlight-size",
        height: Math.ceil(content.getBoundingClientRect().height),
      },
      "*",
    );
  new ResizeObserver(notifySize).observe(content);
  window.parent.postMessage("spotlight-ready", "*");
  notifySize();
}
