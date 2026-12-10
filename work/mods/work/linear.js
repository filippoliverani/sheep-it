import { stageOf } from "./statuses.js";
import { commentsMd } from "./comments.js";

const API = "https://api.linear.app/graphql";

// How problems.js names this adapter's errors (`linear: …`) and the way to sign in again.
export const source = { program: "linear", who: "Linear", hint: "Check the key that token() in config.js prints" };

const TYPES = ["started", "unstarted", "backlog", "triage", "completed", "canceled"];
const rank = (type) => {
  const i = TYPES.indexOf(type);
  return i < 0 ? TYPES.length : i;
};

export function linear({ workspace, token, startTask, fetch = globalThis.fetch }) {
  async function gql(query, variables) {
    const key = (await token())?.trim();
    if (!key) throw new Error("linear: no API key");
    const res = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json", Authorization: key }, body: JSON.stringify({ query, variables }) })
      .catch((e) => { throw new Error(`linear: ${e?.message ?? e}`); });
    const body = await res.json().catch(() => null);
    if (body?.errors?.length) throw new Error(`linear: ${body.errors[0].message}`);
    if (!res.ok) throw new Error(`linear: HTTP ${res.status}`);
    if (!body?.data) throw new Error("linear: no data in the answer");
    return body.data;
  }

  return {
    name: "Linear",
    icon: "mods/work/logo-linear.svg",
    async tickets() {
      const d = await gql(`{ viewer { assignedIssues(first: 50, orderBy: updatedAt, filter: { state: { type: { nin: ["completed", "canceled"] } } }) { nodes { identifier title url priorityLabel state { name type } team { key } } } } }`);
      return d.viewer.assignedIssues.nodes.map((i) => ({
        key: i.identifier,
        summary: i.title,
        status: i.state?.name ?? "",
        stage: stageOf(i.state?.type),
        type: "",
        priority: i.priorityLabel === "No priority" ? "" : i.priorityLabel ?? "",
        project: i.team?.key ?? i.identifier.slice(0, i.identifier.lastIndexOf("-")),
      }));
    },
    async projects(keys) {
      if (!keys.length) return [];
      const d = await gql(`query($keys: [String!]) { teams(filter: { key: { in: $keys } }) { nodes { key name states { nodes { name type position } } } } }`, { keys });
      return d.teams.nodes.map((t) => ({
        key: t.key,
        name: t.name,
        statuses: [...t.states.nodes].sort((a, b) => rank(a.type) - rank(b.type) || a.position - b.position).map((s) => s.name),
      }));
    },
    async detail(key) {
      // Linear pages newest first and has no direction argument, so `first` is the newest end; `last` would be the oldest.
      const d = await gql(`query($id: String!) { issue(id: $id) { description comments(first: 50, orderBy: createdAt) { pageInfo { hasNextPage } nodes { body createdAt user { displayName } } } } }`, { id: key });
      const comments = (d.issue.comments?.nodes ?? []).map((c) => ({ author: c.user?.displayName, at: c.createdAt, body: c.body }));
      return [d.issue.description || "*No description.*", commentsMd(comments, { more: Boolean(d.issue.comments?.pageInfo?.hasNextPage) }, "Linear")].filter(Boolean).join("\n\n");
    },
    async transition(key, status) {
      const d = await gql(`query($id: String!) { issue(id: $id) { id team { states { nodes { id name } } } } }`, { id: key });
      const state = d.issue.team.states.nodes.find((s) => s.name.toLowerCase() === status.toLowerCase());
      if (!state) throw new Error(`no status "${status}" in the team of ${key}`);
      const r = await gql(`mutation($id: String!, $stateId: String!) { issueUpdate(id: $id, input: { stateId: $stateId }) { success } }`, { id: d.issue.id, stateId: state.id });
      if (r.issueUpdate?.success !== true) throw new Error(`${key} did not move`);
    },
    url: (key) => (workspace ? `https://linear.app/${workspace}/issue/${key}` : null),
    startTask,
  };
}
