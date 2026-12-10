(() => {
  document.querySelector("aside[data-daily-site-clock]")?.remove();
  const host = document.createElement("aside");
  host.dataset.dailySiteClock = "";
  host.style.cssText =
    "all:initial!important;position:fixed!important;right:14px!important;bottom:14px!important;z-index:2147483647!important;display:block!important";
  const root = host.attachShadow({ mode: "closed" });
  const style = document.createElement("style");
  style.textContent = `
    :host { color-scheme:dark; }
    button, dl { font: 12px/1.35 -apple-system, BlinkMacSystemFont, sans-serif; color:#e7ecdF; background:#1b201c; border:1px solid #495247; box-shadow:0 2px 9px #0003; }
    button { display:flex; align-items:center; gap:7px; padding:6px 10px; border-radius:20px; cursor:pointer; }
    button::before { content:""; width:6px; height:6px; border-radius:50%; background:#b9e791; }
    button:focus-visible { outline:2px solid #c3f485; }
    time, dd { font-variant-numeric:tabular-nums; } time { font-weight:650; }
    dl { position:absolute; bottom:100%; right:0; width:max-content; min-width:145px; margin:0 0 5px; padding:10px 12px; border-radius:9px; }
    dl div { display:flex; justify-content:space-between; gap:18px; } dd { margin:0; }
    [hidden] {display:none;}
  `;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "clock";
  button.setAttribute("aria-expanded", "false");
  button.append("Today ");
  const time = document.createElement("time");
  button.append(time);
  const breakdown = document.createElement("dl");

  root.append(style, button);
  document.documentElement.append(host);

  const history = document.createElement("button");
  history.type = "button";
  history.textContent = "View history ↗";
  history.className = "history";
  history.onclick = () => chrome.runtime.sendMessage({ type: "history" });
  const panel = document.createElement("div");
  panel.className = "panel";
  panel.hidden = true;
  root.append(panel);
  panel.append(breakdown, history);

  style.textContent += `
    .panel {position:absolute;bottom:100%;right:0;margin-bottom:5px;border:1px solid #495247;border-radius:10px;background:#1b201c;padding:8px;}
    .panel::after {content:"";position:absolute;top:100%;right:0;left:0;height:7px;}
    .panel dt {display:flex;align-items:center;gap:7px;} .panel dt img {width:16px;height:16px;object-fit:contain;} .panel dl div + div{margin-top:4px;}
    .panel dl {position:static;border:0;box-shadow:none;margin:0;padding:4px;}
    .history {border:0;box-shadow:none;margin-top:5px;color:#c3efad;width:100%;justify-content:center;} .history::before{display:none;}
    button:first-of-type:not(.history) {background:linear-gradient(115deg,hsl(var(--h,115) 46% 14%),hsl(var(--h2,145) 48% 26%),hsl(var(--h,115) 46% 14%));background-size:230% 100%;animation:drift 9s ease-in-out infinite alternate;border-color:hsl(var(--h,115) 34% 43%);}
    button::before {background:hsl(var(--h,115) 74% 73%);}
    @keyframes drift { to {background-position:100% 50%} }
    @media(prefers-reduced-motion:reduce){button:first-of-type:not(.history){animation:none;}}
  `;
  const values = new Map();
  for (const [site, icon] of Object.entries({
    Mediavida: "mediavida",
    Reddit: "reddit",
    "Hacker News": "hackernews",
    RedCafe: "redcafe",
    "Foro ACB": "foroacb",
    YouTube: "youtube",
  })) {
    const group = document.createElement("div");
    const name = document.createElement("dt");
    const img = document.createElement("img");
    img.alt = "";
    img.width = 16;
    img.height = 16;
    img.dataset.icon = icon;
    name.append(img, site);
    const value = document.createElement("dd");
    values.set(site, value);
    group.append(name, value);
    breakdown.append(group);
  }
  function showDetails(visible) {
    panel.hidden = !visible;
    button.setAttribute("aria-expanded", String(visible));
    if (visible) {
      for (const img of breakdown.querySelectorAll("img[data-icon]")) {
        img.src = chrome.runtime.getURL("favicons/" + img.dataset.icon + ".png");
        delete img.dataset.icon;
      }
      draw();
    }
  }
  host.addEventListener("pointerenter", () => showDetails(true));
  host.addEventListener("pointerleave", () => {
    if (!root.activeElement?.matches(":focus-visible")) showDetails(false);
  });
  root.addEventListener("focusin", (event) => {
    if (event.target.matches(":focus-visible")) showDetails(true);
  });
  root.addEventListener("focusout", (event) => {
    if (!root.contains(event.relatedTarget) && !host.matches(":hover")) showDetails(false);
  });
  button.addEventListener("click", () => showDetails(true));
  root.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      button.focus();
      showDetails(false);
      event.stopPropagation();
    }
  });
  let snapshot,
    previousText = "";
  function format(ms) {
    const seconds = Math.floor(ms / 1000);
    const minutes = Math.floor(seconds / 60);
    return (
      (minutes >= 60
        ? Math.floor(minutes / 60) + ":" + String(minutes % 60).padStart(2, "0")
        : String(minutes)) +
      ":" +
      String(seconds % 60).padStart(2, "0")
    );
  }
  function draw() {
    const now = Date.now();
    const localDate = new Date(now);
    const midnight = new Date(
      localDate.getFullYear(),
      localDate.getMonth(),
      localDate.getDate(),
    ).getTime();
    const today = [
      localDate.getFullYear(),
      String(localDate.getMonth() + 1).padStart(2, "0"),
      String(localDate.getDate()).padStart(2, "0"),
    ].join("-");
    const stored =
      snapshot?.day === today ? Object.values(snapshot.totals).reduce((a, b) => a + b, 0) : 0;
    const pending =
      snapshot?.running && !document.hidden && now - snapshot.at < 65000
        ? Math.max(0, now - Math.max(midnight, snapshot.at))
        : 0;
    if (!panel.hidden) {
      for (const [site, value] of values) {
        const elapsed = snapshot?.day === today ? snapshot.totals[site] || 0 : 0;
        value.textContent = format(elapsed + (snapshot?.site === site ? pending : 0));
      }
    }
    const total = stored + pending;
    const hue = 120 - Math.min(1, total / (4 * 3600000)) * 140;
    button.style.setProperty("--h", String(hue));
    button.style.setProperty("--h2", String(hue + 28));
    const label = format(total);
    if (previousText !== label) {
      time.textContent = label;
      previousText = label;
    }
  }
  function sample() {
    if (!host.isConnected || !chrome.runtime?.id) {
      clearInterval(heartbeat);
      clearInterval(tick);
      return;
    }
    chrome.runtime
      .sendMessage({ type: "clock" })
      .then((data) => {
        if (data && (!snapshot || data.at >= snapshot.at)) {
          snapshot = data;

          draw();
        }
      })
      .catch(() => {});
  }
  window.addEventListener("focus", sample);
  document.addEventListener("visibilitychange", sample);
  window.addEventListener("pageshow", sample);
  const heartbeat = setInterval(() => {
    if (!document.hidden) sample();
  }, 5000);
  const tick = setInterval(() => {
    if (!document.hidden) draw();
  }, 1000);
  sample();
  draw();
})();
