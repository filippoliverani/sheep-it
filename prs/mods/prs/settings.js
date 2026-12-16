export const REVIEW_PROMPT = "Review the GitHub pull request {url} at commit {head}. Read its diff from the file {diff}, saved at that commit (the pull request may have moved on since), and the code around it in this checkout. "
  + "Do not post to GitHub, push, or change files. "
  + "Return: explanation (what it does, in plain words, for someone who has not read it); summary (your judgement); verdict (approve, request-changes or comment); "
  + "body (the review comment to the author); findings, each a defect with severity (blocking, should-fix, nit), confidence (confirmed, plausible), "
  + "path from the repository root, line in the new version of the file, title, analysis, and comment (the inline comment to post, phrased as a question, with a fix when you have one); "
  + "pointers, each a path, line, a title of a few words, and the reason a human reviewer should read that code. "
  + "If you cannot return structured output, write that JSON to {out}.";

export const DEFAULTS = {
  projects: [],
  agent: ["claude"],
  tasks: {
    review: "Review {url}",
    comments: "Address the unresolved review comments on {url}",
    ci: "CI fails on {url}: find the failing job and fix it",
  },
  review: {
    prompt: REVIEW_PROMPT,
    command: ["claude", "-p", "--model", "opus", "--output-format", "json", "--json-schema", "{schema}"],
    resume: ["claude", "--resume", "{session}"],
  },
  editor: null,
  refreshMs: 300000,
};

export const config = { ...DEFAULTS };

export async function configure(load = () => import("./config.js")) {
  try {
    const mine = (await load()).default;
    Object.assign(config, DEFAULTS, mine, { tasks: { ...DEFAULTS.tasks, ...mine?.tasks }, review: { ...DEFAULTS.review, ...mine?.review } });
    return null;
  } catch (e) {
    return String(e?.message ?? e);
  }
}

// GitHub ignores case in both parts of "owner/name", so this does too.
export function listingOf(repo, projects = config.projects) {
  const [owner, name] = repo.toLowerCase().split("/");
  for (const project of projects) {
    if (project.owner.toLowerCase() !== owner) continue;
    const key = Object.keys(project.repos).find((k) => k.toLowerCase() === name);
    if (key !== undefined) return { project, checkout: project.repos[key] ?? null };
  }
  return null;
}
