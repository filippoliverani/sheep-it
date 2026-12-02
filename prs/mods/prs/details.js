export function afterRefresh(details) {
  return Object.fromEntries(Object.entries(details).filter(([, d]) => d.loading));
}

export function checksShown(checks, most = 6) {
  const of = (state) => (checks ?? []).filter((c) => c.state === state);
  const failed = of("FAILURE");
  const out = failed.slice(0, most).map((c) => ({ state: "FAILURE", label: c.name }));
  if (failed.length > most) out.push({ state: "FAILURE", label: `${failed.length - most} more failed` });
  if (of("PENDING").length) out.push({ state: "PENDING", label: `${of("PENDING").length} running` });
  if (of("SUCCESS").length) out.push({ state: "SUCCESS", label: `${of("SUCCESS").length} passed` });
  return out;
}

export const stampOf = (item) => [item.updatedAt, item.head, item.ci, item.review].join("|");

const filled = (entry) => Object.keys(entry).some((k) => !["loading", "error", "stamp"].includes(k));

export function carried(cache, items) {
  const listed = new Set(items.map((i) => i.url));
  return Object.fromEntries(Object.entries(cache ?? {})
    .filter(([url, entry]) => listed.has(url) && entry.stamp && filled(entry))
    .map(([url, { loading, ...kept }]) => [url, kept]));
}

export function due(entry, item) {
  if (!entry) return true;
  return !entry.loading && Boolean(entry.stamp) && entry.stamp !== stampOf(item);
}
