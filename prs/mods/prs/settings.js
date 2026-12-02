export const DEFAULTS = {
  projects: [],
  agent: ["claude"],
  tasks: {
    review: "Review {url}",
    comments: "Address the unresolved review comments on {url}",
    ci: "CI fails on {url}: find the failing job and fix it",
  },
  refreshMs: 300000,
};

export const config = { ...DEFAULTS };

export async function configure(load = () => import("./config.js")) {
  try {
    const mine = (await load()).default;
    Object.assign(config, DEFAULTS, mine, { tasks: { ...DEFAULTS.tasks, ...mine?.tasks } });
    return null;
  } catch (e) {
    return String(e?.message ?? e);
  }
}

// Where config.js lists `repo` ("owner/name"): its project and local checkout
// (null when it names none). GitHub ignores case in both parts, so this does too.
export function listingOf(repo, projects = config.projects) {
  const [owner, name] = repo.toLowerCase().split("/");
  for (const project of projects) {
    if (project.owner.toLowerCase() !== owner) continue;
    const key = Object.keys(project.repos).find((k) => k.toLowerCase() === name);
    if (key !== undefined) return { project, checkout: project.repos[key] ?? null };
  }
  return null;
}
