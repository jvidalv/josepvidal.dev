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

export function rank(items, query) {
  const words = normalize(query.trim()).split(/\s+/).filter(Boolean);
  const hits = [];
  for (const item of items) {
    if (!words.length && !item.tab) continue;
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
  const seen = new Set();
  return hits.flatMap(({ item }) => {
    // Separate open tabs at the same address may contain different drafts.
    if (!item.tab && seen.has(item.url)) return [];
    seen.add(item.url);
    return [item];
  });
}

export function completion(item, query) {
  if (!item || !query || !item.hint || item.text) return "";
  const domain = displayAddress(item.url).replace(/^www\./, "");
  return (
    [item.title, domain, item.url].find(
      (value) => value.length > query.length && value.toLowerCase().startsWith(query.toLowerCase()),
    ) || ""
  );
}
