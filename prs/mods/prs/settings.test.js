import test from "node:test";
import assert from "node:assert/strict";
import { config, configure, DEFAULTS, listingOf } from "./settings.js";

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

test("a repo is found in config.js whatever the case of its owner and name", () => {
  const projects = [{ name: "Acme", owner: "Acme", merge: "squash", repos: { Shop: "/src/shop", notes: null } }];
  assert.deepEqual(listingOf("acme/SHOP", projects), { project: projects[0], checkout: "/src/shop" });
  assert.deepEqual(listingOf("ACME/notes", projects), { project: projects[0], checkout: null });
  assert.equal(listingOf("acme/other", projects), null);
});
