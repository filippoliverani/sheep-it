import { exec } from "herdr";
import { adf } from "./adf.js";
import { byCategory, stageOf } from "./statuses.js";
import { commentsMd } from "./comments.js";

// How problems.js names acli's errors (`acli: …`) and the way to sign in again.
export const source = { program: "acli", who: "Jira", command: "acli jira auth login" };

// acli retries a hung request after about 30 s: this leaves room for two retries.
const TIMEOUT = 90000;

async function acli(...args) {
  const r = await exec("acli", ["jira", ...args], { timeout: TIMEOUT }).catch((e) => { throw new Error(`acli: ${e?.message ?? e}`); });
  if (r.code !== 0) throw new Error(`acli: ${(r.stderr || r.stdout).trim().split("\n")[0]}`);
  return r.stdout;
}

export function jira({ jql, url, startTask }) {
  return {
    name: "Jira",
    icon: "mods/work/logo-jira.svg",
    async tickets() {
      const list = JSON.parse(await acli("workitem", "search", "--jql", jql, "--limit", "50", "--json"));
      return list.map((i) => ({
        key: i.key,
        summary: i.fields.summary,
        status: i.fields.status?.name ?? "",
        stage: stageOf(i.fields.status?.statusCategory?.key),
        type: i.fields.issuetype?.name ?? "",
        priority: i.fields.priority?.name ?? "",
        project: i.key.slice(0, i.key.lastIndexOf("-")),
      }));
    },
    projects: (keys) => Promise.all(keys.map(async (key) => {
      const [view, sample] = await Promise.all([
        acli("project", "view", "--key", key, "--json"),
        acli("workitem", "search", "--jql", `project = "${key}" AND updated >= -30d ORDER BY updated DESC`, "--fields", "key,status", "--limit", "50", "--json"),
      ]);
      return { key, name: JSON.parse(view).name ?? key, statuses: byCategory(JSON.parse(sample)) };
    })),
    async detail(key) {
      // Jira's embedded `comment` field holds the latest 5000 comments; `comment list --order -created` would pin the end but drops dates and the ADF body.
      const i = JSON.parse(await acli("workitem", "view", key, "--fields", "summary,status,description,comment,priority,issuetype", "--json"));
      const comments = (i.fields.comment?.comments ?? []).map((c) => ({ author: c.author?.displayName, at: c.created, body: adf(c.body) }));
      return [adf(i.fields.description) || "*No description.*", commentsMd(comments, { total: Number(i.fields.comment?.total) }, "Jira")].filter(Boolean).join("\n\n");
    },
    async transition(key, status) {
      const r = await exec("acli", ["jira", "workitem", "transition", "--key", key, "--status", status, "--yes"], { timeout: TIMEOUT });
      if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim().split("\n").pop());
    },
    url: (key) => (url ? `${url}/browse/${key}` : null),
    startTask,
  };
}
