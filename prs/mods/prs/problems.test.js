import test from "node:test";
import assert from "node:assert/strict";
import { problemOf, problemsOf, loudest, waitOf } from "./problems.js";

// What each mod passes: who a program is, and how to sign in again.
const SOURCES = {
  gh: { who: "GitHub", command: "gh auth login" },
  acli: { who: "Jira", command: "acli jira auth login" },
  linear: { who: "Linear", hint: "Check the key that token() in config.js prints" },
};

test("gh's bad-credentials and no-login lines are a sign-in problem that names `gh auth login`", () => {
  for (const line of ["gh: gh: Bad credentials (HTTP 401)", "gh: To get started with GitHub CLI, please run:  gh auth login"]) {
    const p = problemOf(line, "r", SOURCES);
    assert.equal(p.kind, "auth");
    assert.equal(p.says, "not signed in.");
    assert.equal(p.fix, "Run `gh auth login` in a terminal, then press r.");
    assert.equal(p.quiet, false);
  }
});

test("acli's and Linear's sign-in lines name their own remedy", () => {
  assert.equal(problemOf("acli: ✗ Error: unauthorized: use 'acli [product] auth login' to authenticate", "⌘R", SOURCES).fix,
    "Run `acli jira auth login` in a terminal, then press ⌘R.");
  assert.equal(problemOf("linear: Authentication required, not authenticated", "⌘R", SOURCES).fix, "Check the key that token() in config.js prints, then press ⌘R.");
  assert.equal(problemOf("linear: no API key", "⌘R", SOURCES).kind, "auth");
});

test("no route and no DNS are no connection, and quiet", () => {
  const route = problemOf('gh: Post "https://api.github.com/graphql": proxyconnect tcp: dial tcp 127.0.0.1:9: connect: connection refused', "r", SOURCES);
  const dns = problemOf("gh: error connecting to api.github.com", "r", SOURCES);
  assert.deepEqual([route.kind, route.who, route.says, route.quiet], ["offline", "GitHub", "no connection.", true]);
  assert.equal(dns.kind, "offline");
});

test("a rate limit answered with HTTP 403 is a rate limit, a plain HTTP 403 stays whole", () => {
  assert.equal(problemOf("gh: GraphQL: API rate limit exceeded for user ID 1. (HTTP 403)", "r", SOURCES).kind, "rate");
  const denied = problemOf("gh: GraphQL: Resource not accessible by personal access token (HTTP 403)", "r", SOURCES);
  assert.equal(denied.kind, "other");
  assert.equal(denied.says, "gh: GraphQL: Resource not accessible by personal access token (HTTP 403)");
});

test("`linear: HTTP 503` is not answering", () => {
  const p = problemOf("linear: HTTP 503", "⌘R", SOURCES);
  assert.deepEqual([p.kind, p.who, p.says, p.fix], ["down", "Linear", "not answering.", "Try again in a minute with ⌘R."]);
});

test("a message nobody knows is shown whole, with no remedy", () => {
  const p = problemOf("demo: a source failed", "r", SOURCES);
  assert.deepEqual([p.kind, p.who, p.says, p.fix, p.raw], ["other", null, "demo: a source failed", null, "demo: a source failed"]);
});

test("two sources without a connection are one line naming both", () => {
  const list = problemsOf(["gh: error connecting to api.github.com", "acli: dial tcp: lookup example.com: no such host", "linear: Authentication required, not authenticated"], "⌘R", SOURCES);
  assert.deepEqual(list.map((p) => p.text), ["GitHub, Jira: no connection.", "Linear: not signed in."]);
  assert.equal(list[0].raw, "gh: error connecting to api.github.com");
});

test("a sign-in problem carries the command its remedy names, a problem with nothing to run carries none", () => {
  assert.equal(problemOf("gh: gh: Bad credentials (HTTP 401)", "r", SOURCES).command, "gh auth login");
  assert.equal(problemsOf(["acli: ✗ Error: unauthorized: use 'acli [product] auth login' to authenticate"], "r", SOURCES)[0].command, "acli jira auth login");
  assert.equal(problemOf("linear: no API key", "r", SOURCES).command, null);
  assert.equal(problemOf("gh: error connecting to api.github.com", "r", SOURCES).command, null);
});

test("the loudest problem is the first that does not pass by itself, and there is none when all do", () => {
  const offline = problemOf("gh: error connecting to api.github.com", "r", SOURCES);
  const out = problemOf("gh: gh: Bad credentials (HTTP 401)", "r", SOURCES);
  assert.equal(loudest([offline, out]), out);
  assert.equal(loudest([offline]), null);
});

test("the wait doubles while I am signed out, stops at 30 minutes, is 10 minutes at least on a rate limit, and stays the normal one without a connection", () => {
  const every = 300000;
  assert.equal(waitOf(["auth"], 1, every), 300000);
  assert.equal(waitOf(["auth"], 3, every), 1200000);
  assert.equal(waitOf(["auth"], 9, every), 1800000);
  assert.equal(waitOf(["rate"], 1, 60000), 600000);
  assert.equal(waitOf(["offline", "down"], 5, every), 300000);
  assert.equal(waitOf(["auth"], 0, 3600000), 3600000);
});

test("a repository GitHub cannot resolve is not a connection problem: it is shown whole and is not quiet", () => {
  const line = "gh: GraphQL: Could not resolve to a Repository with the name 'acme/shop'. (repository)";
  const p = problemOf(line, "r", SOURCES);
  assert.deepEqual([p.kind, p.says, p.quiet], ["other", line, false]);
  assert.equal(problemOf("gh: Could not resolve host: api.github.com", "r", SOURCES).kind, "offline");
});

test("a source the mod passes is named, and its own way to sign in is the remedy", () => {
  const p = problemOf("tracker: HTTP 401", "r", { tracker: { who: "Tracker", command: "tracker login" } });
  assert.deepEqual([p.who, p.fix, p.command], ["Tracker", "Run `tracker login` in a terminal, then press r.", "tracker login"]);
  assert.equal(problemOf("tracker: HTTP 401", "r", {}).fix, "Sign in again, then press r.");
});
