import "../lib/register.mjs";
import test from "node:test";
import assert from "node:assert/strict";

const { start, move, verbOf } = await import("./act.mjs");
const { config } = await import("../../work/mods/work/settings.js");

const ticket = { key: "ABC-2", summary: "A ticket nobody started", status: "To Do", project: "ABC", tracker: 0 };
const app = { path: "/path/to/app", slug: "acme/shop" };
const notes = { path: "/path/to/notes", slug: "acme/notes" };

function fakeSession() {
  const started = [];
  return { started, startAgent: async (path, label, _argv, task) => { started.push([path, label, task]); return {}; } };
}

const remember = async () => {};

test("a ticket with one checkout starts there; with two, nothing starts until one is chosen", async () => {
  const one = fakeSession();
  await start(ticket, [app], { session: one, choose: async () => { throw new Error("asked with one checkout"); }, remember });
  assert.deepEqual(one.started, [["/path/to/app", "ABC-2", "Start work on ABC-2"]]);

  const two = fakeSession();
  let offered = null;
  await start(ticket, [app, notes], { session: two, last: { ABC: notes.path }, remember, choose: async (_repos, at) => { offered = at; return null; } });
  assert.equal(offered, 1);
  assert.deepEqual(two.started, []);

  await start(ticket, [app, notes], { session: two, remember, choose: async (repos) => repos[1] });
  assert.deepEqual(two.started, [["/path/to/notes", "ABC-2", "Start work on ABC-2"]]);
});

function tracker() {
  const calls = [];
  return { calls, transition: async (...args) => { calls.push(args); } };
}

test("transition is not called when the answer is not y", async () => {
  const t = tracker();

  await move(ticket, ["Done"], { choose: async () => "Done", ask: async () => "\x1b", transition: t.transition });
  await move(ticket, ["Done"], { choose: async () => "Done", ask: async () => "n", transition: t.transition });

  assert.deepEqual(t.calls, []);
});

test("transition is called once on y", async () => {
  const t = tracker();
  let asked = null;

  await move(ticket, ["In Progress", "Done"], { choose: async () => "Done", ask: async (q) => { asked = q; return "y"; }, transition: t.transition });

  assert.equal(asked, "Move ABC-2 to Done? y/N");
  assert.deepEqual(t.calls, [["ABC-2", "Done"]]);
});

test("a ticket with no checkout opens in its tracker's name, or in the browser when the tracker has none", () => {
  const row = { kind: "ticket", ticket, kids: [], space: null };
  const url = (key) => `https://example.com/browse/${key}`;
  const was = config.trackers;
  try {
    config.trackers = [{ name: "Jira", url }];
    assert.equal(verbOf(row, { repos: [] }), "open in Jira");
    config.trackers = [{ url }];
    assert.equal(verbOf(row, { repos: [] }), "open in browser");
  } finally {
    config.trackers = was;
  }
});
