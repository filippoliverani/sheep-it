const RANK = { indeterminate: 0, new: 1, done: 2 };

export function byCategory(items) {
  const rank = new Map();
  for (const i of items) {
    const s = i.fields?.status;
    if (s?.name && !rank.has(s.name)) rank.set(s.name, RANK[s.statusCategory?.key] ?? 3);
  }
  return [...rank].sort(([a, x], [b, y]) => x - y || a.localeCompare(b)).map(([name]) => name);
}

const STAGE = { new: "todo", indeterminate: "started", done: "done", triage: "backlog", backlog: "backlog", unstarted: "todo", started: "started", completed: "done", canceled: "done" };

export const stageOf = (category) => STAGE[category] ?? null;
