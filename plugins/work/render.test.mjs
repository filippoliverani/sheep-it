import "../lib/register.mjs";
import test from "node:test";
import assert from "node:assert/strict";

const { listRows, chips, header } = await import("./render.mjs");
const { DEMO, rowsOf, scopesOf } = await import("../../work/mods/work/data.js");

const plain = (text) => text.replace(/\x1b\[[0-9;]*m/g, "");

// This file asserts colour codes: a NO_COLOR in the shell that runs it must not decide the result.
delete process.env.NO_COLOR;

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

test("the header says the note above its keys", () => {
  const lines = plain(header(DEMO, "", ["esc close"], 72, "Nothing in Work Switcher for this workspace")).split("\n");
  const without = plain(header(DEMO, "", ["esc close"], 72)).split("\n");

  assert.equal(lines[lines.indexOf("esc close") - 1], "Nothing in Work Switcher for this workspace");
  assert.ok(!without.includes("Nothing in Work Switcher for this workspace"), without.join("\n"));
});

test("every row ends on the list's right edge, with or without a workspace mark", () => {
  const rows = listRows(DEMO, "", null, [], [], 72).filter(([kind]) => kind !== "project").map(([, , text]) => plain(text));

  assert.deepEqual(rows.map((text) => text.length), rows.map(() => 72));
  assert.deepEqual(rows.map((text) => text.at(-1)), ["s", "○", "◌", "○", "o", "o", "✗", "◌", "○"]);
});

test("a ticket's pull requests hang from its summary's column, and one with no ticket puts its number in the key column", () => {
  const rows = listRows(DEMO, "", null, [], [], 72);
  const text = (id) => plain(rows.find(([, rowId]) => rowId === id)[2]);

  assert.equal(text("t:ABC-1").indexOf("A ticket with"), 11);
  assert.equal(text("p:https://example.com/7").indexOf("#7 fix-it"), 11);
  assert.equal(text("w:/tmp/demo.abc-1-more").indexOf("⎇ more"), 11);
  assert.ok(text("p:https://example.com/8").startsWith(" #8        shop · Chore "), text("p:https://example.com/8"));
  assert.ok(text("w:/tmp/demo.spike").startsWith(" ⎇         spike "), text("w:/tmp/demo.spike"));
});

test("a list too narrow for the key column keeps the short indent", () => {
  const rows = listRows(DEMO, "", null, [], [], 28);
  const text = (id) => plain(rows.find(([, rowId]) => rowId === id)[2]);

  assert.ok(text("p:https://example.com/7").startsWith("     #7 fix-it "), text("p:https://example.com/7"));
  assert.ok(text("p:https://example.com/9").startsWith(" #9 tools · "), text("p:https://example.com/9"));
});

test("colour is for state: keys and numbers take none, the repo and a project's key are dim", () => {
  const rows = listRows(DEMO, "", null, [], [], 72);
  const raw = (id) => rows.find(([, rowId]) => rowId === id)[2];

  assert.ok(raw("t:ABC-1").startsWith(" ABC-1 "), JSON.stringify(raw("t:ABC-1")));
  assert.ok(raw("p:https://example.com/9").startsWith(" #9        \x1b[2mtools ·\x1b[22m Somewhere else "), JSON.stringify(raw("p:https://example.com/9")));
  assert.equal(rows.find(([kind]) => kind === "project")[2], " \x1b[1mAcme\x1b[22m \x1b[2mABC 2\x1b[22m");
  assert.equal(rows.findLast(([kind]) => kind === "project")[2], " \x1b[1mOther\x1b[22m");
});

test("a ticket's stage is marked before its status: a dash for to do, a dot for started, neither a hollow circle", () => {
  const rows = listRows(DEMO, "", null, [], [], 72);
  const raw = (id) => rows.find(([, rowId]) => rowId === id)[2];

  assert.ok(raw("t:ABC-1").endsWith(" \x1b[33m•\x1b[39m In Progress"), JSON.stringify(raw("t:ABC-1")));
  assert.ok(plain(raw("t:ABC-2")).endsWith(" – To Do"), JSON.stringify(raw("t:ABC-2")));
  assert.ok(raw("t:ABC-2").includes("\x1b[2m–\x1b[22m"), JSON.stringify(raw("t:ABC-2")));
});

test("the stages a tracker gives each have a mark, and a ticket with none has no mark", () => {
  const ticket = (stage, n) => ({ key: `ABC-${n}`, summary: "A ticket", status: "Status", stage, type: "", priority: "", project: "ABC", tracker: 0 });
  const data = { ...DEMO, tickets: ["backlog", "todo", "started", "done", null].map(ticket), prs: [], trees: [] };

  const rows = listRows(data, "", null, [], [], 72).filter(([kind]) => kind === "ticket").map(([, , text]) => text.trimEnd().split("  ").at(-1).trim());

  assert.deepEqual(rows.map(plain), ["– Status", "– Status", "• Status", "• Status", "Status"]);
  assert.ok(rows[2].startsWith("\x1b[33m•"), JSON.stringify(rows[2]));
  assert.ok(rows[3].startsWith("\x1b[32m•"), JSON.stringify(rows[3]));
});

test("no row runs past a narrow list's edge: the author goes first, then the review, and the CI state stays", () => {
  const at = (width) => listRows(DEMO, "", null, [], [], width).filter(([kind]) => kind !== "project");
  const text = (width, id) => plain(at(width).find(([, rowId]) => rowId === id)[2]);

  for (const width of [28, 24, 20]) assert.deepEqual(at(width).map(([, , row]) => plain(row).length), at(width).map(() => width), `at ${width}`);
  assert.equal(text(28, "p:https://example.com/10"), "     #10 abc… needs review ◌");
  assert.equal(text(20, "p:https://example.com/10"), "     #10 abc-1-re… ◌");
  assert.ok(!text(28, "t:ABC-1").includes("•"), text(28, "t:ABC-1"));
});
