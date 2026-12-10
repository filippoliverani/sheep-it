import test from "node:test";
import assert from "node:assert/strict";
import { linear } from "./linear.js";

function stub(...answers) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    const a = answers.shift() ?? { status: 200, body: { data: {} } };
    return { ok: a.status >= 200 && a.status < 300, status: a.status, json: async () => a.body };
  };
  return { calls, fetch };
}

const ok = (data) => ({ status: 200, body: { data } });
const tracker = (s, token = () => "lin_api_key") => linear({ workspace: "example", token, fetch: s.fetch });

test("a ticket row is built from an assigned issue, with the key sent bare", async () => {
  const s = stub(ok({ viewer: { assignedIssues: { nodes: [
    { identifier: "DEF-1", title: "Fix the cart", url: "https://linear.app/example/issue/DEF-1", priorityLabel: "No priority", state: { name: "Todo", type: "unstarted" } },
    { identifier: "DEF-2", title: "Ship it", url: "https://linear.app/example/issue/DEF-2", priorityLabel: "High", state: { name: "In Progress", type: "started" } },
  ] } } }));
  const list = await tracker(s, async () => " lin_api_key\n").tickets();
  assert.deepEqual(list, [
    { key: "DEF-1", summary: "Fix the cart", status: "Todo", stage: "todo", type: "", priority: "", project: "DEF" },
    { key: "DEF-2", summary: "Ship it", status: "In Progress", stage: "started", type: "", priority: "High", project: "DEF" },
  ]);
  assert.equal(s.calls.length, 1);
  assert.equal(s.calls[0].url, "https://api.linear.app/graphql");
  assert.equal(s.calls[0].init.method, "POST");
  assert.equal(s.calls[0].init.headers.Authorization, "lin_api_key");
});

test("an error from Linear is thrown with its message", async () => {
  const s = stub({ status: 401, body: { errors: [{ message: "Authentication required, not authenticated" }] } });
  await assert.rejects(tracker(s).tickets(), { message: "linear: Authentication required, not authenticated" });
});

test("without an API key nothing is sent", async () => {
  const s = stub();
  await assert.rejects(tracker(s, async () => "").tickets(), { message: "linear: no API key" });
  assert.equal(s.calls.length, 0);
});

test("a ticket's text is its description, then its comments newest first, and says so", async () => {
  const s = stub(ok({ issue: { description: "What it asks for.", comments: { nodes: [
    { body: "First.", createdAt: "2026-01-02T10:00:00.000Z", user: { displayName: "alice" } },
    { body: "Second.", createdAt: "2026-02-03T10:00:00.000Z", user: null },
  ] } } }));
  const md = await tracker(s).detail("DEF-1");
  assert.equal(md, "What it asks for.\n\n---\n\n### Comments (2) · newest first\n\n**?** · 2026-02-03\n\nSecond.\n\n**alice** · 2026-01-02\n\nFirst.");
  assert.deepEqual(s.calls[0].body.variables, { id: "DEF-1" });
});

test("a ticket's comments are read from the newest end, by creation time", async () => {
  const s = stub(ok({ issue: { description: "What it asks for.", comments: { nodes: [] } } }));
  await tracker(s).detail("DEF-1");
  assert.match(s.calls[0].body.query, /comments\(first: 50, orderBy: createdAt\)/);
});

test("a single comment gets no order note", async () => {
  const s = stub(ok({ issue: { description: "What it asks for.", comments: { nodes: [
    { body: "First.", createdAt: "2026-01-02T10:00:00.000Z", user: { displayName: "alice" } },
  ] } } }));
  const md = await tracker(s).detail("DEF-1");
  assert.ok(md.endsWith("\n\n---\n\n### Comments (1)\n\n**alice** · 2026-01-02\n\nFirst."), md);
});

test("a ticket with more comments than were read says so", async () => {
  const nodes = [
    { body: "First.", createdAt: "2026-01-02T10:00:00.000Z", user: { displayName: "alice" } },
    { body: "Second.", createdAt: "2026-02-03T10:00:00.000Z", user: { displayName: "bob" } },
  ];
  const more = stub(ok({ issue: { description: "What it asks for.", comments: { pageInfo: { hasNextPage: true }, nodes } } }));
  assert.ok((await tracker(more).detail("DEF-1")).endsWith("\n\n*Only 2 comments are shown: the rest are in Linear.*"));
  const all = stub(ok({ issue: { description: "What it asks for.", comments: { pageInfo: { hasNextPage: false }, nodes } } }));
  assert.ok((await tracker(all).detail("DEF-1")).endsWith("\n\nFirst."));
});

test("a ticket without a description says so", async () => {
  const s = stub(ok({ issue: { description: null, comments: { nodes: [] } } }));
  assert.equal(await tracker(s).detail("DEF-1"), "*No description.*");
});

test("a move sends the id of the status named, ignoring case", async () => {
  const s = stub(
    ok({ issue: { id: "issue-uuid", team: { states: { nodes: [{ id: "state-todo", name: "Todo" }, { id: "state-review", name: "In Review" }] } } } }),
    ok({ issueUpdate: { success: true } }),
  );
  await tracker(s).transition("DEF-1", "in review");
  assert.equal(s.calls.length, 2);
  assert.deepEqual(s.calls[1].body.variables, { id: "issue-uuid", stateId: "state-review" });
});

test("a status the team does not have throws and changes nothing", async () => {
  const s = stub(ok({ issue: { id: "issue-uuid", team: { states: { nodes: [{ id: "state-todo", name: "Todo" }] } } } }));
  await assert.rejects(tracker(s).transition("DEF-1", "Blocked"), { message: 'no status "Blocked" in the team of DEF-1' });
  assert.equal(s.calls.length, 1);
});

test("a ticket carries its team's key as its project", async () => {
  const s = stub(ok({ viewer: { assignedIssues: { nodes: [
    { identifier: "DEF-1", title: "Fix the cart", url: "", priorityLabel: "High", state: { name: "Todo" }, team: { key: "DEF" } },
  ] } } }));
  const [ticket] = await tracker(s).tickets();
  assert.equal(ticket.project, "DEF");
});

test("a team's statuses come started first, then by Linear's own position", async () => {
  const s = stub(ok({ teams: { nodes: [{ key: "DEF", name: "Internal", states: { nodes: [
    { name: "Done", type: "completed", position: 0 },
    { name: "Todo", type: "unstarted", position: 1 },
    { name: "In Review", type: "started", position: 3 },
    { name: "Backlog", type: "backlog", position: 0 },
    { name: "In Progress", type: "started", position: 2 },
  ] } }] } }));
  assert.deepEqual(await tracker(s).projects(["DEF"]), [{ key: "DEF", name: "Internal", statuses: ["In Progress", "In Review", "Todo", "Backlog", "Done"] }]);
});

test("only the teams asked for are fetched, by key", async () => {
  const s = stub(ok({ teams: { nodes: [] } }));
  await tracker(s).projects(["DEF", "GHI"]);
  assert.equal(s.calls.length, 1);
  assert.deepEqual(s.calls[0].body.variables, { keys: ["DEF", "GHI"] });
});

test("asking for no team sends nothing", async () => {
  const s = stub();
  assert.deepEqual(await tracker(s).projects([]), []);
  assert.equal(s.calls.length, 0);
});

test("a request that cannot reach Linear is thrown as Linear's", async () => {
  const fetch = async () => { throw new TypeError("fetch failed"); };
  await assert.rejects(linear({ token: () => "lin_api_key", fetch }).tickets(), { message: "linear: fetch failed" });
});

test("an answer with no body is thrown as Linear's", async () => {
  const s = stub({ status: 200, body: null });
  await assert.rejects(tracker(s).tickets(), { message: /^linear: / });
});

test("a ticket's parts are its description and comments apart, for the mod to draw", async () => {
  const s = stub(ok({ issue: { description: "What it asks for.", comments: { pageInfo: { hasNextPage: true }, nodes: [
    { body: "First.", createdAt: "2026-01-02T10:00:00.000Z", user: { displayName: "alice" } },
  ] } } }));
  assert.deepEqual(await tracker(s).parts("DEF-1"), {
    description: "What it asks for.", comments: [{ author: "alice", at: "2026-01-02T10:00:00.000Z", body: "First." }], more: true, who: "Linear",
  });
});
