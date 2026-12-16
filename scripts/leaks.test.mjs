import { test } from "node:test";
import assert from "node:assert/strict";
import { termsOf, wordsOf } from "./leaks.mjs";

const EXAMPLE = `export default {
  projects: [{ name: "Product", owner: "example-org", repos: { app: "/path/to/app" } }],
  jql: "project = ABC AND assignee = currentUser()",
  url: "https://example.atlassian.net",
  refreshMs: 300000,
};`;

test("a ticket prefix inside a JQL string is a term, the example's own words are not", () => {
  const config = `export default {
  jql: "project = QRS AND assignee = currentUser()",
};`;
  assert.deepEqual(termsOf(config, wordsOf(EXAMPLE)), [{ term: "QRS", line: 2 }]);
});

test("a local path is a term, and so are its folder names and the repo key that names it", () => {
  const config = `export default {
  projects: [{ name: "Product", owner: "acme-corp", repos: { storefront: "/home/jo/src/storefront" } }],
};`;
  assert.deepEqual(termsOf(config, wordsOf(EXAMPLE)), [
    { term: "acme-corp", line: 2 },
    { term: "storefront", line: 2 },
    { term: "/home/jo/src/storefront", line: 2 },
    { term: "home", line: 2 },
    { term: "src", line: 2 },
  ]);
});

test("a tracker site's host name is a term, its shared domain is not", () => {
  const config = `export default {
  url: "https://acme.atlassian.net",
};`;
  assert.deepEqual(termsOf(config, wordsOf(EXAMPLE)), [
    { term: "acme.atlassian.net", line: 2 },
    { term: "acme", line: 2 },
  ]);
});

test("in prose, such as an agent prompt, only an upper-case code like a ticket prefix is a term", () => {
  const config = `export default {
  tasks: { ci: "/fixup CI fails on {url}: find the failing job with the circleci skill, see QRS-12" },
  token: secret("zsh", "-c", "printenv LINEAR_API_KEY"),
};`;
  assert.deepEqual(termsOf(config, wordsOf(EXAMPLE)), [
    { term: "tasks", line: 2 },
    { term: "QRS", line: 2 },
    { term: "token", line: 3 },
    { term: "zsh", line: 3 },
  ]);
});

test("numbers, words under three letters and whole-line comments are not terms", () => {
  const config = `// Settings for Zed and Vim
export default {
  refreshMs: 60000,
  owner: "cc",
};`;
  assert.deepEqual(termsOf(config, wordsOf(EXAMPLE)), []);
});
