import "../lib/register.mjs";
import test from "node:test";
import assert from "node:assert/strict";

const { look, backedOff, itemsOn, hereOf } = await import("./look.mjs");

const URL_1 = "https://example.com/acme/shop/pull/1";
const asking = { url: URL_1, repo: "acme/shop", project: "Acme", number: 1, title: "Add the badge", branch: "abc-1-badge", head: "c1", author: "alice", mine: false, draft: false, updatedAt: "2026-12-01T10:00:00Z", review: "REVIEW_REQUIRED", ci: "SUCCESS", myReviewAt: null, group: "needs", reasons: ["review-requested"] };
const quiet = { ...asking, reasons: ["mention"] };

function memoryStore(files = {}) {
  return {
    files,
    read: async (name) => files[name] ?? null,
    write: async (name, value) => { files[name] = structuredClone(value); },
    locked: async (_name, fn) => fn(),
  };
}

function fakeSession(shown = () => true) {
  const told = [];
  return {
    told,
    notify: async (title, body) => { told.push(title); return shown(title); },
    tokens: async () => true,
    spacesAndPanes: async () => ({ sp: [], ps: [] }),
  };
}

const loaded = (items) => async (prev) => ({ at: Date.now(), me: "me", items, errors: [], seen: prev?.seen ?? [] });

test("the first look posts nothing", async () => {
  const store = memoryStore();
  const session = fakeSession();

  await look({ store, session, load: loaded([asking]) });

  assert.deepEqual(session.told, []);
  assert.equal(store.files.data.items.length, 1);
});

test("a pull request that starts asking for my review posts one alert, and the next look posts none", async () => {
  const store = memoryStore();
  const session = fakeSession();
  await look({ store, session, load: loaded([quiet]) });

  await look({ store, session, load: loaded([asking]) });
  await look({ store, session, load: loaded([asking]) });

  assert.deepEqual(session.told, ["Review requested: #1 Add the badge"]);
});

test("an alert not shown is posted again at the next look, and counts as unread", async () => {
  const store = memoryStore();
  let attached = false;
  const session = fakeSession(() => attached);
  await look({ store, session, load: loaded([quiet]) });

  await look({ store, session, load: loaded([asking]) });
  assert.equal(store.files.data.unread.length, 1);
  attached = true;
  await look({ store, session, load: loaded([asking]) });
  await look({ store, session, load: loaded([asking]) });

  assert.equal(session.told.length, 2);
  assert.equal(store.files.data.unread.length, 1);
});

test("two alerts in one look are both posted, in order, with a wait between them", async () => {
  const store = memoryStore();
  const session = fakeSession();
  const wait = async (ms) => { session.told.push(`wait ${ms}`); };
  const other = { ...asking, url: "https://example.com/acme/shop/pull/2", number: 2, title: "Fix the cart" };
  await look({ store, session, load: loaded([quiet, { ...other, reasons: ["mention"] }]), wait });

  await look({ store, session, load: loaded([asking, other]), wait });

  assert.deepEqual(session.told, ["Review requested: #1 Add the badge", "wait 1100", "Review requested: #2 Fix the cart"]);
});

test("a failed look keeps the rows and posts no alert", async () => {
  const store = memoryStore();
  const session = fakeSession();
  const offline = async (prev) => ({ items: [], ...prev, stale: prev?.at ?? null, fails: 1, at: Date.now(), errors: ["gh: error connecting to api.github.com"] });
  await look({ store, session, load: offline });
  await look({ store, session, load: loaded([asking]) });

  const wrote = await look({ store, session, load: offline });

  assert.deepEqual(wrote.items.map((i) => i.url), [URL_1]);
  assert.deepEqual(store.files.data.errors, ["gh: error connecting to api.github.com"]);
  assert.deepEqual(session.told, []);
});

test("a look that keeps failing to sign in waits longer, and one that cannot connect does not", () => {
  const every = 300000;
  const now = Date.parse("2026-12-01T10:00:00Z");
  const failing = (errors, ago) => ({ errors, fails: 3, at: now - ago });
  assert.equal(backedOff(failing(["gh: HTTP 401: Bad credentials"], 60000), every, now), true);
  assert.equal(backedOff(failing(["gh: HTTP 401: Bad credentials"], 1300000), every, now), false);
  assert.equal(backedOff(failing(["gh: error connecting to api.github.com"], 60000), every, now), false);
  assert.equal(backedOff({ errors: [], at: now }, every, now), false);
});

test("itemsOn gives a workspace the first listed pull request whose worktree it is in", () => {
  const second = { ...asking, url: "https://example.com/acme/shop/pull/2", number: 2 };
  const elsewhere = { ...asking, url: "https://example.com/acme/shop/pull/3", number: 3 };
  const paths = new Map([[asking.url, "/path/to/app.abc-1-badge"], [second.url, "/path/to/app.abc-1-badge"]]);
  const sp = [
    { id: "w1", machine: null, folder: "/path/to/app.abc-1-badge", tabs: [{ id: "w1:t1" }] },
    { id: "w2", machine: null, folder: "/path/to/app", tabs: [{ id: "w2:t1" }] },
  ];
  const ps = [{ tab: "w1:t1", cwd: "/path/to/app.abc-1-badge/src" }, { tab: "w2:t1", cwd: "/path/to/app" }];

  const on = itemsOn([asking, second, elsewhere], paths, sp, ps);

  assert.equal(on.get("w1"), asking);
  assert.equal(on.has("w2"), false);
});

test("hereOf jumps to the workspace's pull request, showing archived ones when it is archived, else says none is there", () => {
  const view = { since: 0, showArchived: false, here: "w1" };

  assert.deepEqual(hereOf(asking, {}, view), { here: null, jump: URL_1, showArchived: false });
  assert.deepEqual(hereOf(asking, { [URL_1]: Date.parse("2026-12-02T10:00:00Z") }, view), { here: null, jump: URL_1, showArchived: true });
  assert.deepEqual(hereOf(asking, {}, { ...view, showArchived: true }), { here: null, jump: URL_1, showArchived: true });
  assert.deepEqual(hereOf(null, {}, view), { here: null, note: "No listed pull request is on this workspace" });
});
