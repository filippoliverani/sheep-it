import test from "node:test";
import assert from "node:assert/strict";
import { commentsMd } from "./comments.js";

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
