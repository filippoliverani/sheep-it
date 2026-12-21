import "../lib/register.mjs";
import test from "node:test";
import assert from "node:assert/strict";

const { run } = await import("./act.mjs");
const { DEMO } = await import("../../prs/mods/prs/data.js");

const theirs = { url: "https://example.com/acme/shop/pull/12", repo: "acme/shop", project: "Acme", number: 12, title: "Add the badge", author: "alice", mine: false, draft: false, reasons: ["review-requested"] };
const mine = { ...theirs, author: "me", mine: true, reasons: ["ci-pending"] };
const thread = { id: "t1", resolved: false, outdated: false, path: "app/models/order.rb", line: 42, canReply: true, canResolve: true, comments: [] };

function writers() {
  const calls = [];
  const record = (name) => async (...args) => { calls.push([name, ...args]); };
  return { calls, reply: record("reply"), resolve: record("resolve"), approve: record("approve"), merge: record("merge"), comment: record("comment") };
}

const deps = (w, answer, compose = async () => "", posted = async () => {}) => ({ writers: w, ask: async () => answer, compose, posted, look: async () => {} });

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

test("a sent reply is no longer kept", async () => {
  const w = writers();
  const forgotten = [];

  await run("reply", { item: theirs, thread }, deps(w, "y", async () => "Fixed in abc123.", async (id) => { forgotten.push(id); }));

  assert.deepEqual(w.calls, [["reply", "t1", "Fixed in abc123."]]);
  assert.deepEqual(forgotten, ["t1"]);
});

test("a reply GitHub refuses stays kept, and the error says c opens it again", async () => {
  const forgotten = [];
  const refusing = { ...writers(), reply: async () => { throw new Error("HTTP 401: Bad credentials"); } };

  await assert.rejects(
    run("reply", { item: theirs, thread }, deps(refusing, "y", async () => "Fixed in abc123.", async (id) => { forgotten.push(id); })),
    { message: "HTTP 401: Bad credentials\nc opens your reply again" },
  );
  assert.deepEqual(forgotten, []);
});

test("an editor that exits with an error sends nothing and keeps the reply", async () => {
  const w = writers();
  const forgotten = [];

  const result = await run("reply", { item: theirs, thread }, deps(w, "y", async () => null, async (id) => { forgotten.push(id); }));

  assert.deepEqual(w.calls, []);
  assert.deepEqual(forgotten, []);
  assert.equal(result.note, "The editor exited with an error: nothing was sent  ·  c opens your reply again");
});

const quoted = { item: theirs, entry: { body: "Looks close.", bot: false }, subject: "PR_1", key: "k1" };

test("a quote reply posts under the pull request with the quote and the text", async () => {
  const w = writers();
  const forgotten = [];

  await run("comment", quoted, deps(w, "y", async (key, prefill) => `${prefill}Added the test.`, async (key) => { forgotten.push(key); }));

  assert.deepEqual(w.calls, [["comment", "PR_1", "> Looks close.\n\nAdded the test."]]);
  assert.deepEqual(forgotten, ["k1"]);
});

test("a quote reply with nothing under the quote is not sent and is kept", async () => {
  const w = writers();
  const forgotten = [];

  const result = await run("comment", quoted, deps(w, "y", async (key, prefill) => prefill, async (key) => { forgotten.push(key); }));

  assert.deepEqual(w.calls, []);
  assert.deepEqual(forgotten, []);
  assert.match(result.note, /under the quote/);
});

test("a quote reply on a demo row sends nothing", async () => {
  const w = writers();

  const result = await run("comment", { ...quoted, item: DEMO.items[0] }, deps(w, "y", async (key, prefill) => `${prefill}Added the test.`));

  assert.deepEqual(w.calls, []);
  assert.equal(result.note, "Demo rows send nothing to GitHub");
});
