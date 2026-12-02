import test from "node:test";
import assert from "node:assert/strict";
import { config, configure, DEFAULTS } from "./settings.js";

test("without config.js the defaults stay and the reason comes back", async () => {
  const why = await configure(() => Promise.reject(new Error("cannot resolve module `./config.js`")));
  assert.match(why, /config\.js/);
  assert.deepEqual(config, DEFAULTS);
});

test("config.js is read over the defaults", async () => {
  const trackers = [{ tickets: async () => [] }];
  const why = await configure(() => Promise.resolve({ default: { repos: ["/src/shop"], trackers } }));
  assert.equal(why, null);
  assert.equal(config.trackers, trackers);
  assert.deepEqual(config.repos, ["/src/shop"]);
  assert.equal(config.refreshMs, DEFAULTS.refreshMs);
});
