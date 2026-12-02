import "../lib/register.mjs";
import test from "node:test";
import assert from "node:assert/strict";

const { look } = await import("./look.mjs");

function memoryStore(files = {}) {
  return {
    files,
    read: async (name) => files[name] ?? null,
    write: async (name, value) => { files[name] = structuredClone(value); },
    locked: async (_name, fn) => fn(),
  };
}

const loaded = (trees) => async () => ({
  v: 3, at: 1, errors: [], keys: ["ABC"], tickets: [], prs: [], trees,
  projects: [{ key: "ABC", name: "Acme", statuses: [], tracker: 0, at: 1 }],
  repos: [{ path: "/path/to/app", slug: "acme/shop" }],
});

test("a workspace on a branch naming ABC-1 gets ticket=ABC-1 and one on main gets it cleared", async () => {
  const reported = [];
  const session = {
    spacesAndPanes: async () => ({
      sp: [
        { id: "w1", machine: null, folder: "/path/to/app.abc-1-badge", tabs: [{ id: "w1:t1" }] },
        { id: "w2", machine: null, folder: "/path/to/app", tabs: [{ id: "w2:t1" }] },
      ],
      ps: [{ tab: "w1:t1", cwd: "/path/to/app.abc-1-badge/src" }, { tab: "w2:t1", cwd: "/path/to/app" }],
    }),
    tokens: async (id, _source, map) => { reported.push([id, map]); return true; },
  };

  await look({ store: memoryStore(), session, load: loaded([{ repo: "acme/shop", path: "/path/to/app.abc-1-badge", branch: "me/abc-1-badge" }]) });

  assert.deepEqual(reported, [["w1", { ticket: "ABC-1" }], ["w2", { ticket: null }]]);
});
