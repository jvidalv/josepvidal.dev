function normalize(value) {
  return value.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
}

export function displayAddress(url) {
  try {
    const parsed = new URL(url);
    return parsed.host || parsed.protocol.replace(":", "");
  } catch {
    return "";
  }
}

// Familiar sites can complete even in a fresh Chrome profile.
const starterSites = [
  ["redcafe.net", "RedCafe"],
  ["reddit.com", "Reddit"],
  ["mediavida.com", "Mediavida"],
  ["news.ycombinator.com", "Hacker News"],
  ["foros.acb.com", "Foro ACB"],
  ["youtube.com", "YouTube"],
];

function siteMatches(items, query, hiddenUrls) {
  const prefix = normalize(query.trim()).replace(/^www\./, "");
  if (!/^[\p{L}\p{N}][\p{L}\p{N}.:-]+$/u.test(prefix)) return [];
  const sites = new Map();
  function add(url, item, name = "") {
    if (!/^https?:\/\//i.test(url) || hiddenUrls.has(url)) return;
    let page;
    try {
      page = new URL(url);
    } catch {
      return;
    }
    if (page.username || page.password) return;
    const host = page.host.replace(/^www\./, "");
    if (
      !sites.has(host) &&
      !host.startsWith(prefix) &&
      !normalize(name).replace(/\s/g, "").startsWith(prefix)
    )
      return;
    const homepage = page.origin + "/";
    if (
      hiddenUrls.has(homepage) ||
      hiddenUrls.has(page.protocol + "//" + host + "/") ||
      hiddenUrls.has(page.protocol + "//www." + host + "/")
    )
      return;
    const site = sites.get(host) || { host, homepage, strength: 0, time: 0 };
    if (item) {
      const strength =
        (item.tab ? 6 : item.hint === "Bookmark" ? 5 : 1) +
        Math.min(7, Math.log2(1 + (item.visits || 0))) +
        Math.min(5, item.typed || 0);
      if (strength > site.strength || (strength === site.strength && item.time > site.time)) {
        site.homepage = homepage;
        site.strength = strength;
        site.time = item.time;
      }
      if (item.tab && page.href === homepage && (!site.tab || item.time > site.tab.time))
        site.tab = item;
    }
    sites.set(host, site);
  }
  for (const [host, name] of starterSites) add("https://" + host + "/", null, name);
  for (const item of items) add(item.url, item);
  return [...sites.values()]
    .sort(
      (a, b) =>
        Number(b.host === prefix) - Number(a.host === prefix) ||
        b.strength - a.strength ||
        b.time - a.time ||
        a.host.localeCompare(b.host),
    )
    .slice(0, 3)
    .map(
      (site) =>
        site.tab || { url: site.homepage, title: site.host, hint: "Open site", time: site.time },
    );
}

export function rank(items, query, hiddenUrls = new Set()) {
  const words = normalize(query.trim()).split(/\s+/).filter(Boolean);
  const hits = [];
  for (const item of items) {
    if (hiddenUrls.has(item.url) || (!words.length && !item.tab)) continue;
    const title = normalize(item.title);
    const address = normalize(item.url.replace(/^https?:\/\/(www\.)?/, ""));
    const initials = title
      .split(/[^\p{L}\p{N}]+/u)
      .map((word) => word[0] || "")
      .join("");
    let score = item.tab ? 7 : item.hint === "Bookmark" ? 4 : 0;
    for (const word of words) {
      if (title === word || address.replace(/\/$/, "") === word) score += 100;
      else if (title.startsWith(word) || address.startsWith(word)) score += 60;
      else if (title.includes(" " + word)) score += 40;
      else if (title.includes(word) || address.includes(word)) score += 25;
      else if (word.length >= 2 && initials.startsWith(word)) score += 15;
      else {
        score = -1;
        break;
      }
    }
    if (score >= 0) hits.push({ item, score });
  }
  hits.sort((a, b) => b.score - a.score || b.item.time - a.item.time);
  const domains = siteMatches(items, query, hiddenUrls);
  const seen = new Set(domains.map((item) => item.url));
  return domains.concat(
    hits.flatMap(({ item }) => {
      // Separate open tabs at the same address may contain different drafts.
      if (domains.includes(item) || (!item.tab && seen.has(item.url))) return [];
      seen.add(item.url);
      return [item];
    }),
  );
}

export function completion(item, query) {
  if (!item || !query || !item.hint || item.text) return "";
  const domain = displayAddress(item.url).replace(/^www\./, "");
  return (
    [domain, item.title, item.url].find(
      (value) => value.length > query.length && value.toLowerCase().startsWith(query.toLowerCase()),
    ) || ""
  );
}
