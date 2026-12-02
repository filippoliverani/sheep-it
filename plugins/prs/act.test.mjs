import "../lib/register.mjs";
import test from "node:test";
import assert from "node:assert/strict";

const { run } = await import("./act.mjs");

const theirs = { url: "https://example.com/acme/shop/pull/12", repo: "acme/shop", project: "Acme", number: 12, title: "Add the badge", author: "alice", mine: false, draft: false, reasons: ["review-requested"] };
const mine = { ...theirs, author: "me", mine: true, reasons: ["ci-pending"] };
const thread = { id: "t1", resolved: false, outdated: false, path: "app/models/order.rb", line: 42, canReply: true, canResolve: true, comments: [] };

function writers() {
  const calls = [];
  const record = (name) => async (...args) => { calls.push([name, ...args]); };
  return { calls, reply: record("reply"), resolve: record("resolve"), approve: record("approve"), merge: record("merge") };
}

const deps = (w, answer, compose = async () => "") => ({ writers: w, ask: async () => answer, compose, look: async () => {} });

test("approve is not called when the answer is not y", async () => {
  const w = writers();

  await run("approve", { item: theirs }, deps(w, "\x1b"));
  await run("approve", { item: theirs }, deps(w, "n"));

  assert.deepEqual(w.calls, []);
});

test("approve is called once on y", async () => {
  const w = writers();

  await run("approve", { item: theirs }, deps(w, "y"));

  assert.deepEqual(w.calls, [["approve", theirs.url]]);
});

test("merge is refused on a pull request that is not ready", async () => {
  const w = writers();
  let asked = 0;

  const result = await run("merge", { item: mine, method: "squash" }, { ...deps(w, "y"), ask: async () => { asked++; return "y"; } });

  assert.equal(asked, 0);
  assert.deepEqual(w.calls, []);
  assert.match(result.note, /not ready to merge/);
});

test("an empty reply calls nothing", async () => {
  const w = writers();

  const result = await run("reply", { item: theirs, thread }, deps(w, "y", async () => " \n\n "));

  assert.deepEqual(w.calls, []);
  assert.match(result.note, /empty reply/);
});
