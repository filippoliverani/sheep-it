// JSON files in the plugin's state dir, one writer per file. A write goes to a
// temp file renamed over the old one, so a reader never sees half a file.
import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";

function dir() {
  const path = process.env.HERDR_PLUGIN_STATE_DIR;
  if (!path) throw new Error("HERDR_PLUGIN_STATE_DIR is not set: run this from Herdr.");
  return path;
}

export async function read(name) {
  try {
    return JSON.parse(await readFile(join(dir(), `${name}.json`), "utf8"));
  } catch {
    return null;
  }
}

export async function write(name, value) {
  await mkdir(dir(), { recursive: true });
  const path = join(dir(), `${name}.json`);
  const temp = `${path}.${process.pid}`;
  await writeFile(temp, JSON.stringify(value));
  await rename(temp, path);
}

// Creates the file `name` or updates its time, as `touch` does.
export async function touch(name) {
  await mkdir(dir(), { recursive: true });
  await writeFile(join(dir(), name), "");
}

export async function locked(name, fn, staleMs = 300000) {
  const lock = join(dir(), `${name}.lock`);
  await mkdir(dir(), { recursive: true });
  if (!(await take(lock, staleMs))) return null;
  try {
    return await fn();
  } finally {
    await rm(lock, { recursive: true, force: true });
  }
}

async function take(lock, staleMs) {
  if (await taken(lock)) return true;
  if (!(await stale(lock, staleMs))) return false;
  await rm(lock, { recursive: true, force: true });
  return taken(lock);
}

// Makes the lock and leaves this process's pid in it.
async function taken(lock) {
  if (!(await made(lock))) return false;
  await writeFile(join(lock, "pid"), String(process.pid));
  return true;
}

// A lock is stale when the process that took it has exited. A lock with no
// pid yet (just made, or left by an older version) is stale only once old.
async function stale(lock, staleMs) {
  const pid = Number(await readFile(join(lock, "pid"), "utf8").catch(() => ""));
  if (pid > 0) return !alive(pid);
  const age = await stat(lock).then((s) => Date.now() - s.mtimeMs, () => 0);
  return age >= staleMs;
}

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code !== "ESRCH";
  }
}

async function made(path) {
  try {
    await mkdir(path);
    return true;
  } catch (e) {
    if (e.code === "EEXIST") return false;
    throw e;
  }
}
