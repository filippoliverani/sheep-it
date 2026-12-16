export const REVIEW_PROMPT = "Review the GitHub pull request {url} at commit {head}. Read its diff from the file {diff}, saved at that commit (the pull request may have moved on since), and the code around it in this checkout. "
  + "Do not post to GitHub, push, or change files. "
  + "Return: explanation (what it does, in plain words, for someone who has not read it); summary (your judgement); verdict (approve, request-changes or comment); "
  + "body (the review comment to the author); findings, each a defect with severity (blocking, should-fix, nit), confidence (confirmed, plausible), "
  + "path from the repository root, line in the new version of the file, title, analysis, and comment (the inline comment to post, phrased as a question, with a fix when you have one); "
  + "pointers, each a path, line, a title of a few words, and the reason a human reviewer should read that code. "
  + "If you cannot return structured output, write that JSON to {out}.";

export const TRIAGE_PROMPT = "You are helping the author of the GitHub pull request {url} answer its review. This checkout is at commit {head}; the pull request's diff at that commit is in the file {diff}. "
  + "The comments to address are in the file {comments}: JSON, each with an id, its kind (thread, review or conversation), its author, whether the author is a bot, its text, and for a thread its file, line and earlier messages. "
  + "Do not change files, commit, push or post anything. "
  + "For each comment return: id (as given); title: what the comment asks for, in at most eight words; "
  + "verdict: confirmed when you can name the input or state that makes its claim right, refuted when you can name where the claim fails, unproven when you can do neither, none when it makes no claim to check (a question, thanks, a bot notice); "
  + "evidence: file:line and why; reply: what the author answers, short, plain and in the first person, with no commit reference, terse and factual for a bot, empty when no answer is needed; "
  + "plan: when the comment should be fixed, the change to make, specific enough for another agent to implement test-first, else empty. "
  + "Also return summary: one paragraph on the review as a whole.";

export const FIX_PROMPT = "This checkout holds the GitHub pull request {url} at commit {head}. The approved fixes are in the file {plans}: JSON, each with an id, the comment and the plan to follow. "
  + "Implement all of them in one pass, so fixes that touch the same code agree. For each change in behaviour, write a failing test first, then the fix, and run the affected tests. "
  + "Fold each fix into the commit of this pull request that introduced the code it changes (`gh pr view {url} --json commits` lists them): `git commit --fixup <sha>`, then `GIT_SEQUENCE_EDITOR=: git rebase -i --autosquash <first commit of the pull request>^`; "
  + "use `git commit --amend` when that commit is HEAD, and one new commit when the code is not from this pull request. "
  + "Leave no uncommitted changes. Never push and never post to GitHub. "
  + "Return: summary; comments, each with its id, status (fixed or not-fixed), summary (what changed, or why not) and files (paths changed for it); "
  + "tests: the last test command you ran, whether it passed, and the last lines of its output. "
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
  address: {
    triage: { prompt: TRIAGE_PROMPT, command: ["claude", "-p", "--model", "opus", "--output-format", "json", "--json-schema", "{schema}", "--tools", "Read,Grep,Glob", "--allowedTools", "Read,Grep,Glob"] },
    fix: { prompt: FIX_PROMPT, command: ["claude", "-p", "--model", "opus", "--output-format", "json", "--json-schema", "{schema}"] },
    resume: ["claude", "--resume", "{session}"],
  },
  editor: null,
  refreshMs: 300000,
};

export const config = { ...DEFAULTS };

export async function configure(load = () => import("./config.js")) {
  try {
    const mine = (await load()).default;
    const D = DEFAULTS;
    Object.assign(config, D, mine, {
      tasks: { ...D.tasks, ...mine?.tasks },
      review: { ...D.review, ...mine?.review },
      address: { ...D.address, ...mine?.address, triage: { ...D.address.triage, ...mine?.address?.triage }, fix: { ...D.address.fix, ...mine?.address?.fix } },
    });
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
