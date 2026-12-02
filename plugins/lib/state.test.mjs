import test, { beforeEach } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { read, write, locked } from "./state.mjs";

beforeEach(async () => {
  process.env.HERDR_PLUGIN_STATE_DIR = await mkdtemp(join(tmpdir(), "sheep-it-state-"));
});

test("a second locked() while the first runs does not run", async () => {
  let started;
  let release;
  const running = new Promise((done) => { started = done; });
  const first = locked("look", () => {
    started();
    return new Promise((done) => { release = done; });
  });
  await running;
  let ran = false;
  const second = await locked("look", async () => { ran = true; });
  release("first");
  assert.equal(second, null);
  assert.equal(ran, false);
  assert.equal(await first, "first");
});

test("a second locked() runs after the first finished", async () => {
  await locked("look", async () => "first");
  assert.equal(await locked("look", async () => "second"), "second");
});

test("invalid JSON reads as null", async () => {
  await writeFile(join(process.env.HERDR_PLUGIN_STATE_DIR, "data.json"), '{"items": [');
  assert.equal(await read("data"), null);
});

test("what write() wrote, read() returns", async () => {
  await write("data", { items: [1], at: "now" });
  assert.deepEqual(await read("data"), { items: [1], at: "now" });
});

// A lock left an hour ago by a look, holding the pid of the process that took it, or none.
async function leftLock(pid) {
  const lock = join(process.env.HERDR_PLUGIN_STATE_DIR, "look.lock");
  await mkdir(lock);
  if (pid) await writeFile(join(lock, "pid"), String(pid));
  const hourAgo = new Date(Date.now() - 3600000);
  await utimes(lock, hourAgo, hourAgo);
}

test("a lock whose holder has exited is taken at once", async () => {
  await leftLock(spawnSync("true").pid);
  assert.equal(await locked("look", async () => "ran", 7200000), "ran");
});

test("a lock whose holder still runs is not taken, however old", async () => {
  await leftLock(process.pid);
  assert.equal(await locked("look", async () => "ran"), null);
});

test("a lock with no holder is taken once it is older than the limit", async () => {
  await leftLock(null);
  assert.equal(await locked("look", async () => "ran"), "ran");
});
