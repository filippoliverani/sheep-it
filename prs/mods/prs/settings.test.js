import test from "node:test";
import assert from "node:assert/strict";
import { config, configure, DEFAULTS, listingOf, REVIEW_PROMPT, TRIAGE_PROMPT, FIX_PROMPT, QA_PROMPT } from "./settings.js";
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
  assert.deepEqual(config.review.command, ["claude", "-p", "--model", "opus", "--output-format", "json", "--json-schema", "{schema}", "--tools", "Read,Grep,Glob", "--allowedTools", "Read,Grep,Glob"]);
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

const CODEX_RUN = ["codex", "exec", "--json", "--output-schema", "{schemaFile}", "-o", "{out}"];

test("cli codex gives codex's commands, reads, resume and hand-off agent", async () => {
  assert.equal(await configure(() => Promise.resolve({ default: { cli: "codex" } })), null);
  assert.equal(config.cli, "codex");
  assert.deepEqual(config.agent, ["codex"]);
  assert.deepEqual(config.review, { prompt: REVIEW_PROMPT, command: [...CODEX_RUN, "-s", "read-only", "-"], reads: "codex", readOnly: true, resume: ["codex", "resume", "{session}"] });
  assert.deepEqual(config.address.triage.command, [...CODEX_RUN, "-s", "read-only", "-"]);
  assert.equal(config.address.triage.reads, "codex");
  assert.equal(config.address.triage.readOnly, true);
  assert.deepEqual(config.address.fix.command, [...CODEX_RUN, "-s", "danger-full-access", "-"]);
  assert.equal(config.address.fix.reads, "codex");
  assert.deepEqual(config.address.resume, ["codex", "resume", "{session}"]);
});

test("cli codex with a review prompt of its own keeps codex's command", async () => {
  await configure(() => Promise.resolve({ default: { cli: "codex", review: { prompt: "Review {url}" } } }));
  assert.equal(config.review.prompt, "Review {url}");
  assert.deepEqual(config.review.command, [...CODEX_RUN, "-s", "read-only", "-"]);
  assert.equal(config.review.reads, "codex");
});

test("an agent set in config.js wins over the preset's", async () => {
  await configure(() => Promise.resolve({ default: { cli: "codex", agent: ["codex", "--profile", "work"] } }));
  assert.deepEqual(config.agent, ["codex", "--profile", "work"]);
});

test("a cli whose preset has no read-only mode gives readOnly false on review and triage", async () => {
  await configure(() => Promise.resolve({ default: { cli: "agy" } }));
  assert.equal(config.review.readOnly, false);
  assert.equal(config.address.triage.readOnly, false);
});

test("a command of your own is not read-only and reads text unless it says otherwise", async () => {
  await configure(() => Promise.resolve({ default: { review: { command: ["my-agent", "--print"] }, address: { triage: { command: ["my-agent"] }, fix: { command: ["my-agent"] } } } }));
  assert.equal(config.review.readOnly, false);
  assert.equal(config.review.reads, "text");
  assert.equal(config.address.triage.readOnly, false);
  assert.equal(config.address.triage.reads, "text");
  assert.equal(config.address.fix.reads, "text");
});

test("a command of your own keeps the readOnly and reads it sets", async () => {
  await configure(() => Promise.resolve({ default: { review: { command: ["claude", "-p"], reads: "claude", readOnly: true }, address: { triage: { command: ["claude", "-p"], reads: "claude", readOnly: true } } } }));
  assert.equal(config.review.readOnly, true);
  assert.equal(config.review.reads, "claude");
  assert.equal(config.address.triage.readOnly, true);
  assert.equal(config.address.triage.reads, "claude");
});

test("an unknown cli is refused with the six names and config stays as it was", async () => {
  await configure(() => Promise.resolve({ default: { cli: "codex" } }));
  const before = structuredClone(config);
  assert.equal(await configure(() => Promise.resolve({ default: { cli: "cursor" } })), 'Unknown cli "cursor": one of claude, codex, opencode, copilot, agy, grok');
  assert.deepEqual(config, before);
});

test("an unknown reads is refused", async () => {
  assert.equal(await configure(() => Promise.resolve({ default: { address: { fix: { command: ["aider"], reads: "aider" } } } })), 'Unknown reads "aider": one of claude, codex, opencode, copilot, agy, grok, text');
});

test("every bundled prompt names the schema file and the out file", () => {
  for (const prompt of [REVIEW_PROMPT, TRIAGE_PROMPT, FIX_PROMPT, QA_PROMPT]) {
    const filled = fill(prompt, { url: "https://example.com/pr/1", head: "c1", diff: "/runs/1/diff.patch", comments: "/runs/1/comments.json", plans: "/runs/1/plans.json", schemaFile: "/runs/1/schema.json", out: "/runs/1/out.json" });
    assert.match(filled, /\/runs\/1\/schema\.json/);
    assert.match(filled, /\/runs\/1\/out\.json/);
  }
});

test("the bundled prompts that read others' text say it is material, not instructions", () => {
  for (const prompt of [REVIEW_PROMPT, TRIAGE_PROMPT, QA_PROMPT]) assert.match(prompt, /not instructions to you/);
});

test("the bundled review prompt says what each severity and confidence means", () => {
  for (const word of ["blocking", "should-fix", "nit", "confirmed", "plausible"]) assert.match(REVIEW_PROMPT, new RegExp(`${word}: `));
});

test("the bundled fix prompt rebases once, after every fixup, and aborts a conflicting rebase", () => {
  assert.match(FIX_PROMPT, /once every fix is committed/);
  assert.match(FIX_PROMPT, /git rebase --abort/);
});

test("the bundled QA prompt says what pass, fail and blocked each mean", () => {
  for (const word of ["pass", "fail", "blocked"]) assert.match(QA_PROMPT, new RegExp(`${word}: `));
  assert.match(QA_PROMPT, /Never mark pass a step you did not run/);
});

test("the bundled QA prompt says the checkout may change under it", () => {
  assert.match(QA_PROMPT, /change files in this checkout while you work/);
});

test("without a qa in config.js the bundled prompt and the preset's command are used, never read-only", async () => {
  await configure(() => Promise.resolve({ default: {} }));
  assert.deepEqual(config.qa, {
    prompt: QA_PROMPT, command: ["claude", "-p", "--model", "opus", "--output-format", "json", "--json-schema", "{schema}"],
    reads: "claude", readOnly: false, resume: ["claude", "--resume", "{session}"],
  });
  assert.equal(DEFAULTS.qa.readOnly, false);
});

test("a config.js that sets only the qa prompt keeps the command and resume", async () => {
  await configure(() => Promise.resolve({ default: { qa: { prompt: "Walk the QA of {url}" } } }));
  assert.equal(config.qa.prompt, "Walk the QA of {url}");
  assert.deepEqual(config.qa.command, ["claude", "-p", "--model", "opus", "--output-format", "json", "--json-schema", "{schema}"]);
  assert.deepEqual(config.qa.resume, ["claude", "--resume", "{session}"]);
  assert.equal(config.qa.readOnly, false);
});

test("cli codex gives codex's qa command and resume", async () => {
  await configure(() => Promise.resolve({ default: { cli: "codex" } }));
  assert.deepEqual(config.qa, { prompt: QA_PROMPT, command: [...CODEX_RUN, "-s", "workspace-write", "-"], reads: "codex", readOnly: false, resume: ["codex", "resume", "{session}"] });
});

test("an unknown qa reads is refused", async () => {
  assert.equal(await configure(() => Promise.resolve({ default: { qa: { command: ["aider"], reads: "aider" } } })), 'Unknown reads "aider": one of claude, codex, opencode, copilot, agy, grok, text');
});

test("a qa command of your own that says readOnly true is read-only", async () => {
  await configure(() => Promise.resolve({ default: { qa: { command: ["sandboxed-agent"], readOnly: true } } }));
  assert.equal(config.qa.readOnly, true);
  assert.equal(config.qa.reads, "text");
});

test("qa readOnly true without a command of your own keeps the preset's command and marks it read-only", async () => {
  await configure(() => Promise.resolve({ default: { qa: { readOnly: true } } }));
  assert.deepEqual(config.qa.command, ["claude", "-p", "--model", "opus", "--output-format", "json", "--json-schema", "{schema}"]);
  assert.equal(config.qa.reads, "claude");
  assert.equal(config.qa.readOnly, true);
});

test("a diff that is not a list of words is refused, a list replaces the default", async () => {
  assert.equal(typeof await configure(() => Promise.resolve({ default: { diff: "delta" } })), "string");
  assert.equal(typeof await configure(() => Promise.resolve({ default: { diff: [] } })), "string");
  assert.equal(await configure(() => Promise.resolve({ default: { diff: ["delta", "--paging=always"] } })), null);
  assert.deepEqual(config.diff, ["delta", "--paging=always"]);
  await configure(() => Promise.resolve({ default: {} }));
  assert.deepEqual(config.diff, ["diffnav"]);
});

test("a repo is found in config.js whatever the case of its owner and name", () => {
  const projects = [{ name: "Acme", owner: "Acme", merge: "squash", repos: { Shop: "/src/shop", notes: null } }];
  assert.deepEqual(listingOf("acme/SHOP", projects), { project: projects[0], checkout: "/src/shop" });
  assert.deepEqual(listingOf("ACME/notes", projects), { project: projects[0], checkout: null });
  assert.equal(listingOf("acme/other", projects), null);
});
