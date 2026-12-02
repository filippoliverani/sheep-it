// The `herdr` module the mods import, for node: only `exec`, as herdr.d.ts
// describes it. `on` is ignored: a plugin runs on the server's machine.
import { execFile } from "node:child_process";

const MAX_BUFFER = 8 * 1024 * 1024;
const MAX_TIMEOUT = 600000;
const TIMED_OUT = 124;

export function exec(command, args = [], { cwd, timeout = 30000 } = {}) {
  const options = {
    cwd,
    env: { ...process.env, PATH: `${process.env.PATH ?? ""}:/opt/homebrew/bin:/usr/local/bin` },
    maxBuffer: MAX_BUFFER,
    timeout: Math.min(timeout, MAX_TIMEOUT),
  };
  return new Promise((resolve, reject) => {
    const child = execFile(command, args, options, (error, stdout, stderr) => {
      if (error?.syscall?.startsWith("spawn")) {
        reject(new Error(`${command}: ${error.message}`));
        return;
      }
      resolve({ code: codeOf(error), stdout, stderr });
    });
    child.stdin?.end();
  });
}

function codeOf(error) {
  if (!error) return 0;
  if (typeof error.code === "number") return error.code;
  if (error.killed) return TIMED_OUT;
  return 1;
}
