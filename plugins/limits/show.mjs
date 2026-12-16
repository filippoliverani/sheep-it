import { once } from "node:events";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const NEEDS_CHECKOUT = "sheep-it: this plugin needs the whole repository checkout (plugins/lib and the mods are missing)";
const MOD_DIR = fileURLToPath(new URL("../../limits/mods/limits", import.meta.url));

async function modules() {
  try {
    const [{ exec }, { viewOf }, { SOURCES, noneOf, labelOf }, { config, configure }, { lines }] = await Promise.all([
      import("herdr"),
      import("../../limits/mods/limits/usage.js"),
      import("../../limits/mods/limits/sources.js"),
      import("../../limits/mods/limits/settings.js"),
      import("./render.mjs"),
    ]);
    return { exec, viewOf, SOURCES, noneOf, labelOf, config, configure, lines };
  } catch (e) {
    if (e?.code !== "ERR_MODULE_NOT_FOUND") throw e;
    console.error(NEEDS_CHECKOUT);
    process.exit(1);
  }
}

// The plugin's config.js, from `herdr plugin config-dir sheep-it.limits`; without one, Claude alone, as the mod.
async function boot(m) {
  process.env.SHEEP_MOD_DIR = MOD_DIR;
  const dir = process.env.HERDR_PLUGIN_CONFIG_DIR;
  const file = dir ? join(dir, "config.js") : null;
  if (!file || !existsSync(file)) return null;
  return m.configure(() => import(pathToFileURL(file).href));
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
  const broken = await boot(m);
  const agents = m.config.agents;
  const data = {};
  let tab = 0;
  let stale = true;
  const draw = (footer) => {
    const name = agents[tab];
    const source = m.SOURCES[name];
    const tabs = { labels: agents.map(m.labelOf), open: tab, none: source ? null : m.noneOf(name) };
    process.stdout.write("\x1b[H\x1b[2J");
    if (broken) process.stdout.write(`\x1b[2mconfig.js: ${broken}\x1b[22m\n\n`);
    if (data[name] || !source) process.stdout.write(`${m.lines(m.viewOf(data[name] ?? null, Date.now(), source?.problems), process.stdout.columns || 80, tabs).join("\n")}\n`);
    process.stdout.write(footer);
  };
  for (;;) {
    const name = agents[tab];
    const source = m.SOURCES[name];
    if (source && stale) {
      draw(data[name] ? "\nLooking again…" : "Loading…");
      data[name] = await source.look(data[name] ?? null, { run: m.exec, get: (url, options) => fetch(url, options), timeout });
    }
    stale = false;
    const keys = [source && "r refresh", agents.length > 1 && "tab switch", "any other key closes"].filter(Boolean).join(" · ");
    draw(`\n\x1b[2m${keys}\x1b[22m`);
    const k = await keypress();
    if (k === "r" && source) stale = true;
    else if (k === "\t" && agents.length > 1) { tab = (tab + 1) % agents.length; stale = !data[agents[tab]]; }
    else if (/^[1-9]$/.test(k) && agents[Number(k) - 1] && agents.length > 1) { tab = Number(k) - 1; stale = !data[agents[tab]]; }
    else return;
  }
}

const m = await modules();
if (process.argv.includes("--open")) await open(m);
else await show(m);
