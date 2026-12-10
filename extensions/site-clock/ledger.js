const sites = new Map([
  ["mediavida.com", "Mediavida"],
  ["reddit.com", "Reddit"],
  ["news.ycombinator.com", "Hacker News"],
  ["redcafe.net", "RedCafe"],
  ["foros.acb.com", "Foro ACB"],
  ["youtube.com", "YouTube"],
]);

export function siteFor(url) {
  const host = new URL(url).hostname;
  for (const [domain, site] of sites) {
    if (host === domain || host.endsWith("." + domain)) return site;
  }
}

export function dayKey(time) {
  const date = new Date(time);
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

// One foreground interval can straddle local midnight, including on a DST change.
export function portions(start, end) {
  const parts = [];
  while (start < end) {
    const midnight = new Date(start);
    midnight.setHours(24, 0, 0, 0);
    const stop = Math.min(end, midnight.getTime());
    parts.push({ day: dayKey(start), elapsed: stop - start });
    start = stop;
  }
  return parts;
}
