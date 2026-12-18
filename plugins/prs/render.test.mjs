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

  const heading = text.indexOf("Comments (4) · newest first");
  assert.ok(heading > -1, text);
  assert.ok(text.indexOf("README.md") < heading);
  assert.ok(heading < text.indexOf("bob commented"));
  assert.ok(text.indexOf("bob commented") < text.indexOf("alice commented"));
  assert.match(plain(detailText(DEMO.items[4], { ...DEMO_DETAIL, commentsTotal: 47 }, 100)), /Comments · newest 4 of 47/);
  assert.doesNotMatch(plain(detailText(DEMO.items[4], { ...DEMO_DETAIL, comments: [] }, 100)), /Comments/);
});

test("the detail says each review's verdict and draws a bot's long review as one line", () => {
  const text = plain(detailText(DEMO.items[4], DEMO_DETAIL, 100));

  assert.match(text, /alice ✗ requested changes /);
  assert.ok(text.indexOf("bob commented") < text.indexOf("alice ✗ requested changes"));
  assert.ok(text.indexOf("alice ✗ requested changes") < text.indexOf("review-bot (bot) reviewed"));
  assert.ok(text.indexOf("review-bot (bot) reviewed") < text.indexOf("alice commented"));
  assert.ok(text.split("\n").includes("  2 actionable comments inline · 11 lines"), text);
  assert.doesNotMatch(text, /Prompt for agents/);
  const bare = DEMO_DETAIL.comments.map((c) => (c.author === "review-bot" ? { ...c, gist: "" } : c));
  assert.ok(plain(detailText(DEMO.items[4], { ...DEMO_DETAIL, comments: bare }, 100)).split("\n").includes("  11 lines"));
});

test("an expanded detail draws a bot's review as plain text", () => {
  const text = plain(detailText(DEMO.items[4], DEMO_DETAIL, 100, { expanded: true }));
  const lines = text.split("\n");

  assert.match(DEMO_DETAIL.comments.find((c) => c.author === "review-bot").body, /<details>/);
  assert.ok(lines.includes("  Prompt for agents"), text);
  assert.ok(lines.includes("  In `app/models/order.rb`, cover the refund path with a spec."), text);
  assert.doesNotMatch(text, /<details|<summary|<sub|<!--/);
  assert.match(text, /review-bot \(bot\) reviewed/);
  assert.doesNotMatch(text, /· 11 lines/);
});

test("a person's comment is drawn as written in the popup", () => {
  const comments = [{ author: "alice", at: "2026-12-01T09:00:00Z", bot: false, body: "<details>\n<summary>Log</summary>\nx\n</details>" }];
  const text = plain(detailText(DEMO.items[4], { ...DEMO_DETAIL, comments }, 100));

  assert.ok(text.split("\n").includes("  <summary>Log</summary>"), text);
});

test("the popup drops hidden comments from the description and people's comments", () => {
  const detail = {
    ...DEMO_DETAIL,
    body: "<!-- Describe the change -->\n\nAdds the badge.\n\n```html\n<!-- kept -->\n```",
    comments: [{ author: "alice", at: "2026-12-01T09:00:00Z", bot: false, body: "Fine. <!-- sticky:1 -->\n<details>\n<summary>Log</summary>\nx\n</details>" }],
    threads: [{ ...DEMO_DETAIL.threads[0], comments: [{ author: "alice", at: "2026-12-01T09:00:00Z", body: "<!-- tool -->\nWhy not `find_by`?" }] }],
  };
  const text = plain(detailText(DEMO.items[4], detail, 100));
  const lines = text.split("\n").map((line) => line.trimEnd());

  assert.equal(lines[lines.findIndex((line) => /opened this pull request/.test(line)) + 1], "  Adds the badge.", text);
  assert.ok(lines.includes("  Fine."), text);
  assert.ok(lines.includes("  <summary>Log</summary>"), text);
  assert.ok(lines.includes("    Why not `find_by`?"), text);
  assert.match(text, /<!-- kept -->/);
  assert.doesNotMatch(text, /Describe the change|sticky:1|<!-- tool/);
});

test("a description of only hidden comments reads No description.", () => {
  const text = plain(detailText(DEMO.items[4], { ...DEMO_DETAIL, body: "<!-- Describe the change -->\n\n<!-- Checklist -->" }, 100));

  assert.ok(text.split("\n").includes("  No description."), text);
});
