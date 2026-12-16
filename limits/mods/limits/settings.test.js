import test from "node:test";
import assert from "node:assert/strict";
import { config, configure } from "./settings.js";

const missing = (e) => () => Promise.reject(e);

test("no config.js keeps Claude alone", async () => {
  // Node names a missing module by its code; Herdr's import only in words.
  assert.equal(await configure(missing(Object.assign(new Error("Cannot find module"), { code: "ERR_MODULE_NOT_FOUND" }))), null);
  assert.deepEqual(config.agents, ["claude"]);
  assert.equal(await configure(missing(new Error("cannot resolve module `./config.js` from `/mods/limits/settings.js?v=3`"))), null);
  assert.deepEqual(config.agents, ["claude"]);
});

test("agents from config.js keep their order", async () => {
  assert.equal(await configure(() => Promise.resolve({ default: { agents: ["codex", "claude"] } })), null);
  assert.deepEqual(config.agents, ["codex", "claude"]);
});

test("an empty agents list is refused and config stays as it was", async () => {
  await configure(() => Promise.resolve({ default: { agents: ["grok"] } }));
  assert.equal(await configure(() => Promise.resolve({ default: { agents: [] } })), "agents must list at least one agent name");
  assert.deepEqual(config.agents, ["grok"]);
});
