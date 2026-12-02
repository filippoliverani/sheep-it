// The Work picker: fzf over the rows of data.json, the selected row on the
// right, and the mod's keys as ctrl and alt chords, so typing filters as in
// the mod. fzf's bindings call back into cli.mjs (rows, header, preview, key,
// act …). This file writes filter.json, repos.json, handoff.json and
// view.json, the picker's own state (workspaces and panes when it opened,
// where the cursor goes next, what the accepted row is for).
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { exec } from "../lib/herdr.mjs";
import * as state from "../lib/state.mjs";
import { createSession } from "../lib/session.mjs";
import { pick, format } from "../lib/fzf.mjs";
import { dim } from "../lib/ansi.mjs";
import { config } from "../../work/mods/work/settings.js";
import { rowsOf, scopesOf, scopeFor, jump, ticketDetail, trackerOf } from "../../work/mods/work/data.js";
import { fresh, onDisk } from "./look.mjs";
import { listRows, chips, header, detailText } from "./render.mjs";
import { go, start, move, verbOf, movesOf, urlOf, siteOf } from "./act.mjs";

const quote = (text) => `'${String(text).replaceAll("'", "'\\''")}'`;
const REGISTER = fileURLToPath(new URL("../lib/register.mjs", import.meta.url));
const CLI = [process.execPath, "--import", REGISTER, fileURLToPath(new URL("./cli.mjs", import.meta.url))].map(quote).join(" ");
const LOOK = fileURLToPath(new URL("./look.mjs", import.meta.url));
const PREVIEW_SHARE = 0.5;
const HANDOFF_MS = 3000;
const herdr = () => process.env.HERDR_BIN_PATH ?? "herdr";

const ui = async () => (await state.read("view")) ?? { panel: false, prs: false, sp: [], ps: [], looked: true, jump: null, then: null };
const query = () => process.env.FZF_QUERY ?? "";
const listWidth = (v) => Math.floor((Number(process.env.FZF_COLUMNS) || process.stdout.columns || 120) * (v.panel ? 1 : 1 - PREVIEW_SHARE)) - 4;

async function current() {
  const [stored, filter, v] = await Promise.all([state.read("data"), state.read("filter"), ui()]);
  const data = onDisk(fresh(stored));
  return { data, scope: data ? scopeFor(data, filter, null, v.sp, v.ps) : null, v };
}

// A row by its id, whatever is typed and whichever scope is chosen.
const rowOf = (data, v, id) => (data && id ? rowsOf(data, "", v.sp, v.ps).find((r) => r.id === id) ?? null : null);

export async function rowsText() {
  const { data, scope, v } = await current();
  return format(listRows(data, query(), scope, v.sp, v.ps, listWidth(v)));
}

// Only the keys that act on the selected row.
function keysOf(row, data, v, several) {
  const around = [several && "ctrl-f alt-f scope", "alt-↑↓ group", "ctrl-r refresh", "esc close"];
  if (!row || row.kind === "project") return around.filter(Boolean);
  const ticket = row.kind === "ticket" ? row.ticket : null;
  return [
    `⏎ ${verbOf(row, data)}`, urlOf(row) && `ctrl-o ${siteOf(row)}`, row.pr && v.prs && "ctrl-g pull request",
    ticket && "ctrl-n start", ticket && movesOf(ticket, data).length > 0 && "ctrl-t move", ...around, "● workspace ○ worktree only",
  ].filter(Boolean);
}

export async function headerText(id) {
  const { data, scope, v } = await current();
  const scopes = data ? scopesOf(rowsOf(data, "", v.sp, v.ps)) : [];
  return header(data, chips(scopes, scope), keysOf(rowOf(data, v, id), data, v, scopes.length > 1), listWidth(v) + 2);
}

// Run on each load of the list: puts the cursor on the row the picker opened
// on or a scope change left it on, and the first time starts a look, whose
// rows replace these when it is done.
export async function loaded() {
  const { data, scope, v } = await current();
  if (!v.jump && v.looked) return "";
  await state.write("view", { ...v, jump: null, looked: true });
  const rows = v.jump ? listRows(data, query(), scope, v.sp, v.ps) : [];
  const at = [rows.findIndex(([, id]) => id === v.jump), rows.findIndex(([kind]) => kind !== "project")].find((i) => i >= 0);
  return [at !== undefined && `pos(${at + 1})`, !v.looked && `reload-sync(${CLI} look)`].filter(Boolean).join("+");
}

const detailName = (ticket) => `ticket-${ticket.key.replace(/[^\w-]/g, "_")}`;

async function detailOf(ticket) {
  let d = await state.read(detailName(ticket));
  if (d) return d;
  try {
    d = await ticketDetail(ticket);
    await state.write(detailName(ticket), d);
  } catch (e) {
    d = { error: String(e?.message ?? e) };
  }
  return d;
}

// Forgets the loaded tickets: all of them, or one.
async function forget(ticket = null) {
  const dir = process.env.HERDR_PLUGIN_STATE_DIR;
  const prefix = ticket ? `${detailName(ticket)}.json` : "ticket-";
  const names = await readdir(dir).catch(() => []);
  await Promise.all(names.filter((n) => n.startsWith(prefix)).map((n) => rm(join(dir, n), { force: true })));
}

// A look, detached: fzf kills its commands when the picker closes, and the
// look should still finish and write data.json.
async function lookNow(again = false) {
  const look = spawn(process.execPath, ["--import", REGISTER, LOOK, ...(again ? ["--again"] : [])], { detached: true, stdio: "ignore" });
  await Promise.race([once(look, "exit"), once(look, "error")]);
}

// A look, the workspaces again, then the rows; `again` (ctrl-r) also reads
// every project and ticket again.
export async function relook(again = false) {
  if (again) await forget();
  await lookNow(again);
  await state.write("view", { ...(await ui()), ...(await createSession(exec).spacesAndPanes()) });
  return rowsText();
}

export async function preview(id) {
  const { data, v } = await current();
  const row = rowOf(data, v, id);
  if (!row || row.kind === "project") return "";
  const width = Number(process.env.FZF_PREVIEW_COLUMNS) || 80;
  return detailText(row, data, row.kind === "ticket" ? await detailOf(row.ticket) : null, width - 1);
}

// The next or previous scope: All, each project, Other. The cursor stays on
// its row when that row is still listed.
export async function rescope(by, id) {
  const { data, scope, v } = await current();
  if (!data) return;
  const keys = [null, ...scopesOf(rowsOf(data, "", v.sp, v.ps)).map((s) => s.key)];
  if (keys.length < 3) return;
  await state.write("filter", keys[(keys.indexOf(scope) + (Number(by) < 0 ? keys.length - 1 : 1)) % keys.length]);
  await state.write("view", { ...v, jump: id || "first" });
}

// The first row of the next or previous group. fzf may still show rows from
// before the last look: reload, and loaded() finds the row.
export async function group(by, id) {
  const { data, scope, v } = await current();
  const to = jump(rowsOf(data, query(), v.sp, v.ps, scope), id, Number(by));
  if (!to) return "";
  await state.write("view", { ...v, jump: to });
  return `reload(${CLI} rows)`;
}

// The fzf actions of a key whose meaning depends on the row; nothing when the
// key does not act on it.
export async function key(name, _kind, id) {
  const { data, v } = await current();
  const row = rowOf(data, v, id);
  if (!row) return "";
  if (name === "ctrl-n" && row.kind === "ticket") {
    await state.write("view", { ...v, then: "start" });
    return "accept";
  }
  if (name === "ctrl-t" && row.kind === "ticket" && movesOf(row.ticket, data).length) return `execute(${CLI} act move ${quote(id)})+reload(${CLI} rows)`;
  if (name === "ctrl-g" && row.pr && v.prs) {
    await state.write("view", { ...v, then: "read" });
    return "accept";
  }
  return "";
}

function browse(url) {
  const opener = process.platform === "darwin" ? "open" : "xdg-open";
  return exec(opener, [url]).catch(() => null);
}

// One key from the person, raw: y, n, esc, enter… With no terminal, one line.
async function keypress() {
  const input = process.stdin;
  if (!input.isTTY) {
    const prompt = createInterface({ input });
    const line = await new Promise((resolve) => {
      prompt.once("line", resolve);
      prompt.once("close", () => resolve(""));
    });
    prompt.close();
    return line;
  }
  input.setRawMode(true);
  input.resume();
  const [chunk] = await once(input, "data");
  input.setRawMode(false);
  input.pause();
  return chunk.toString();
}

async function ask(question) {
  process.stdout.write(`${question} `);
  const answer = await keypress();
  process.stdout.write("\n");
  return answer.trim();
}

async function pause(message) {
  process.stdout.write(`${message}\npress any key`);
  await keypress();
}

const choice = async (rows, prompt, at = 0) => {
  const chosen = await pick(rows, { args: ["--layout=reverse", "--no-sort", "--no-multi", "--prompt", prompt, "--header", "⏎ choose · esc cancel", "--bind", `load:pos(${at + 1})`] });
  return chosen?.fields[0] ?? null;
};

// ctrl-t, run by fzf's execute(), which gives this process the terminal for
// the second list, the question and any error.
async function moveTicket(id) {
  const { data, v } = await current();
  const row = rowOf(data, v, id);
  process.stdout.write("\x1b[H\x1b[2J");
  if (row?.kind !== "ticket") return;
  const ticket = row.ticket;
  try {
    const { moved, note } = await move(ticket, movesOf(ticket, data), {
      choose: (statuses) => choice(statuses.map((s) => [s, s]), `Move ${ticket.key} to `),
      ask,
      transition: async (key, status) => {
        console.log(`Moving ${key} to ${status}…`);
        await trackerOf(ticket).transition(key, status);
      },
    });
    if (moved) {
      console.log("Looking again…");
      await forget(ticket);
      await lookNow();
    }
    if (note) await pause(note);
  } catch (e) {
    process.exitCode = 1;
    await pause(`${ticket.key} did not move: ${e?.message ?? e}`);
  }
}

export async function act(verb, id) {
  if (verb === "move") return moveTicket(id);
  const { data, v } = await current();
  const row = rowOf(data, v, id);
  const link = row && urlOf(row);
  if (verb === "open" && link) await browse(link);
  return "";
}

// The action that opens a pull request in the prs plugin: a popup cannot open
// another, so the picker leaves the URL in handoff.json, invokes this action
// and exits; this waits until its popup is gone.
export async function handOn() {
  const h = await state.read("handoff");
  if (!h?.url) return 0;
  await state.write("handoff", null);
  const until = Date.now() + HANDOFF_MS;
  for (;;) {
    const r = await exec(herdr(), ["plugin", "pane", "open", "--plugin", "sheep-it.prs", "--entrypoint", "review", "--env", `PRS_SELECT=${h.url}`]);
    if (r.code === 0) return 0;
    if (!/ui_busy/.test(r.stdout + r.stderr) || Date.now() >= until) {
      console.error((r.stderr || r.stdout).trim());
      return 1;
    }
    await sleep(100);
  }
}

async function handOff(url) {
  await state.write("handoff", { url });
  const r = await exec(herdr(), ["plugin", "action", "invoke", "sheep-it.work.handoff"]);
  if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim());
}

async function prsInstalled() {
  const r = await exec(herdr(), ["plugin", "list", "--plugin", "sheep-it.prs", "--json"]).catch(() => null);
  try {
    return JSON.parse(r.stdout).result.plugins.some((p) => p.enabled);
  } catch {
    return false;
  }
}

// Starts the agent on a ticket; with several checkouts a second list asks
// which, on the one last used for the ticket's project.
async function startTicket(ticket, data, session) {
  const home = (r) => r.slug.split("/").pop();
  await start(ticket, data.repos ?? [], {
    session: {
      startAgent: (path, ...rest) => {
        console.log(`Starting ${config.agent[0]} on ${ticket.key}…`);
        return session.startAgent(path, ...rest);
      },
    },
    last: (await state.read("repos")) ?? {},
    remember: (repos) => state.write("repos", repos),
    choose: async (homes, at) => {
      const i = await choice(homes.map((r, n) => [String(n), `${home(r)}  ${dim(r.path)}`]), `Start ${ticket.key} in `, at);
      return i === null ? null : homes[Number(i)];
    },
  });
}

function fzfArgs(panel, head) {
  const cli = (...args) => `${CLI} ${args.join(" ")}`;
  const keyed = (k) => `${k}:transform(${cli("key", k, "{1}", "{2}")})`;
  const args = [
    "--layout=reverse", "--disabled", "--no-sort", "--no-multi", "--prompt", "> ",
    "--header", head,
    "--bind", [
      `change:reload(${cli("rows")})`,
      `ctrl-o:execute-silent(${cli("act", "open", "{2}")})`,
      ...["ctrl-n", "ctrl-t", "ctrl-g"].map(keyed),
      `ctrl-r:reload-sync(${cli("refresh")})`,
      `ctrl-f:execute-silent(${cli("scope", "1", "{2}")})+reload(${cli("rows")})`,
      `alt-f:execute-silent(${cli("scope", "-1", "{2}")})+reload(${cli("rows")})`,
      `alt-down:transform(${cli("group", "1", "{2}")})`,
      `alt-up:transform(${cli("group", "-1", "{2}")})`,
    ].join(","),
    "--bind", "enter:transform:[ -n {1} ] && [ {1} != project ] && echo accept",
    "--bind", `focus:transform-header(${cli("header", "{2}")})`,
    "--bind", `load:transform-header(${cli("header", "{2}")})+transform(${cli("loaded")})`,
  ];
  if (!panel) args.push("--preview", cli("preview", "{2}"), "--preview-window", `right,${PREVIEW_SHARE * 100}%,wrap`);
  return args;
}

async function waitForEnter(message) {
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  await prompt.question(`${message}\npress enter to close`);
  prompt.close();
}

// The popup, or with `panel` the side panel, which lists again after each
// row it acts on, until esc.
export async function view({ file, missing, error }, { panel = false } = {}) {
  if (missing || error) {
    const where = file ? file.replace(/\/config\.js$/, "") : "the plugin config dir (herdr plugin config-dir sheep-it.work)";
    return waitForEnter(`Work needs a config.js: copy config.example.js to config.js in ${where}, then edit it.${error ? `\n${error}` : ""}`);
  }
  await forget();
  const session = createSession(exec);
  const prs = await prsInstalled();
  for (;;) {
    const stored = fresh(await state.read("data"));
    const looked = Boolean(stored && Date.now() - stored.at < 30000);
    await state.write("view", { panel, prs, ...(await session.spacesAndPanes()), looked, jump: null, then: null });
    const { data, scope, v } = await current();
    const rows = listRows(data, "", scope, v.sp, v.ps, listWidth(v));
    const first = rows.find(([kind]) => kind !== "project")?.[1] ?? null;
    await state.write("view", { ...v, jump: first });
    let chosen;
    try {
      chosen = await pick(rows, { hidden: 2, args: fzfArgs(panel, await headerText(first)) });
    } catch (e) {
      process.exitCode = 1;
      return waitForEnter(String(e?.message ?? e));
    }
    if (!chosen) return;
    const now = await current();
    const row = rowOf(now.data, now.v, chosen.fields[1]);
    if (row && row.kind !== "project") {
      try {
        if (now.v.then === "read") await handOff(row.pr.url);
        else if (now.v.then === "start") await startTicket(row.ticket, now.data, session);
        else await go(row, now.data, { session, exec, browse, say: (text) => console.log(text), start: (ticket) => startTicket(ticket, now.data, session), looked: () => lookNow() });
      } catch (e) {
        process.exitCode = 1;
        await waitForEnter(`\n${e?.message ?? e}`);
      }
    }
    if (!panel) return;
  }
}
