import "./register.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, realpath, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const { createSession } = await import("./session.mjs");
const { spaceAt } = await import("../../prs/mods/prs/data.js");

const fixture = (name) => readFile(new URL(`./fixtures/${name}.json`, import.meta.url), "utf8");

const LISTING = [
  "worktree /path/to/app",
  "HEAD 0000000000000000000000000000000000000000",
  "branch refs/heads/main",
  "",
  "worktree /path/to/.herdr/worktrees/app/abc-1-fix",
  "HEAD 0000000000000000000000000000000000000000",
  "branch refs/heads/abc-1-fix",
  "",
].join("\n");

function fakeExec(answer) {
  const calls = [];
  const exec = async (command, args) => {
    calls.push([command, ...args].join(" "));
    return { code: 0, stdout: "", stderr: "", ...(await answer(args, command)) };
  };
  return { exec, calls };
}

test("a workspace whose pane cwd is inside the path is found by spaceAt, through a symlink", async () => {
  const root = await mkdtemp(join(tmpdir(), "sheep-it-session-"));
  const real = join(await realpath(root), "real");
  await mkdir(join(real, "app"), { recursive: true });
  await mkdir(join(real, ".herdr/worktrees/app/abc-1-fix/src"), { recursive: true });
  await symlink(real, join(root, "link"));
  const snapshot = (await fixture("api-snapshot"))
    .replaceAll('"/private/path/to', `"${real}`)
    .replaceAll('"/path/to', `"${join(root, "link")}`)
    .replace(`"cwd": "${join(root, "link")}/.herdr/worktrees/app/abc-1-fix"`, `"cwd": "${join(root, "link")}/.herdr/worktrees/app/abc-1-fix/src"`);
  const { exec } = fakeExec((args, command) => command === "herdr" && args[0] === "api" && { stdout: snapshot });

  const { sp, ps } = await createSession(exec).spacesAndPanes();

  assert.equal(spaceAt(join(real, ".herdr/worktrees/app/abc-1-fix"), sp, ps)?.id, "w3");
  assert.equal(spaceAt(join(real, "app"), sp, ps)?.id, "w2");
});

test("ensure focuses the workspace already open on the path and creates none", async () => {
  const opened = await fixture("worktree-open");
  const { exec, calls } = fakeExec((args, command) => {
    if (command === "git") return { stdout: LISTING };
    if (args[0] === "worktree") return { stdout: opened };
  });

  const id = await createSession(exec).ensure("/path/to/.herdr/worktrees/app/abc-1-fix", "ABC-1 fix");

  assert.equal(id, "w3");
  assert.ok(calls.includes("herdr workspace focus w3"), calls.join("\n"));
  assert.ok(!calls.some((c) => c.startsWith("herdr workspace create")), calls.join("\n"));
});

test("ensure opens a workspace on a worktree that has none, from the repo's main checkout", async () => {
  const opened = await fixture("worktree-open-new");
  const { exec, calls } = fakeExec((args, command) => {
    if (command === "git") return { stdout: LISTING };
    if (args[0] === "worktree") return { stdout: opened };
  });

  const id = await createSession(exec).ensure("/path/to/.herdr/worktrees/app/abc-1-fix", "ABC-1 fix");

  assert.equal(id, "w7");
  assert.ok(
    calls.includes("herdr worktree open --cwd /path/to/app --path /path/to/.herdr/worktrees/app/abc-1-fix --label ABC-1 fix --focus"),
    calls.join("\n"),
  );
});

function agentHerdr(snapshot) {
  return async (args) => {
    if (args[0] === "api") return { stdout: snapshot };
    if (args[0] === "workspace" && args[1] === "create") return { stdout: await fixture("workspace-create") };
    if (args[0] === "tab") return { stdout: await fixture("tab-create") };
    if (args[0] === "agent") return { stdout: await fixture("agent-start") };
  };
}

test("startAgent with a workspace open on the path creates a tab there and no workspace", async () => {
  const { exec, calls } = fakeExec(agentHerdr(await fixture("api-snapshot")));

  const started = await createSession(exec).startAgent("/path/to/.herdr/worktrees/app/abc-1-fix", "#1 fix", ["claude"], "Review it", { reuse: true });

  assert.equal(started.workspace, "w3");
  assert.ok(calls.includes("herdr tab create --workspace w3 --cwd /path/to/.herdr/worktrees/app/abc-1-fix --focus"), calls.join("\n"));
  assert.ok(calls.some((c) => c.startsWith("herdr agent start") && c.includes("--pane w3:p2")), calls.join("\n"));
  assert.ok(calls.includes("herdr workspace focus w3"), calls.join("\n"));
  assert.ok(!calls.some((c) => c.startsWith("herdr workspace create")), calls.join("\n"));
});

test("startAgent creates a workspace on a path that has one open, unless asked to reuse it", async () => {
  const { exec, calls } = fakeExec(agentHerdr(await fixture("api-snapshot")));

  await createSession(exec).startAgent("/path/to/.herdr/worktrees/app/abc-1-fix", "ABC-1", ["claude"], "Start ABC-1");

  assert.ok(calls.includes("herdr workspace create --cwd /path/to/.herdr/worktrees/app/abc-1-fix --label ABC-1 --focus"), calls.join("\n"));
  assert.ok(!calls.some((c) => c.startsWith("herdr tab create")), calls.join("\n"));
});

test("startAgent with no workspace open on the path creates a workspace", async () => {
  const { exec, calls } = fakeExec(agentHerdr(await fixture("api-snapshot")));

  const started = await createSession(exec).startAgent("/path/to/other", "ABC-2", ["claude"], "Start ABC-2");

  assert.equal(started.workspace, "w4");
  assert.ok(calls.includes("herdr workspace create --cwd /path/to/other --label ABC-2 --focus"), calls.join("\n"));
  assert.ok(calls.some((c) => c.startsWith("herdr agent start") && c.includes("--pane w4:p1")), calls.join("\n"));
  assert.ok(!calls.some((c) => c.startsWith("herdr tab create")), calls.join("\n"));
});

test("ensure creates a workspace on a folder that is not a worktree", async () => {
  const created = await fixture("workspace-create");
  const notFound = '{"error":{"code":"worktree_not_found","message":"worktree path not found"}}';
  const { exec, calls } = fakeExec((args, command) => {
    if (command === "git") return { stdout: LISTING };
    if (args[0] === "worktree") return { code: 1, stdout: notFound };
    if (args[1] === "create") return { stdout: created };
  });

  const id = await createSession(exec).ensure("/path/to/shop", "ABC-2");

  assert.equal(id, "w4");
  assert.ok(calls.includes("herdr workspace create --cwd /path/to/shop --label ABC-2 --focus"), calls.join("\n"));
});

async function withContext(value, run) {
  const before = process.env.HERDR_PLUGIN_CONTEXT_JSON;
  if (value === undefined) delete process.env.HERDR_PLUGIN_CONTEXT_JSON;
  else process.env.HERDR_PLUGIN_CONTEXT_JSON = value;
  try {
    return await run();
  } finally {
    if (before === undefined) delete process.env.HERDR_PLUGIN_CONTEXT_JSON;
    else process.env.HERDR_PLUGIN_CONTEXT_JSON = before;
  }
}

test("place gives the focused workspace's checkout as a real path, and its id", async () => {
  const root = await mkdtemp(join(tmpdir(), "sheep-it-session-"));
  const real = join(await realpath(root), "real");
  await mkdir(join(real, ".herdr/worktrees/app/abc-1-fix"), { recursive: true });
  await symlink(real, join(root, "link"));
  const context = (await fixture("context-popup-worktree")).replaceAll('"/path/to', `"${join(root, "link")}`);
  const { exec } = fakeExec(() => ({}));

  const place = await withContext(context, () => createSession(exec).place());

  assert.deepEqual(place, { path: join(real, ".herdr/worktrees/app/abc-1-fix"), space: "w7" });
});

test("place gives nothing when Herdr gave no context", async () => {
  const { exec } = fakeExec(() => ({}));

  assert.equal(await withContext(undefined, () => createSession(exec).place()), null);
  assert.equal(await withContext("not json", () => createSession(exec).place()), null);
});
