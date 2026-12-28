import test from "node:test";
import assert from "node:assert/strict";
import { ticketsOf, partsOf, moveOf, keyParts, urlOf } from "./issues.js";

const ISSUE = { number: 12, title: "Cart total is wrong", state: "OPEN", repository: { nameWithOwner: "acme/shop" }, issueType: { name: "Bug" } };

test("an open issue is a ticket of its repo", () => {
  assert.deepEqual(ticketsOf({ data: { found: { nodes: [ISSUE] } } }), [
    { key: "acme/shop#12", summary: "Cart total is wrong", status: "Open", stage: "todo", type: "Bug", priority: "", project: "acme/shop" },
  ]);
});

test("a pull request in the answer is left out", () => {
  assert.deepEqual(ticketsOf({ data: { found: { nodes: [{}, ISSUE] } } }).map((t) => t.key), ["acme/shop#12"]);
});

test("an answer of errors only throws gh's words", () => {
  assert.throws(() => ticketsOf({ errors: [{ message: "Bad credentials" }] }), /^Error: gh: /);
});

test("an issue's parts are its body and its comments, with the total", () => {
  const nodes = [
    { author: { login: "alice" }, createdAt: "2026-12-01T09:00:00Z", body: "Seen here too." },
    { author: { login: "bob" }, createdAt: "2026-12-02T09:00:00Z", body: "Fixed on `main`." },
  ];
  assert.deepEqual(partsOf({ data: { repository: { issue: { body: "The total is off by one.", comments: { totalCount: 15, nodes } } } } }), {
    description: "The total is off by one.",
    comments: [
      { author: "alice", at: "2026-12-01T09:00:00Z", body: "Seen here too." },
      { author: "bob", at: "2026-12-02T09:00:00Z", body: "Fixed on `main`." },
    ],
    total: 15,
    who: "GitHub",
  });
});

test("a key that is not an issue's is refused", () => {
  assert.throws(() => keyParts("ABC-12"));
  assert.deepEqual(keyParts("acme/my-shop#12"), { owner: "acme", name: "my-shop", number: 12 });
  assert.equal(urlOf("acme/shop#12"), "https://github.com/acme/shop/issues/12");
});

test("a closed issue can be opened again, and a status GitHub lacks is no move", () => {
  assert.equal(moveOf("Closed"), "close");
  assert.equal(moveOf("Open"), "reopen");
  assert.equal(moveOf("In Progress"), null);
});
