import test from "node:test";
import assert from "node:assert/strict";
import { keyFinder, patternOf, slugOf, rowsOf, rowAt, landingAt, filterOf, scopesOf, scopeFor, jump, homesFor, repoFor, ticketsOf, missing, projectsFrom, linkedTo, repoSlugOf, freshLook, nestedNumbers, ticketOn, projectIn, shortKey } from "./rows.js";

const keyIn = keyFinder("ABC-\\d+");

const pr = (number, extra = {}) => ({ repo: "acme/shop", number, title: `PR ${number}`, url: `https://example.com/${number}`, branch: `me/pr-${number}`, author: "me", key: null, ...extra });
const DATA = {
  projects: [
    { key: "ABC", name: "Product", statuses: ["In Progress", "To Do"], tracker: 0, at: 0 },
    { key: "DEF", name: "Internal", statuses: ["To Do", "In Progress"], tracker: 1, at: 0 },
  ],
  keys: ["ABC", "DEF"],
  repos: [
    { path: "/src/shop", slug: "acme/shop" },
    { path: "/src/notes", slug: "acme/notes" },
  ],
  tickets: [
    { key: "ABC-2", summary: "Not started", status: "To Do", type: "Task", project: "ABC", tracker: 0 },
    { key: "ABC-3", summary: "Parked", status: "Blocked", type: "Task", project: "ABC", tracker: 0 },
    { key: "DEF-1", summary: "Plan the sprint", status: "In Progress", type: "", project: "DEF", tracker: 1 },
    { key: "ABC-1", summary: "Fix the cart", status: "In Progress", type: "Bug", project: "ABC", tracker: 0 },
    { key: "DEF-2", summary: "Write the docs", status: "To Do", type: "", project: "DEF", tracker: 1 },
  ],
  prs: [
    pr(7, { key: "ABC-1", branch: "me/fix-it" }),
    pr(8),
    pr(9, { repo: "other/tools" }),
    pr(10, { repo: "acme/notes", key: "ABC-3", branch: "me/abc-3" }),
  ],
  trees: [
    { repo: "acme/shop", path: "/src/shop.fix-it", branch: "me/fix-it" },
    { repo: "acme/shop", path: "/src/shop.more", branch: "me/abc-1/more" },
    { repo: "acme/shop", path: "/src/shop.spike", branch: "me/spike" },
    { repo: "acme/notes", path: "/src/notes.draft", branch: "me/draft" },
  ],
};
const rows = (filter = "", sp = [], ps = [], data = DATA) => rowsOf(data, filter, sp, ps);
const ids = (list) => list.map((r) => r.id);
const heads = (list) => list.filter((r) => r.kind === "project").map((r) => r.title);
const under = (list, head) => {
  const from = ids(list).indexOf(head) + 1;
  const to = list.findIndex((r, i) => i >= from && r.kind === "project");
  return ids(list).slice(from, to < 0 ? undefined : to);
};

test("a key is found ignoring case and returned uppercased", () => {
  assert.equal(keyIn(null, "me/abc-12/fix"), "ABC-12");
  assert.equal(keyIn("no key here"), null);
});

test("a key is found for any discovered project, ignoring case", () => {
  const keyOf = keyFinder(patternOf(["ABC", "DEF"]));
  assert.equal(keyOf("me/abc-1-more"), "ABC-1");
  assert.equal(keyOf("feature_abc-1"), "ABC-1");
  assert.equal(keyOf("no key", "[DEF-12] Fix it"), "DEF-12");
});

test("a key inside a longer word is not a key", () => {
  assert.equal(keyFinder(patternOf(["ABC"]))("me/XABC-1"), null);
});

test("with no project nothing is a key", () => {
  assert.equal(patternOf([]), null);
  assert.equal(keyFinder(patternOf([]))("me/fix-1"), null);
});

test("a branch's slug is its last segment", () => {
  assert.equal(slugOf("me/ABC-1/fix-it"), "fix-it");
  assert.equal(slugOf(undefined), "");
});

test("projects come in the look's order, each with its tickets sorted by its own statuses", () => {
  const list = rows();
  assert.deepEqual(heads(list), ["Product", "Internal", "Other"]);
  assert.deepEqual(list.filter((r) => r.kind === "ticket").map((r) => r.ticket.key), ["ABC-1", "ABC-2", "ABC-3", "DEF-2", "DEF-1"]);
  assert.equal(list.find((r) => r.id === "t:ABC-3").listed, false);
  assert.equal(list.find((r) => r.id === "t:ABC-2").listed, true);
  assert.deepEqual(heads(rows("", [], [], { ...DATA, projects: [...DATA.projects].reverse() })), ["Internal", "Product", "Other"]);
});

test("a ticket's pull request and its PR-less branch sit under it, and nowhere else", () => {
  assert.deepEqual(ids(rows()), [
    "g:ABC", "t:ABC-1", "p:https://example.com/7", "w:/src/shop.more", "t:ABC-2", "t:ABC-3", "p:https://example.com/10",
    "g:DEF", "t:DEF-2", "t:DEF-1",
    "g:", "p:https://example.com/8", "p:https://example.com/9", "w:/src/shop.spike", "w:/src/notes.draft",
  ]);
});

test("a pull request naming a ticket that is not listed sits in that ticket's project", () => {
  const data = { ...DATA, prs: [...DATA.prs, pr(11, { key: "DEF-9", title: "[DEF-9] Elsewhere" })] };
  assert.deepEqual(under(rows("", [], [], data), "g:DEF"), ["t:DEF-2", "t:DEF-1", "p:https://example.com/11"]);
});

test("a pull request naming no ticket is listed under Other", () => {
  const list = rows();
  assert.equal(list.find((r) => r.id === "g:").title, "Other");
  assert.deepEqual(under(list, "g:").filter((id) => id.startsWith("p:")), ["p:https://example.com/8", "p:https://example.com/9"]);
});

test("a pull request naming a remembered project that is not listed keeps its key and sits under Other", () => {
  const data = { ...DATA, keys: ["ABC", "DEF", "OLD"], prs: [pr(12, { key: "OLD-3", title: "[OLD-3] Last one" })], trees: [] };
  const list = rows("", [], [], data);
  assert.deepEqual(under(list, "g:"), ["p:https://example.com/12"]);
  assert.equal(list.find((r) => r.id === "p:https://example.com/12").pr.key, "OLD-3");
  assert.equal(keyFinder(patternOf(data.keys))(data.prs[0].title), "OLD-3");
});

test("a pull request that names another project's ticket shows under that ticket", () => {
  const list = rows();
  const at = list.findIndex((r) => r.id === "t:ABC-3");
  assert.equal(list[at + 1].id, "p:https://example.com/10");
  assert.equal(list[at + 1].child, true);
  assert.equal(ids(list).filter((id) => id === "p:https://example.com/10").length, 1);
});

test("a branch that names the key and has a pull request is listed once, as the pull request", () => {
  const data = { ...DATA, prs: [pr(7, { key: "ABC-1", branch: "me/abc-1/more" })] };
  assert.deepEqual(ids(rows("", [], [], data)).filter((id) => id.includes("7") || id.includes("more")), ["p:https://example.com/7"]);
});

test("a worktree shown under a ticket or a pull request is not listed again", () => {
  const data = { ...DATA, trees: [...DATA.trees, { repo: "acme/shop", path: "/src/shop.pr-8", branch: "me/pr-8" }] };
  const list = rows("", [], [], data);
  assert.equal(list.find((r) => r.id === "p:https://example.com/8").tree.path, "/src/shop.pr-8");
  assert.equal(ids(list).filter((id) => id === "w:/src/shop.more").length, 1);
  assert.ok(!ids(list).includes("w:/src/shop.fix-it"));
  assert.ok(!ids(list).includes("w:/src/shop.pr-8"));
});

test("a pull request row carries the worktree on its branch", () => {
  assert.equal(rows().find((r) => r.id === "p:https://example.com/7").tree.path, "/src/shop.fix-it");
});

test("a project counts its tickets, not its loose pull requests and worktrees", () => {
  const data = { ...DATA, prs: [...DATA.prs, pr(11, { key: "DEF-9" })] };
  const list = rows("", [], [], data);
  assert.equal(list.find((r) => r.id === "g:ABC").count, 3);
  assert.equal(list.find((r) => r.id === "g:DEF").count, 2);
  assert.equal(list.find((r) => r.id === "g:").count, 0);
});

test("typing a project's name or key leaves that project", () => {
  assert.deepEqual(ids(rows("internal")), ["g:DEF", "t:DEF-2", "t:DEF-1"]);
  const data = { ...DATA, prs: [...DATA.prs, pr(11, { key: "DEF-9", title: "Elsewhere", branch: "me/elsewhere" })] };
  assert.deepEqual(ids(rows("Internal", [], [], data)), ["g:DEF", "t:DEF-2", "t:DEF-1", "p:https://example.com/11"]);
});

test("a filter that matches a ticket brings all of its branches along", () => {
  assert.deepEqual(ids(rows("cart")), ["g:ABC", "t:ABC-1", "p:https://example.com/7", "w:/src/shop.more"]);
});

test("a filter that matches one branch keeps its ticket and that branch only", () => {
  assert.deepEqual(ids(rows("more")), ["g:ABC", "t:ABC-1", "w:/src/shop.more"]);
});

test("a fork's pull request is not matched to a worktree by branch name", () => {
  const data = { ...DATA, prs: [pr(7, { branch: "me/spike", fork: true })] };
  const list = rows("", [], [], data);
  assert.equal(list.find((r) => r.id === "p:https://example.com/7").tree, null);
  assert.ok(ids(list).includes("w:/src/shop.spike"));
});

test("a row's space is the local one whose first terminal is in the worktree or below it", () => {
  const sp = [
    { id: "remote", machine: "box", tabs: [{ id: "t0" }], folder: "/src/shop.fix-it" },
    { id: "local", tabs: [{ id: "t1" }], folder: "/elsewhere" },
  ];
  const ps = [{ tab: "t1", cwd: "/src/shop.fix-it/app" }];
  assert.equal(rows("", sp, ps).find((r) => r.id === "p:https://example.com/7").space.id, "local");
  assert.equal(rows("", sp, ps).find((r) => r.id === "w:/src/shop.spike").space, null);
});

test("a ticket's own space is the one named after its key", () => {
  const sp = [{ id: "s1", named: true, name: "abc-2 start", tabs: [] }];
  assert.equal(rows("", sp).find((r) => r.id === "t:ABC-2").space.id, "s1");
});

test("a space named after ABC-12 is not ABC-1's", () => {
  const sp = [{ id: "s1", named: true, name: "ABC-12 later", tabs: [] }];
  assert.equal(rows("", sp).find((r) => r.id === "t:ABC-1").space, null);
});

test("rowAt gives the ticket whose worktree is at the path", () => {
  assert.equal(rowAt(rows(), { path: "/src/shop.more", space: null }), "t:ABC-1");
  assert.equal(rowAt(rows(), { path: "/src/shop.fix-it", space: null }), "t:ABC-1");
});

test("rowAt gives the ticket whose named space is the one asked", () => {
  const sp = [{ id: "s1", name: "ABC-2 start", named: true, folder: "/src/shop", tabs: [] }];
  const data = { ...DATA, trees: [...DATA.trees, { repo: "acme/shop", path: "/src/shop", branch: "main" }] };
  assert.equal(rowAt(rows("", sp, [], data), { path: "/src/shop", space: "s1" }), "t:ABC-2");
});

test("rowAt gives a loose pull request or worktree row by path", () => {
  assert.equal(rowAt(rows(), { path: "/src/shop.spike", space: null }), "w:/src/shop.spike");
  const data = { ...DATA, trees: [...DATA.trees, { repo: "acme/shop", path: "/src/shop.pr-8", branch: "me/pr-8" }] };
  assert.equal(rowAt(rows("", [], [], data), { path: "/src/shop.pr-8", space: null }), "p:https://example.com/8");
});

test("rowAt gives the row of the worktree a folder is in, not of one whose name starts the same", () => {
  assert.equal(rowAt(rows(), { path: "/src/shop.more/lib", space: null }), "t:ABC-1");
  assert.equal(rowAt(rows(), { path: "/src/shop.spike/app/models", space: null }), "w:/src/shop.spike");
  assert.equal(rowAt(rows(), { path: "/src/shop.spikes", space: null }), null);
});

test("rowAt gives null for a place nothing is at", () => {
  assert.equal(rowAt(rows(), { path: "/nowhere", space: "none" }), null);
  assert.equal(rowAt(rows(), { path: null, space: null }), null);
  assert.equal(rowAt(rows(), null), null);
});

test("landingAt lands on the row at the place at once, and gives up on a place nothing is at only once no look is coming", () => {
  const nowhere = { path: "/nowhere", space: "none" };

  assert.deepEqual(landingAt(rows(), { path: "/src/shop.more", space: null }, false), { id: "t:ABC-1" });
  assert.equal(landingAt(rows(), nowhere, false), null);
  assert.deepEqual(landingAt(rows(), nowhere, true), { id: null });
  assert.equal(landingAt(rows(), null, true), null);
});

test("a scope leaves one group's rows: a project's, or Other's", () => {
  const data = { ...DATA, prs: [...DATA.prs, pr(11, { key: "DEF-9" })] };
  const all = rowsOf(data, "", [], []);
  assert.deepEqual(ids(rowsOf(data, "", [], [], "DEF")), ["g:DEF", ...under(all, "g:DEF")]);
  assert.deepEqual(ids(rowsOf(data, "", [], [], null)), ids(all));
  assert.deepEqual(ids(rowsOf(DATA, "", [], [], "")), ["g:", "p:https://example.com/8", "p:https://example.com/9", "w:/src/shop.spike", "w:/src/notes.draft"]);
});

test("typed text searches every project: the scope's matches first, the others under one head", () => {
  assert.deepEqual(ids(rowsOf(DATA, "docs", [], [], "DEF")), ["g:DEF", "t:DEF-2"]);
  assert.deepEqual(ids(rowsOf(DATA, "to do", [], [], "DEF")), ["g:DEF", "t:DEF-2", "g:+", "t:ABC-2"]);
  const cart = rowsOf(DATA, "cart", [], [], "DEF");
  assert.deepEqual(ids(cart), ["g:+", "t:ABC-1", "p:https://example.com/7", "w:/src/shop.more"]);
  assert.equal(cart[0].title, "In other projects");
  assert.deepEqual(ids(rowsOf(DATA, "zzz", [], [], "DEF")), []);
});

test("the scopes are the listed groups with their counts, and a stored scope naming none of them counts as all", () => {
  assert.deepEqual(scopesOf(rows()).map(({ key, count }) => ({ key, count })), [{ key: "ABC", count: 3 }, { key: "DEF", count: 2 }, { key: "", count: 4 }]);
  const scopes = scopesOf(rows());
  assert.equal(filterOf("DEF", scopes), "DEF");
  assert.equal(filterOf("", scopes), "");
  assert.equal(filterOf("OLD", scopes), null);
  assert.equal(filterOf(undefined, scopes), null);
  assert.equal(filterOf("", [{ key: "ABC", count: 3 }]), null);
});

test("a scope carries its project's tracker", () => {
  const scopes = scopesOf(rows());
  assert.equal(scopes.find((s) => s.key === "ABC").tracker, 0);
  assert.equal(scopes.find((s) => s.key === "DEF").tracker, 1);
});

test("the Other scope carries none", () => {
  assert.equal(scopesOf(rows()).find((s) => s.key === "").tracker, null);
});

test("a row asked for outside the stored scope shows every project", () => {
  assert.equal(scopeFor(DATA, "DEF", null, [], []), "DEF");
  assert.equal(scopeFor(DATA, "DEF", "t:DEF-1", [], []), "DEF");
  assert.equal(scopeFor(DATA, "DEF", "t:ABC-2", [], []), null);
  assert.equal(scopeFor(DATA, "DEF", "t:GONE-1", [], []), "DEF");
  const one = { ...DATA, projects: [DATA.projects[0]], tickets: DATA.tickets.filter((t) => t.project === "ABC"), prs: [], trees: [] };
  assert.equal(scopeFor(one, "ABC", null, [], []), null);
});

test("a head carries its project's key, and a list with no project has no head", () => {
  assert.deepEqual(rows().filter((r) => r.kind === "project").map((r) => r.key), ["ABC", "DEF", ""]);
  assert.deepEqual(ids(rows("", [], [], { ...DATA, projects: [], keys: [], tickets: [] })), [
    "p:https://example.com/7", "p:https://example.com/8", "p:https://example.com/9", "p:https://example.com/10",
    "w:/src/shop.more", "w:/src/shop.spike", "w:/src/notes.draft",
  ]);
});

test("a jump goes to the first row of the next or the previous group, and wraps", () => {
  const list = rows();
  assert.equal(jump(list, "t:ABC-2", 1), "t:DEF-2");
  assert.equal(jump(list, "t:DEF-1", 1), "p:https://example.com/8");
  assert.equal(jump(list, "p:https://example.com/9", 1), "t:ABC-1");
  assert.equal(jump(list, "t:DEF-1", -1), "t:ABC-1");
  assert.equal(jump(list, "t:ABC-1", -1), "p:https://example.com/8");
  assert.equal(jump([], null, 1), null);
});

test("a start is armed on the repo last used for the project, else on the first", () => {
  assert.equal(repoFor(DATA.repos, "/src/notes"), 1);
  assert.equal(repoFor(DATA.repos, "/src/gone"), 0);
  assert.equal(repoFor(DATA.repos, undefined), 0);
});

test("an issue starts in its own repo's checkout only, and any other ticket in any", () => {
  assert.deepEqual(homesFor(DATA.repos, "Acme/Notes#12"), [{ path: "/src/notes", slug: "acme/notes" }]);
  assert.deepEqual(homesFor(DATA.repos, "other/tools#12"), []);
  assert.deepEqual(homesFor(DATA.repos, "ABC-2").map((r) => r.path), ["/src/shop", "/src/notes"]);
});

test("before the first look there are no rows", () => {
  assert.deepEqual(rowsOf(null, "", [], []), []);
});

test("a tracker that fails keeps its last tickets, and the others show theirs", () => {
  const prev = [
    { key: "ABC-1", summary: "Old product ticket", project: "ABC", tracker: 0 },
    { key: "DEF-1", summary: "Old internal ticket", project: "DEF", tracker: 1 },
  ];
  const results = [
    { status: "fulfilled", value: [{ key: "ABC-2", summary: "New product ticket", project: "ABC" }] },
    { status: "rejected", reason: new Error("linear: HTTP 503") },
  ];
  assert.deepEqual(ticketsOf(results, prev), {
    tickets: [
      { key: "ABC-2", summary: "New product ticket", project: "ABC", tracker: 0 },
      { key: "DEF-1", summary: "Old internal ticket", project: "DEF", tracker: 1 },
    ],
    errors: ["linear: HTTP 503"],
  });
});
const DAY = 86400000;

test("a project is read when first seen, after a day, and on a forced look", () => {
  const now = 10 * DAY;
  const tickets = [
    { key: "ABC-1", project: "ABC", tracker: 0 },
    { key: "ABC-2", project: "ABC", tracker: 0 },
    { key: "DEF-1", project: "DEF", tracker: 1 },
    { key: "GHI-1", project: "GHI", tracker: 1 },
  ];
  const prev = [
    { key: "ABC", tracker: 0, at: now - 1000 },
    { key: "DEF", tracker: 1, at: now - DAY },
  ];
  assert.deepEqual(missing(tickets, prev, now, false), new Map([[1, ["DEF", "GHI"]]]));
  assert.deepEqual(missing(tickets, prev, now, true), new Map([[0, ["ABC"]], [1, ["DEF", "GHI"]]]));
  assert.deepEqual(missing(tickets, undefined, now, false), new Map([[0, ["ABC"]], [1, ["DEF", "GHI"]]]));
});

test("the listed projects are those with a ticket, by tracker and then by name", () => {
  const tickets = [
    { key: "DEF-1", project: "DEF", status: "Todo", tracker: 1 },
    { key: "ABC-1", project: "ABC", status: "To Do", tracker: 0 },
    { key: "GHI-1", project: "GHI", status: "To Do", tracker: 0 },
  ];
  const read = [
    { key: "ABC", name: "Zeta", statuses: ["To Do"], tracker: 0 },
    { key: "GHI", name: "Alpha", statuses: ["To Do"], tracker: 0 },
    { key: "NEW", name: "Nothing assigned", statuses: [], tracker: 0 },
  ];
  const prev = [
    { key: "DEF", name: "Beta", statuses: ["Todo"], tracker: 1, at: 5 },
    { key: "OLD", name: "Closed", statuses: [], tracker: 0, at: 5 },
  ];
  assert.deepEqual(projectsFrom(tickets, read, prev, 9), [
    { key: "GHI", name: "Alpha", statuses: ["To Do"], tracker: 0, at: 9 },
    { key: "ABC", name: "Zeta", statuses: ["To Do"], tracker: 0, at: 9 },
    { key: "DEF", name: "Beta", statuses: ["Todo"], tracker: 1, at: 5 },
  ]);
});

test("a project that could not be read is named by its key, ordered by its tickets' statuses, and asked again", () => {
  const tickets = [
    { key: "ABC-1", project: "ABC", status: "To Do", tracker: 0 },
    { key: "ABC-2", project: "ABC", status: "In Progress", tracker: 0 },
    { key: "ABC-3", project: "ABC", status: "To Do", tracker: 0 },
  ];
  assert.deepEqual(projectsFrom(tickets, [], undefined, 9), [{ key: "ABC", name: "ABC", statuses: ["To Do", "In Progress"], tracker: 0, at: 0 }]);
});

test("a project that could not be read again keeps what it had", () => {
  const tickets = [{ key: "ABC-1", project: "ABC", status: "To Do", tracker: 0 }];
  const prev = [{ key: "ABC", name: "Product", statuses: ["In Progress", "In Review", "To Do"], tracker: 0, at: 5 }];
  assert.deepEqual(projectsFrom(tickets, [], prev, 9), prev);
});

const theirs = (number, extra = {}) => pr(number, { author: "alice", branch: `alice/pr-${number}`, ...extra });
const keyOfAbc = keyFinder(patternOf(["ABC"]));

test("a teammate's pull request naming my ticket is kept, marked linked, with the ticket's key", () => {
  const found = [theirs(20, { title: "[ABC-1] Review the cart" })];
  assert.deepEqual(linkedTo(found, [{ key: "ABC-1" }], keyOfAbc), [{ ...found[0], key: "ABC-1", linked: true }]);
});

test("a teammate's pull request naming no ticket of mine is dropped", () => {
  const found = [theirs(21, { title: "Tidy the README" }), theirs(22, { title: "[ABC-5] Someone else's ticket" })];
  assert.deepEqual(linkedTo(found, [{ key: "ABC-1" }], keyOfAbc), []);
});

test("a pull request naming ABC-12 is not linked to ABC-1", () => {
  const found = [theirs(23, { title: "[ABC-12] Close but not mine", branch: "alice/abc-12-close" })];
  assert.deepEqual(linkedTo(found, [{ key: "ABC-1" }], keyOfAbc), []);
});

test("a linked pull request is listed under its ticket, after my own", () => {
  const data = { ...DATA, prs: [...DATA.prs, theirs(20, { key: "ABC-1", title: "[ABC-1] Review the cart", linked: true })] };
  assert.deepEqual(under(rows("", [], [], data), "g:ABC").slice(0, 4), ["t:ABC-1", "p:https://example.com/7", "p:https://example.com/20", "w:/src/shop.more"]);
});

test("a repo's owner and name are read from any form of its remote's URL", () => {
  assert.equal(repoSlugOf("git@github.com:acme/shop.git"), "acme/shop");
  assert.equal(repoSlugOf("ssh://git@github.com/acme/shop.git"), "acme/shop");
  assert.equal(repoSlugOf("https://github.com/acme/shop"), "acme/shop");
  assert.equal(repoSlugOf("git@github-work:acme/shop.git"), "acme/shop");
  assert.equal(repoSlugOf("https://user@github.com/acme/shop/"), "acme/shop");
  assert.equal(repoSlugOf("https://github.com/acme/shop.js.git"), "acme/shop.js");
});

test("a look made with other trackers, or the same in another order, is not used", () => {
  const look = { v: 3, trackers: ["Jira", "Linear"], tickets: [] };
  assert.equal(freshLook(look, [{ name: "Jira" }, { name: "Linear" }]), look);
  assert.equal(freshLook(look, [{ name: "Linear" }, { name: "Jira" }]), null);
  assert.equal(freshLook(look, [{ name: "Jira" }]), null);
  assert.equal(freshLook({ ...look, v: 2 }, [{ name: "Jira" }, { name: "Linear" }]), null);
});

test("the number column under a ticket counts only the pull requests listed under one", () => {
  assert.deepEqual(nestedNumbers({ ...DATA, prs: [...DATA.prs, pr(12345)] }), [7, 10]);
});

test("a pull request is its issue's when it closes it", () => {
  const place = { repo: "acme/shop", branch: "me/fix", title: "Fix", closes: ["Acme/Shop#12"] };
  assert.equal(ticketOn(place, keyIn, [{ key: "acme/shop#12" }]), "acme/shop#12");
});

test("a branch that starts with an issue's number is that issue's, in its own repo only", () => {
  const tickets = [{ key: "acme/shop#12" }];
  assert.equal(ticketOn({ repo: "acme/shop", branch: "me/12-fix-cart" }, keyIn, tickets), "acme/shop#12");
  assert.equal(ticketOn({ repo: "acme/tools", branch: "me/12-fix-cart" }, keyIn, tickets), null);
  assert.equal(ticketOn({ repo: "acme/shop", branch: "v12-fix" }, keyIn, tickets), null);
});

test("a word key wins over an issue", () => {
  const place = { repo: "acme/shop", branch: "12-abc-7-fix", closes: ["acme/shop#12"] };
  assert.equal(ticketOn(place, keyIn, [{ key: "acme/shop#12" }]), "ABC-7");
});

test("an issue of a repo with a dash groups under the repo", () => {
  assert.equal(projectIn("acme/my-shop#12"), "acme/my-shop");
  assert.equal(projectIn("ABC-12"), "ABC");
  assert.equal(shortKey("acme/my-shop#12"), "#12");
  assert.equal(shortKey("ABC-12"), "ABC-12");
});

test("a repo slug never enters the key pattern", () => {
  assert.equal(patternOf(["ABC", "acme/shop"]), patternOf(["ABC"]));
  assert.equal(patternOf(["acme/shop"]), null);
});

test("rowsOf nests a worktree and a pull request under their issue", () => {
  const data = {
    projects: [{ key: "acme/shop", name: "acme/shop", statuses: ["Open", "Closed"], tracker: 0, at: 0 }],
    keys: ["acme/shop"],
    repos: [{ path: "/tmp/shop", slug: "acme/shop" }],
    tickets: [{ key: "acme/shop#12", summary: "Cart total is wrong", status: "Open", type: "Bug", project: "acme/shop", tracker: 0 }],
    prs: [pr(7, { key: "acme/shop#12", branch: "me/fix" })],
    trees: [{ repo: "acme/shop", path: "/tmp/shop.12", branch: "12-fix-cart" }],
  };
  const space = (id, name) => ({ id, name, named: true, folder: "/elsewhere", tabs: [] });
  const list = rows("", [space("s1", "acme/shop#123"), space("s2", "acme/shop#12")], [], data);
  const ticket = list.find((r) => r.kind === "ticket");
  assert.deepEqual(ids(ticket.kids), ["p:https://example.com/7", "w:/tmp/shop.12"]);
  assert.equal(ticket.space.id, "s2");
});
