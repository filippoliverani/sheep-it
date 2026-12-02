// Claude limits, the popup: looks once with the limits mod's usage.js and
// prints its rows; `r` looks again, any other key closes. No state file: each
// open looks. `show.mjs --open` is the action: it opens this script as the popup.
import { once } from "node:events";

const NEEDS_CHECKOUT = "sheep-it: this plugin needs the whole repository checkout (plugins/lib and the mods are missing)";

async function modules() {
  try {
    const [{ exec }, { look, viewOf }, { lines }] = await Promise.all([
      import("herdr"),
      import("../../limits/mods/limits/usage.js"),
      import("./render.mjs"),
    ]);
    return { exec, look, viewOf, lines };
  } catch (e) {
    if (e?.code !== "ERR_MODULE_NOT_FOUND") throw e;
    console.error(NEEDS_CHECKOUT);
    process.exit(1);
  }
}

async function open({ exec }) {
  const r = await exec(process.env.HERDR_BIN_PATH ?? "herdr", ["plugin", "pane", "open", "--plugin", "sheep-it.limits", "--entrypoint", "show"]);
  if (r.code !== 0) console.error((r.stderr || r.stdout).trim());
  process.exit(r.code);
}

async function keypress() {
  const input = process.stdin;
  if (!input.isTTY) return "";
  input.setRawMode(true);
  input.resume();
  const [chunk] = await once(input, "data");
  input.setRawMode(false);
  input.pause();
  return chunk.toString();
}

// Each wait is unref'd, so a look that answered first does not hold the popup open for 20 s.
const timeout = (ms) => new Promise((done) => setTimeout(done, ms).unref());

async function show(m) {
  let data = null;
  for (;;) {
    process.stdout.write("\x1b[H\x1b[2J");
    if (data) process.stdout.write(`${m.lines(m.viewOf(data, Date.now()), process.stdout.columns || 80).join("\n")}\n`);
    process.stdout.write(data ? "\nLooking again…" : "Loading…");
    data = await m.look(data, { run: m.exec, get: (url, options) => fetch(url, options), timeout });
    process.stdout.write("\x1b[H\x1b[2J");
    process.stdout.write(`${m.lines(m.viewOf(data, Date.now()), process.stdout.columns || 80).join("\n")}\n\n`);
    process.stdout.write("\x1b[2mr refresh · any other key closes\x1b[22m");
    if ((await keypress()) !== "r") return;
  }
}

const m = await modules();
if (process.argv.includes("--open")) await open(m);
else await show(m);
