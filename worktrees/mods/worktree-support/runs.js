// sheep-it: which `prs` agent runs are working in a place. Reads the entries of
// `prs.reviews`, `prs.address` and `prs.qa` as `prs` writes them; an entry with no
// `kind` is a review, as `prs` treats it. `dialog` is the `prs` props key that opens
// the run, and `url` its pull request.

const KINDS = {
  review: { label: "reviewing", dialog: "review" },
  triage: { label: "triaging", dialog: "address" },
  fix: { label: "fixing", dialog: "address" },
  qa: { label: "QA", dialog: "qa" },
};

const trim = (p) => p.replace(/\/+$/, "");

export function runningIn(path, indexes) {
  if (!path) return [];
  const newest = {};
  for (const [url, e] of indexes.flatMap((i) => Object.entries(i ?? {}))) {
    if (e?.status !== "running" || !e.worktree || trim(e.worktree) !== trim(path)) continue;
    const kind = e.kind ?? "review";
    const started = e.started ?? 0;
    if (!newest[kind] || started > newest[kind].started) newest[kind] = { url, started };
  }
  return Object.keys(KINDS).filter((k) => newest[k]).map((k) => ({ ...KINDS[k], url: newest[k].url }));
}
