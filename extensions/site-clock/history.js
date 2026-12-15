import { dayKey } from "./ledger.js";

const palette = {
  YouTube: "#fa646d",
  Mediavida: "#a7db87",
  Reddit: "#ff9a61",
  "Hacker News": "#f6d46f",
  RedCafe: "#ec86a1",
  "Foro ACB": "#8eb9e9",
};
const sites = Object.keys(palette);
const el = (id) => document.getElementById(id);
const fmt = (ms) => {
  if (!ms) return "0m";
  const seconds = Math.floor(ms / 1000);
  if (seconds < 60) return seconds + "s";
  const minutes = Math.floor(seconds / 60);
  return minutes >= 60 ? Math.floor(minutes / 60) + "h " + (minutes % 60) + "m" : minutes + "m";
};
const sum = (totals) => Object.values(totals).reduce((a, b) => a + b, 0);
function cell(parent, type, text) {
  const node = document.createElement(type);
  node.textContent = text;
  parent.append(node);
  return node;
}
const columns = el("columns");
cell(columns, "th", "Date");
for (const site of sites) {
  const icon = document.createElement("img");
  icon.src = "favicons/" + site.toLowerCase().replaceAll(" ", "") + ".png";
  icon.alt = "";
  icon.width = 16;
  icon.height = 16;
  const header = cell(columns, "th", "");
  const label = cell(header, "span", site);
  label.className = "site-label";
  label.prepend(icon);

  const item = cell(el("legend"), "span", site);
  item.className = "site-label";
  const dot = document.createElement("i");
  dot.className = "dot";
  dot.style.background = palette[site];
  item.prepend(dot, icon.cloneNode());
}
cell(columns, "th", "Total");
let records = {};
function render() {
  const today = new Date(),
    keys = Object.keys(records)
      .filter((key) => /^\d{4}-\d{2}-\d{2}$/.test(key))
      .sort();
  const first = new Date(today);
  first.setHours(0, 0, 0, 0);
  if (el("range").value === "all" && keys.length)
    first.setTime(new Date(keys[0] + "T00:00:00").getTime());
  else if (el("range").value !== "all")
    first.setDate(first.getDate() - Number(el("range").value) + 1);
  const days = [];
  for (const cursor = new Date(first); cursor <= today; cursor.setDate(cursor.getDate() + 1)) {
    const key = dayKey(cursor);
    days.push([key, records[key] || {}]);
  }
  const elapsed = days.reduce((acc, [, v]) => acc + sum(v), 0);
  const peak = days.reduce((max, [, v]) => Math.max(max, sum(v)), 1);
  el("total").textContent = fmt(elapsed);
  el("empty").hidden = elapsed > 0;
  el("first").textContent = dayKey(first);
  el("last").textContent = dayKey(today);
  el("chart").setAttribute(
    "aria-label",
    "Daily time by site. Peak day " + fmt(peak) + ". Exact values are in the table.",
  );
  const bars = document.createDocumentFragment(),
    rows = document.createDocumentFragment();
  for (const [date, amounts] of days) {
    const bar = document.createElement("div");
    bar.className = "bar";
    bar.title = date + " · " + fmt(sum(amounts));
    for (const site of sites) {
      if (!amounts[site]) continue;
      const part = document.createElement("i");
      part.style.height = (100 * amounts[site]) / peak + "%";
      part.style.background = palette[site];
      bar.append(part);
    }
    bars.append(bar);
    if (sum(amounts) > 0) {
      const tr = document.createElement("tr");
      for (const value of [date, ...sites.map((s) => fmt(amounts[s])), fmt(sum(amounts))])
        cell(tr, "td", value);
      rows.prepend(tr);
    }
  }
  el("chart").replaceChildren(bars);
  el("days").replaceChildren(rows);
}
el("range").onchange = render;
chrome.storage.local.onChanged.addListener((changes) => {
  for (const [key, change] of Object.entries(changes))
    if (/^\d{4}-/.test(key)) {
      if (change.newValue) records[key] = change.newValue;
      else delete records[key];
    }
  render();
});
records = await chrome.storage.local.get(null);
render();
