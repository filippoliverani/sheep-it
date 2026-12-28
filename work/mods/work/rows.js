export function keyFinder(pattern) {
  const key = pattern ? new RegExp(pattern, "i") : null;
  return (...texts) => {
    if (!key) return null;
    for (const s of texts) {
      const m = s && key.exec(s);
      if (m) return m[0].toUpperCase();
    }
    return null;
  };
}

const escaped = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// A repo's `owner/name` is no word key: `acme/shop-3d-view` names no ticket.
export function patternOf(keys) {
  const words = keys.filter((k) => !k.includes("/"));
  if (!words.length) return null;
  return `(?<![A-Za-z0-9])(?:${words.map(escaped).join("|")})-\\d+`;
}

// A key is `PROJECT-N`, or `owner/repo#N` for an issue.
const isIssue = (key) => key.includes("#");
export const projectIn = (key) => (key ? key.slice(0, key.lastIndexOf(isIssue(key) ? "#" : "-")) : null);
export const shortKey = (key) => (isIssue(key) ? key.slice(key.lastIndexOf("#")) : key);

// The ticket a place names. A place is a pull request or a worktree: `{ repo, branch, title?, closes? }`. Nobody writes
// an issue's key in a branch or a title: an issue is the one a pull request closes, or the one whose number starts the
// branch (`12-fix-cart`, as GitHub's "Create a branch" names it), and only when it is in the list.
export function ticketOn(place, keyOf, tickets = []) {
  const word = keyOf(place.title, place.branch);
  if (word) return word;
  const issues = new Map(tickets.filter((t) => isIssue(t.key)).map((t) => [t.key.toLowerCase(), t.key]));
  if (!issues.size) return null;
  for (const c of place.closes ?? []) {
    const key = issues.get(c.toLowerCase());
    if (key) return key;
  }
  const n = /^(?:.*\/)?(\d+)-/.exec(place.branch ?? "")?.[1];
  return (n && place.repo && issues.get(`${place.repo}#${n}`.toLowerCase())) || null;
}

export function linkedTo(found, tickets, keyOf) {
  const mine = new Set(tickets.map((t) => t.key));
  return found.map((p) => ({ ...p, key: ticketOn(p, keyOf, tickets), linked: true })).filter((p) => mine.has(p.key));
}

export const slugOf = (branch) => (branch ?? "").split("/").pop();

export const repoSlugOf = (url) => url.trim().match(/[:/]([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/)?.[1] ?? url.trim();

// A ticket's tracker is its index in config.trackers, so a look made with other trackers is not usable.
export function freshLook(data, trackers) {
  if (data?.v !== 3) return null;
  const names = trackers.map((t) => t.name);
  const stamped = data.trackers ?? [];
  return stamped.length === names.length && stamped.every((n, i) => n === names[i]) ? data : null;
}

export const filterOf = (stored, scopes) => (scopes.some((s) => s.key === stored) ? stored : null);

export function scopesOf(rows) {
  const out = [];
  for (const r of rows) {
    if (r.kind === "project") { if (r.key != null) out.push({ key: r.key, count: r.count, tracker: r.tracker }); }
    else if (out.at(-1)?.key === "") out.at(-1).count += 1;
  }
  return out;
}
export function scopeFor(data, stored, asked, sp, ps) {
  const all = rowsOf(data, "", sp, ps);
  const scopes = scopesOf(all);
  const scope = scopes.length < 2 ? null : filterOf(stored, scopes);
  if (scope == null || !asked || !all.some((r) => r.id === asked)) return scope;
  return rowsOf(data, "", sp, ps, scope).some((r) => r.id === asked) ? scope : null;
}
export function jump(rows, id, by) {
  const groups = [];
  for (const r of rows) {
    if (r.kind === "project" || !groups.length) groups.push([]);
    if (r.kind !== "project") groups.at(-1).push(r.id);
  }
  const full = groups.filter((g) => g.length);
  if (!full.length) return null;
  const at = Math.max(0, full.findIndex((g) => g.includes(id)));
  return full[(at + by + full.length) % full.length][0];
}

// The checkouts a ticket can start in: an issue's are those of its own repo, any other ticket names no repo.
export const homesFor = (repos, key) => (isIssue(key) ? repos.filter((r) => r.slug.toLowerCase() === projectIn(key).toLowerCase()) : repos);

export const repoFor = (repos, last) => Math.max(0, repos.findIndex((r) => r.path === last));

const DAY = 86400000;

export function missing(tickets, prev, now, again) {
  const want = new Map();
  for (const t of tickets) {
    const had = prev?.find((p) => p.key === t.project && p.tracker === t.tracker);
    if (!again && had && now - had.at < DAY) continue;
    const keys = want.get(t.tracker) ?? [];
    if (!keys.includes(t.project)) want.set(t.tracker, [...keys, t.project]);
  }
  return want;
}

export function projectsFrom(tickets, read, prev, now) {
  const seen = new Map();
  for (const t of tickets) {
    const s = seen.get(t.project);
    if (!s || t.tracker < s.tracker) seen.set(t.project, { tracker: t.tracker, statuses: s?.statuses ?? [] });
    const { statuses } = seen.get(t.project);
    if (t.status && !statuses.includes(t.status)) statuses.push(t.status);
  }
  const at = (list, key, tracker) => list?.find((p) => p.key === key && p.tracker === tracker);
  return [...seen].map(([key, { tracker, statuses }]) => {
    const r = at(read, key, tracker);
    if (r) return { key, name: r.name, statuses: r.statuses, tracker, at: now };
    return at(prev, key, tracker) ?? { key, name: key, statuses, tracker, at: 0 };
  }).sort((a, b) => a.tracker - b.tracker || a.name.localeCompare(b.name));
}

export function ticketsOf(results, prev) {
  const tickets = [];
  const errors = [];
  results.forEach((r, i) => {
    if (r.status === "fulfilled") return tickets.push(...r.value.map((t) => ({ ...t, tracker: i })));
    tickets.push(...(prev ?? []).filter((t) => t.tracker === i));
    errors.push(String(r.reason?.message ?? r.reason));
  });
  return { tickets, errors };
}

export function rowsOf(data, filter, sp, ps, only = null) {
  if (!data) return [];
  const projects = data.projects ?? [];
  const keyIn = keyFinder(patternOf(data.keys ?? projects.map((p) => p.key)));
  const f = filter.trim().toLowerCase();
  const hit = (...texts) => !f || texts.some((s) => s && String(s).toLowerCase().includes(f));
  const place = (s) => {
    const tabs = new Set((s.tabs ?? []).map((c) => c.id));
    return ps.find((p) => tabs.has(p.tab) && p.cwd)?.cwd || s.folder;
  };
  const places = sp.filter((s) => !s.machine).map((s) => [s, place(s)]);
  const spaceAt = (path) => places.find(([, at]) => at === path || at?.startsWith(`${path}/`))?.[0] ?? null;
  const treeOf = (p) => p.fork ? null : data.trees.find((w) => w.repo === p.repo && w.branch === p.branch) ?? null;
  const used = new Set();
  const prRow = (p) => {
    const tree = treeOf(p);
    if (tree) used.add(tree.path);
    return { kind: "pr", id: `p:${p.url}`, pr: p, tree, space: tree ? spaceAt(tree.path) : null, shown: hit(p.title, p.branch, p.repo, `#${p.number}`, p.key, p.author) };
  };
  const treeRow = (w) => {
    used.add(w.path);
    return { kind: "tree", id: `w:${w.path}`, tree: w, space: spaceAt(w.path), shown: hit(w.branch, w.repo) };
  };
  const byKey = new Map(projects.map((p) => [p.key, p]));
  const groupOf = (key) => {
    const k = projectIn(key);
    return byKey.has(k) ? k : null;
  };
  const keyAt = new Map(data.trees.map((w) => [w.path, ticketOn(w, keyIn, data.tickets)]));
  const names = (s, key) => (isIssue(key)
    ? new RegExp(`^${escaped(key)}(?!\\d)`, "i").test(s.name)
    : s.name.toUpperCase().startsWith(key) && keyIn(s.name) === key);
  const groups = new Map([...projects.map((p) => [p.key, []]), [null, []]]);

  for (const p of projects) {
    const rank = (s) => {
      const i = p.statuses.indexOf(s);
      return i < 0 ? p.statuses.length : i;
    };
    const rows = groups.get(p.key);
    for (const t of data.tickets.filter((x) => x.project === p.key).sort((a, b) => rank(a.status) - rank(b.status))) {
      const kids = data.prs.filter((x) => x.key === t.key).map((x) => prRow(x));
      const branches = new Set(kids.map((k) => k.pr.branch));
      for (const w of data.trees) if (keyAt.get(w.path) === t.key && !branches.has(w.branch)) kids.push(treeRow(w));
      const named = sp.find((s) => s.named && names(s, t.key)) ?? null;
      const self = hit(t.key, t.summary, t.status, t.type, p.name, p.key);
      if (!self && !kids.some((k) => k.shown)) continue;
      rows.push({ kind: "ticket", id: `t:${t.key}`, ticket: t, kids, space: named, listed: rank(t.status) < p.statuses.length });
      for (const k of kids) if (self || k.shown) rows.push({ ...k, child: true });
    }
  }
  const mine = new Set(data.tickets.map((t) => t.key));
  for (const x of data.prs.filter((x) => !mine.has(x.key))) {
    const r = prRow(x);
    const g = groupOf(x.key);
    if (r.shown || hit(byKey.get(g)?.name, byKey.get(g)?.key)) groups.get(g).push(r);
  }
  for (const w of data.trees.filter((w) => !used.has(w.path))) {
    const r = treeRow(w);
    const g = groupOf(keyAt.get(w.path));
    if (r.shown || hit(byKey.get(g)?.name, byKey.get(g)?.key)) groups.get(g).push(r);
  }

  const inScope = (key) => only == null || (key ?? "") === only;
  const head = (key, rows) => ({ kind: "project", id: `g:${key ?? ""}`, key: key ?? "", title: byKey.get(key)?.name ?? "Other", tracker: byKey.get(key)?.tracker ?? null, count: key === null ? 0 : rows.filter((r) => r.kind === "ticket").length });
  const out = [];
  for (const [key, rows] of groups) {
    if (!rows.length || !inScope(key)) continue;
    if (projects.length) out.push(head(key, rows));
    out.push(...rows);
  }
  if (f && only != null) {
    const outside = [...groups].filter(([key, rows]) => rows.length && !inScope(key)).flatMap(([, rows]) => rows);
    if (outside.length) out.push({ kind: "project", id: "g:+", key: null, title: "In other projects", count: 0 }, ...outside);
  }
  return out;
}

export function rowAt(rows, at) {
  if (!at?.path && !at?.space) return null;
  const inside = (path) => Boolean(at.path && path && (at.path === path || at.path.startsWith(`${path}/`)));
  const here = (r) => inside(r.tree?.path) || Boolean(at.space && r.space?.id === at.space);
  const ticket = rows.find((r) => r.kind === "ticket" && (here(r) || r.kids.some(here)));
  if (ticket) return ticket.id;
  return rows.find((r) => (r.kind === "pr" || r.kind === "tree") && here(r))?.id ?? null;
}

// null: wait for the look that could hold the place. `{ id: null }`: nothing is there.
export function landingAt(rows, at, final) {
  if (!at) return null;
  const id = rowAt(rows, at);
  return id || final ? { id } : null;
}

// The numbers of the pull requests listed under a ticket, as `rowsOf` nests them: the ones whose ticket is in a listed
// project. A pull request with no ticket sits in the key column and does not count.
export function nestedNumbers(data) {
  const listed = new Set((data.projects ?? []).map((p) => p.key));
  const keys = new Set(data.tickets.filter((t) => listed.has(t.project)).map((t) => t.key));
  return data.prs.filter((p) => keys.has(p.key)).map((p) => p.number);
}
