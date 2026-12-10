import "../lib/register.mjs";
import test from "node:test";
import assert from "node:assert/strict";

const { listRows, detailText } = await import("./render.mjs");
const { DEMO, DEMO_ARCHIVED, DEMO_DETAIL } = await import("../../prs/mods/prs/data.js");

const plain = (text) => text.replace(/\x1b\[[0-9;]*m/g, "");
const heads = (rows) => rows.filter(([kind, id]) => kind === "head" && id.startsWith("h:")).map((row) => plain(row.at(-1)).trim());

test("the demo list has both groups and ends with Archived 1", () => {
  const rows = listRows(DEMO, DEMO_ARCHIVED, 0, "", false);

  assert.deepEqual(heads(rows).map((h) => h.split(" ")[0]), ["Needs", "Waiting", "Archived"]);
  assert.equal(plain(rows.at(-1).at(-1)).trim(), "Archived 1");
});

test("an archived pull request is not counted in its group", () => {
  const rows = listRows(DEMO, DEMO_ARCHIVED, 0, "", true);

  assert.deepEqual(heads(rows), ["Needs me 8 · 2 changed", "Waiting on others 3", "Archived 1"]);
  assert.deepEqual(rows.filter(([kind]) => kind === "item").map(([, url]) => url).at(-1), "https://example.com/pr/12");
});

test("a failed check is named, and running and passed ones are counted", () => {
  const checks = [{ name: "rspec", state: "FAILURE" }, { name: "build", state: "PENDING" }, ...Array.from({ length: 14 }, (_, n) => ({ name: `job ${n}`, state: "SUCCESS" }))];

  const text = plain(detailText(DEMO.items[4], { ...DEMO_DETAIL, checks }, 100));

  assert.match(text, /✗ rspec {2}◌ 1 running {2}✓ 14 passed/);
});

test("the detail lists the conversation under a heading that names the order", () => {
  const text = plain(detailText(DEMO.items[4], DEMO_DETAIL, 100));

  const heading = text.indexOf("Comments (2) · newest first");
  assert.ok(heading > -1, text);
  assert.ok(text.indexOf("README.md") < heading);
  assert.ok(heading < text.indexOf("bob commented"));
  assert.ok(text.indexOf("bob commented") < text.indexOf("alice commented"));
  assert.match(plain(detailText(DEMO.items[4], { ...DEMO_DETAIL, commentsTotal: 47 }, 100)), /Comments · newest 2 of 47/);
  assert.doesNotMatch(plain(detailText(DEMO.items[4], { ...DEMO_DETAIL, comments: [] }, 100)), /Comments/);
});
