import test from "node:test";
import assert from "node:assert/strict";
import { commentsMd, when, ticketView, detailView } from "./comments.js";

test("comments are listed newest first by their time, offsets included, under a heading that says so", () => {
  const md = commentsMd([
    { author: "alice", at: "2026-01-03T01:00:00.000+0000", body: "Earlier." },
    { author: null, at: "2026-01-02T23:00:00.000-0500", body: "Later." },
  ], {}, "Jira");
  assert.equal(md, "---\n\n### Comments (2) · newest first\n\n**?** · 2026-01-02\n\nLater.\n\n**alice** · 2026-01-03\n\nEarlier.");
});

test("a ticket with more comments than were read ends with a line naming the count and the tracker", () => {
  const comments = [
    { author: "alice", at: "2026-01-02T10:00:00.000+0000", body: "First." },
    { author: "bob", at: "2026-02-03T10:00:00.000+0000", body: "Second." },
  ];
  assert.ok(commentsMd(comments, { more: true }, "Linear").endsWith("\n\nFirst.\n\n*Only 2 comments are shown: the rest are in Linear.*"));
  assert.ok(commentsMd(comments, { more: false }, "Linear").endsWith("\n\nFirst."));
});

test("when the tracker gives its total, a cut-off heading says newest N of T, as prs does", () => {
  const comments = [
    { author: "alice", at: "2026-01-02T10:00:00.000+0000", body: "First." },
    { author: "bob", at: "2026-02-03T10:00:00.000+0000", body: "Second." },
  ];
  const cut = commentsMd(comments, { total: 5 }, "Jira");
  assert.ok(cut.startsWith("---\n\n### Comments · newest 2 of 5\n\n**bob**"), cut);
  assert.ok(cut.endsWith("\n\nFirst.\n\n*Only 2 comments are shown: the rest are in Jira.*"), cut);
  const whole = commentsMd(comments, { total: 2 }, "Jira");
  assert.ok(whole.startsWith("---\n\n### Comments (2) · newest first\n\n"), whole);
  assert.ok(whole.endsWith("\n\nFirst."), whole);
});

test("a comment's age reads as hours, days and weeks, then as its date", () => {
  const now = Date.parse("2026-12-10T12:00:00Z");
  assert.equal(when("2026-12-10T11:30:00Z", now), "just now");
  assert.equal(when("2026-12-10T07:00:00Z", now), "5h ago");
  assert.equal(when("2026-12-08T11:00:00Z", now), "2d ago");
  assert.equal(when("2026-11-20T12:00:00Z", now), "2w ago");
  assert.equal(when("2026-01-03T10:00:00.000+0100", now), "on 2026-01-03");
  assert.equal(when(undefined, now), "");
});

test("a ticket's view holds the description, the heading, the comments newest first with an id each, and the cut-off note", () => {
  const view = ticketView({ description: "What it asks for.", who: "Jira", total: 5, comments: [
    { author: "alice", at: "2026-01-02T10:00:00.000+0000", body: "First." },
    { author: "bob", at: "2026-02-03T10:00:00.000+0000", body: "Second." },
    { author: "bob", at: "2026-02-03T10:00:00.000+0000", body: "Second again." },
  ] });
  assert.equal(view.description, "What it asks for.");
  assert.equal(view.heading, "Comments · newest 3 of 5");
  assert.deepEqual(view.comments.map((c) => c.body), ["Second.", "Second again.", "First."]);
  assert.deepEqual(view.comments.map((c) => c.id), ["2026-02-03T10:00:00.000+0000-bob", "2026-02-03T10:00:00.000+0000-bob#2", "2026-01-02T10:00:00.000+0000-alice"]);
  assert.equal(view.note, "Only 3 comments are shown: the rest are in Jira.");
  assert.ok(view.md.startsWith("What it asks for.\n\n---\n\n### Comments · newest 3 of 5\n\n**bob** · 2026-02-03\n\nSecond."), view.md);
});

test("a ticket's view without a description or comments has no heading and no note, and its Markdown says so", () => {
  const view = ticketView({ description: "", comments: [], who: "Linear" });
  assert.deepEqual({ description: view.description, heading: view.heading, comments: view.comments, note: view.note }, { description: "", heading: "", comments: [], note: "" });
  assert.equal(view.md, "*No description.*");
  assert.equal(ticketView({ description: "Ask.", comments: [{ author: "alice", at: "2026-01-02T10:00:00Z", body: "One." }], who: "Linear" }).heading, "Comments (1)");
});

test("a tracker with only `detail` gets its Markdown drawn as the description, comments included", () => {
  assert.deepEqual(detailView("Ask.\n\n---\n\n### Comments (1)"), { description: "Ask.\n\n---\n\n### Comments (1)", md: "Ask.\n\n---\n\n### Comments (1)" });
  assert.deepEqual(detailView(undefined), { description: "", md: "" });
});
