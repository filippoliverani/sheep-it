import "../lib/register.mjs";
import test from "node:test";
import assert from "node:assert/strict";

const { listRows, chips } = await import("./render.mjs");
const { DEMO, rowsOf, scopesOf } = await import("../../work/mods/work/data.js");

const plain = (text) => text.replace(/\x1b\[[0-9;]*m/g, "");

test("the demo list has the heads Acme ABC 2, Internal DEF 1 and Other, and the chips All 6, ABC 2, DEF 1, Other 3", () => {
  const rows = listRows(DEMO, "", null, [], []);

  assert.deepEqual(rows.filter(([kind]) => kind === "project").map(([, , text]) => plain(text).trim()), ["Acme ABC 2", "Internal DEF 1", "Other"]);
  assert.equal(plain(chips(scopesOf(rowsOf(DEMO, "", [], [])), null)), "All 6  ABC 2  DEF 1  Other 3");
});

test("a linked pull request row names its author", () => {
  const rows = listRows(DEMO, "", null, [], []);
  const text = (id) => plain(rows.find(([, rowId]) => rowId === id)[2]);

  assert.match(text("p:https://example.com/10"), /\balice\b/);
  assert.doesNotMatch(text("p:https://example.com/7"), /\bme\b/);
});
