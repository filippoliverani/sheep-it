import test from "node:test";
import assert from "node:assert/strict";
import { config, configure, DEFAULTS, listingOf, REVIEW_PROMPT } from "./settings.js";
import { fill } from "./review.js";

test("the bundled review prompt reads the diff the run saved, not a fresh one", () => {
  const prompt = fill(REVIEW_PROMPT, { url: "https://example.com/pr/1", head: "c1a2b3c", out: "/runs/1/out.json", diff: "/runs/1/diff.patch" });
  assert.match(prompt, /\/runs\/1\/diff\.patch/);
  assert.doesNotMatch(prompt, /gh pr diff/);
});

test("without config.js the defaults stay and the reason comes back", async () => {
  const why = await configure(() => Promise.reject(new Error("cannot resolve module `./config.js`")));
  assert.match(why, /config\.js/);
  assert.deepEqual(config, DEFAULTS);
});

test("config.js is read over the defaults", async () => {
  const projects = [{ name: "Acme", owner: "acme", merge: "squash", repos: { shop: null } }];
  const why = await configure(() => Promise.resolve({ default: { projects } }));
  assert.equal(why, null);
  assert.deepEqual(config.projects, projects);
  assert.deepEqual(config.agent, DEFAULTS.agent);
  assert.equal(config.refreshMs, DEFAULTS.refreshMs);
});

test("a config.js that sets some tasks keeps the default for the others", async () => {
  await configure(() => Promise.resolve({ default: { tasks: { review: "Look at {url}" } } }));
  assert.equal(config.tasks.review, "Look at {url}");
  assert.equal(config.tasks.ci, DEFAULTS.tasks.ci);
  assert.equal(config.tasks.comments, DEFAULTS.tasks.comments);
});

test("a config.js that sets the review prompt keeps the default command and resume", async () => {
  await configure(() => Promise.resolve({ default: { review: { prompt: "/x-review {url}" } } }));
  assert.equal(config.review.prompt, "/x-review {url}");
  assert.deepEqual(config.review.command, ["claude", "-p", "--model", "opus", "--output-format", "json", "--json-schema", "{schema}"]);
  assert.deepEqual(config.review.resume, ["claude", "--resume", "{session}"]);
  assert.equal(config.editor, null);
});

test("a config.js that sets only the triage prompt keeps both commands, the fix prompt and resume", async () => {
  await configure(() => Promise.resolve({ default: { address: { triage: { prompt: "Triage {comments}" } } } }));
  assert.equal(config.address.triage.prompt, "Triage {comments}");
  assert.deepEqual(config.address.triage.command, ["claude", "-p", "--model", "opus", "--output-format", "json", "--json-schema", "{schema}", "--tools", "Read,Grep,Glob", "--allowedTools", "Read,Grep,Glob"]);
  assert.equal(config.address.fix.prompt, DEFAULTS.address.fix.prompt);
  assert.deepEqual(config.address.fix.command, ["claude", "-p", "--model", "opus", "--output-format", "json", "--json-schema", "{schema}"]);
  assert.deepEqual(config.address.resume, ["claude", "--resume", "{session}"]);
});

test("a repo is found in config.js whatever the case of its owner and name", () => {
  const projects = [{ name: "Acme", owner: "Acme", merge: "squash", repos: { Shop: "/src/shop", notes: null } }];
  assert.deepEqual(listingOf("acme/SHOP", projects), { project: projects[0], checkout: "/src/shop" });
  assert.deepEqual(listingOf("ACME/notes", projects), { project: projects[0], checkout: null });
  assert.equal(listingOf("acme/other", projects), null);
});
