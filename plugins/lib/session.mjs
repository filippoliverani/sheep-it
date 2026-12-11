// Herdr does not normalise paths (/tmp and /private/tmp), so every path is compared as its real path.
import { realpathSync } from "node:fs";
import { basename } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { spaceAt } from "../../prs/mods/prs/data.js";

const AGENT_START_MS = 5000;
const AGENT_RETRY_MS = 250;

function real(path) {
  if (!path) return path;
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
}

function parsed(r) {
  try {
    return JSON.parse(r.stdout || r.stderr);
  } catch {
    return {};
  }
}

function failure(json, r) {
  return new Error(`herdr: ${json.error?.message ?? (r.stderr || r.stdout).trim().split("\n")[0]}`);
}

function agentName(label, taken) {
  const base = label.toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^[^a-z]+/, "").slice(0, 32) || "agent";
  for (let n = 1; ; n++) {
    const suffix = n === 1 ? "" : `-${n}`;
    const name = base.slice(0, 32 - suffix.length) + suffix;
    if (!taken.has(name)) return name;
  }
}

export function createSession(exec) {
  const herdr = async (args) => {
    const r = await exec(process.env.HERDR_BIN_PATH ?? "herdr", args);
    return { ok: r.code === 0, json: parsed(r), r };
  };

  async function snapshot() {
    const { ok, json } = await herdr(["api", "snapshot"]);
    return ok ? json.result?.snapshot ?? null : null;
  }

  async function spacesAndPanes() {
    const s = await snapshot();
    if (!s) return { sp: [], ps: [] };
    const sp = s.workspaces.map((w) => ({
      id: w.workspace_id,
      machine: null,
      name: w.label ?? "",
      named: Boolean(w.label),
      folder: real(w.worktree?.checkout_path),
      tabs: s.tabs.filter((t) => t.workspace_id === w.workspace_id).map((t) => ({ id: t.tab_id })),
    }));
    const ps = s.panes.map((p) => ({ tab: p.tab_id, cwd: real(p.cwd) }));
    return { sp, ps };
  }

  async function focus(id) {
    return (await herdr(["workspace", "focus", id])).ok;
  }

  async function create(path, label) {
    const { ok, json, r } = await herdr(["workspace", "create", "--cwd", path, "--label", label, "--focus"]);
    if (!ok) throw failure(json, r);
    return json.result;
  }

  async function mainCheckout(path) {
    const r = await exec("git", ["worktree", "list", "--porcelain"], { cwd: path }).catch(() => null);
    if (!r || r.code !== 0) return null;
    return real(r.stdout.match(/^worktree (.+)$/m)?.[1]) ?? null;
  }

  async function ensure(path, label) {
    const at = real(path);
    const repo = await mainCheckout(at);
    if (repo) {
      const { ok, json, r } = await herdr(["worktree", "open", "--cwd", repo, "--path", at, "--label", label, "--focus"]);
      if (ok) {
        const id = json.result.workspace.workspace_id;
        if (json.result.already_open) await focus(id);
        return id;
      }
      if (json.error?.code !== "worktree_not_found") throw failure(json, r);
    }
    return (await create(at, label)).workspace.workspace_id;
  }

  async function tab(workspace, path) {
    const { ok, json, r } = await herdr(["tab", "create", "--workspace", workspace, "--cwd", path, "--focus"]);
    if (!ok) throw failure(json, r);
    await focus(workspace);
    return json.result;
  }

  // With `reuse`, a workspace already open on the path gets a new tab, as the
  // mod's handoff does, so a worktree does not end up with a workspace per
  // agent. Without it a workspace is always made: `work` finds a started
  // ticket by the workspace named after it.
  async function startAgent(path, label, argv, task, { reuse = false } = {}) {
    const at = real(path);
    const { sp, ps } = await spacesAndPanes();
    const open = reuse ? spaceAt(at, sp, ps) : null;
    const created = open ? await tab(open.id, at) : await create(at, label);
    const workspace = open ? open.id : created.workspace.workspace_id;
    const pane = created.root_pane.pane_id;
    const taken = new Set(((await snapshot())?.agents ?? []).map((a) => a.name).filter(Boolean));
    const args = ["agent", "start", agentName(label, taken), "--kind", basename(argv[0]), "--pane", pane, "--", ...argv.slice(1), task];
    const until = Date.now() + AGENT_START_MS;
    for (;;) {
      const { ok, json, r } = await herdr(args);
      if (ok) return { workspace, agent: json.result.agent.name };
      if (json.error?.code !== "agent_pane_busy" || Date.now() >= until) throw failure(json, r);
      await sleep(AGENT_RETRY_MS);
    }
  }

  async function tokens(workspaceId, source, map) {
    const args = ["workspace", "report-metadata", workspaceId, "--source", source];
    for (const [name, value] of Object.entries(map)) {
      if (value === null || value === undefined || value === "") args.push("--clear-token", name);
      else args.push("--token", `${name}=${value}`);
    }
    return (await herdr(args)).ok;
  }

  async function notify(title, body, sound = "request") {
    const { json } = await herdr(["notification", "show", title, "--body", body, "--sound", sound]);
    return json.result?.shown === true;
  }

  function context() {
    try {
      return JSON.parse(process.env.HERDR_PLUGIN_CONTEXT_JSON ?? "null");
    } catch {
      return null;
    }
  }

  function place() {
    const c = context();
    if (!c?.workspace_id) return null;
    return { path: real(c.worktree?.checkout_path ?? c.workspace_cwd) ?? null, space: c.workspace_id };
  }

  return { spacesAndPanes, focus, ensure, startAgent, tokens, notify, context, place };
}
