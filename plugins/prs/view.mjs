// The Pull requests popup: fzf over the rows of data.json, the selected pull
// request in the preview, and the mod's keys. fzf's bindings call back into
// cli.mjs (rows, header, preview, act …), so everything the popup writes is
// written here: opened.json, archived.json, and view.json, this popup's own
// state (since when rows count as changed, archived shown, where the cursor goes).
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { exec } from "../lib/herdr.mjs";
import * as state from "../lib/state.mjs";
import { createSession } from "../lib/session.mjs";
import { pick, format } from "../lib/fzf.mjs";
import { config } from "../../prs/mods/prs/settings.js";
import { detail, worktreeFor, reply, resolve, approve, merge, SOURCES } from "../../prs/mods/prs/data.js";
import { apart, archivedNow, toggled, nextChanged, diffOf, tokenOf } from "../../prs/mods/prs/needs.js";
import { problemsOf } from "../../prs/mods/prs/problems.js";
import { checkoutOf } from "./look.mjs";
import { listRows, header, detailText, threadRows, threadText, threadsHeader } from "./render.mjs";
import { run, canApprove, canMerge, handoffOf } from "./act.mjs";

const quote = (text) => `'${String(text).replaceAll("'", "'\\''")}'`;
const REGISTER = fileURLToPath(new URL("../lib/register.mjs", import.meta.url));
const CLI = [process.execPath, "--import", REGISTER, fileURLToPath(new URL("./cli.mjs", import.meta.url))].map(quote).join(" ");
const LOOK = fileURLToPath(new URL("./look.mjs", import.meta.url));

// Every key the list acts on, and every other letter and digit, which would
// otherwise be typed into the disabled query. `/` gives them to the filter.
// The keys whose meaning depends on the row go through `cli.mjs key`.
const ZONED = ["x", "l", "right", "h", "left", "c", "a", "A", "M"];
const ACTIONS = ["j", "k", "o", "d", "n", "X", "y", "r", "/", ...ZONED];
const LETTERS = [..."abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"].filter((c) => !ACTIONS.includes(c));
const KEYS = [...ACTIONS, ...LETTERS].join(",");
const PREVIEW_SHARE = 0.6;

// view.json also holds `zone` (the pull request whose threads are listed, or
// null for the list), `jump` (where the next load puts the cursor) and `then`
// (what the popup does with the accepted row: "handoff", else go).
const ui = async () => (await state.read("view")) ?? { since: 0, showArchived: false, cursor: null, note: null, looked: true };
const methodOf = (item) => config.projects.find((p) => p.name === item.project)?.merge ?? null;
const listWidth = () => Math.floor((Number(process.env.FZF_COLUMNS) || process.stdout.columns || 120) * (1 - PREVIEW_SHARE)) - 8;

async function current() {
  const [data, archived, v] = await Promise.all([state.read("data"), state.read("archived"), ui()]);
  return { data, archived: archived ?? {}, v, items: data?.items ?? [] };
}

// Details are cached per head commit; `cached` never fetches.
const detailName = (item) => `detail-${tokenOf(item.url)}-${item.head}`;
const cached = (item) => state.read(detailName(item));

async function detailOf(item) {
  let d = await cached(item);
  if (d) return d;
  try {
    d = await detail(item.url);
    await state.write(detailName(item), d);
  } catch (e) {
    d = { error: String(e?.message ?? e) };
  }
  return d;
}

// The pull request whose threads are listed, or null; a zone whose pull
// request left the list goes back to the list.
async function zoned({ items, v }) {
  if (!v.zone) return null;
  const item = items.find((i) => i.url === v.zone);
  if (!item) await state.write("view", { ...v, zone: null });
  return item ?? null;
}

export async function rowsText() {
  const now = await current();
  const { data, archived, v } = now;
  const item = await zoned(now);
  if (item) return format(threadRows(await detailOf(item), listWidth()));
  return format(listRows(data, archived, v.since, "", v.showArchived, listWidth()));
}

// Only the keys that act on the selected row.
function listKeys(item, d, data, archived, v) {
  const fold = v.showArchived ? "X hide archived" : "X show archived";
  if (!item) return ["n next changed", fold, "r refresh", "/ filter", "esc close"];
  const repo = checkoutOf(item, config.projects);
  const handoff = repo && handoffOf(item);
  const threads = !d || d.error || d.threads?.length > 0;
  return [
    repo ? "⏎ worktree" : "⏎ browser", threads && "l threads", "o browser", diffOf(item).since ? "d diff since my review" : "d diff", "n next changed",
    archivedNow(item, archived) ? "x list again" : "x archive", fold, problemsOf(data?.errors ?? [], "r", SOURCES).some((p) => p.command) && "y copy command",
    handoff && `a ${handoff[1]} with ${config.agent[0]}`, canApprove(item) && "A approve", canMerge(item, methodOf(item)) && "M merge",
    "r refresh", "/ filter", "esc close",
  ].filter(Boolean);
}

const threadKeys = (th) => ["j k thread", th?.canReply && "c reply", th?.canResolve && !th.resolved && "x resolve", "h esc list", "r refresh"].filter(Boolean);

export async function headerText(kind, id) {
  const now = await current();
  const { data, archived, items, v } = now;
  const width = listWidth() + 4;
  const open = await zoned(now);
  if (open) {
    const d = await cached(open);
    return threadsHeader(open, d, width, threadKeys(d?.threads?.find((t) => t.id === id)));
  }
  const item = kind === "item" ? items.find((i) => i.url === id) : null;
  return header(data, archived, v.since, v.note, width, listKeys(item, item && (await cached(item)), data, archived, v));
}

// Run on each load of the list: the first one puts the cursor on its row and
// starts a forced look, whose rows replace these when it is done (reload-sync
// keeps the list usable meanwhile). fzf keeps the cursor's index across reloads.
export async function loaded() {
  const { data, archived, v } = await current();
  if (v.jump) {
    await state.write("view", { ...v, jump: null });
    if (v.jump === "first") return "first";
    const at = listRows(data, archived, v.since, "", v.showArchived).findIndex(([, id]) => id === v.jump);
    return at >= 0 ? `pos(${at + 1})` : "";
  }
  if (v.looked) return "";
  await state.write("view", { ...v, looked: true });
  const at = listRows(data, archived, v.since, "", v.showArchived).findIndex(([, id]) => id === v.cursor);
  return [at >= 0 && `pos(${at + 1})`, `reload-sync(${CLI} look)`].filter(Boolean).join("+");
}

// Forgets the loaded details: all of them, or one pull request's.
async function forget(url = null) {
  const dir = process.env.HERDR_PLUGIN_STATE_DIR;
  const prefix = url ? `detail-${tokenOf(url)}-` : "detail-";
  const names = await readdir(dir).catch(() => []);
  await Promise.all(names.filter((n) => n.startsWith(prefix)).map((n) => rm(join(dir, n), { force: true })));
}

// A forced look, `own` naming the pull request the person just changed. It
// runs detached: fzf kills its commands when the popup closes, and the look
// should still finish and write data.json.
async function lookNow(own = null) {
  const look = spawn(process.execPath, ["--import", REGISTER, LOOK, "--force", ...(own ? ["--own", own] : [])], { detached: true, stdio: "ignore" });
  await Promise.race([once(look, "exit"), once(look, "error")]);
}

// A forced look, then the rows; `again` (the r key) also forgets loaded details.
export async function relook(again = false) {
  if (again) await forget();
  await lookNow();
  return rowsText();
}

export async function preview(kind, id) {
  const now = await current();
  const { items, archived, v } = now;
  const width = Number(process.env.FZF_PREVIEW_COLUMNS) || 80;
  if (kind === "thread") {
    const open = await zoned(now);
    const th = open && (await detailOf(open)).threads?.find((t) => t.id === id);
    return th ? threadText(open, th, width - 1) : "";
  }
  const item = items.find((i) => i.url === id);
  if (!item) return "";
  const d = await detailOf(item);
  return detailText(item, d, width - 1, { since: v.since, archived: archivedNow(item, archived) });
}

function browse(url) {
  const opener = process.platform === "darwin" ? "open" : "xdg-open";
  return exec(opener, [url]).catch(() => null);
}

function copy(text) {
  for (const [program, ...args] of [["pbcopy"], ["wl-copy"], ["xclip", "-selection", "clipboard"]]) {
    const r = spawnSync(program, args, { input: text });
    if (!r.error) return r.status === 0;
  }
  return false;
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

// The reply's text, from $EDITOR (else vi) on an empty temp file. An editor
// that exits with an error (vim's :cq) sends nothing.
async function compose() {
  const dir = await mkdtemp(join(tmpdir(), "sheep-it-reply-"));
  const file = join(dir, "reply.md");
  try {
    await writeFile(file, "");
    const r = spawnSync("sh", ["-c", `${process.env.EDITOR || "vi"} "$1"`, "sh", file], { stdio: "inherit" });
    return r.status === 0 ? await readFile(file, "utf8") : "";
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const saying = (label, write) => async (...args) => {
  console.log(label);
  return write(...args);
};

// reply, resolve, approve, merge: run by fzf's execute(), which gives this
// process the terminal for the question, the editor and any error.
async function send(verb, id) {
  const now = await current();
  const open = await zoned(now);
  const item = open ?? now.items.find((i) => i.url === id);
  const thread = open ? (await detailOf(open)).threads?.find((t) => t.id === id) ?? null : null;
  const label = item ? `#${item.number}` : "";
  process.stdout.write("\x1b[H\x1b[2J");
  try {
    const { note } = await run(verb, { item, thread, method: item && methodOf(item) }, {
      writers: {
        reply: saying(`Replying on ${label}…`, reply),
        resolve: saying(`Resolving the thread on ${label}…`, resolve),
        approve: saying(`Approving ${label}…`, approve),
        merge: saying(`Merging ${label}…`, merge),
      },
      ask,
      compose,
      look: async (url) => {
        console.log("Looking again…");
        await forget(url);
        await lookNow(url);
      },
    });
    if (note) await pause(note);
  } catch (e) {
    process.exitCode = 1;
    await pause(String(e?.message ?? e));
  }
}

const WRITES = ["reply", "resolve", "approve", "merge"];
const sending = (verb, id) => `execute(${CLI} act ${verb} ${quote(id)})+reload(${CLI} rows)`;

// The fzf actions of a key whose meaning depends on the zone and the row;
// nothing when the key does not act on it.
export async function key(name, kind, id) {
  const now = await current();
  const { items, v } = now;
  const open = await zoned(now);
  if (open) {
    if (["h", "left", "esc"].includes(name)) {
      await state.write("view", { ...v, zone: null, jump: open.url });
      return `reload(${CLI} rows)`;
    }
    const th = kind === "thread" ? (await cached(open))?.threads?.find((t) => t.id === id) : null;
    if (name === "c" && th?.canReply) return sending("reply", id);
    if (name === "x" && th?.canResolve && !th.resolved) return sending("resolve", id);
    return "";
  }
  if (name === "esc") return "abort";
  const item = kind === "item" ? items.find((i) => i.url === id) : null;
  if (!item) return "";
  if (name === "x") return `execute-silent(${CLI} act archive ${quote(id)})+reload(${CLI} rows)`;
  if (name === "l" || name === "right") {
    if (!(await detailOf(item)).threads?.length) return "";
    await state.write("view", { ...v, zone: item.url, jump: "first" });
    return `reload(${CLI} rows)`;
  }
  if (name === "A" && canApprove(item)) return sending("approve", id);
  if (name === "M" && canMerge(item, methodOf(item))) return sending("merge", id);
  if (name === "a" && checkoutOf(item, config.projects) && handoffOf(item)) {
    await state.write("view", { ...v, then: "handoff" });
    return "accept";
  }
  return "";
}

export async function act(verb, url) {
  if (WRITES.includes(verb)) return send(verb, url);
  const { data, items, archived, v } = await current();
  const item = items.find((i) => i.url === url);
  if (verb === "open" && item) await browse(item.url);
  else if (verb === "diff" && item) await browse(diffOf(item).url);
  else if (verb === "archive" && item) await state.write("archived", toggled(archived, items, item.url, Date.now()));
  else if (verb === "fold") await state.write("view", { ...v, showArchived: !v.showArchived });
  else if (verb === "copy") {
    const p = problemsOf(data?.errors ?? [], "r", SOURCES).find((p) => p.command);
    if (p) copy(p.command);
  } else if (verb === "next" && !v.zone) {
    const rows = listRows(data, archived, v.since, "", v.showArchived);
    const shown = apart(items, archived).open;
    const listed = rows.filter(([kind, id]) => kind === "item" && shown.some((i) => i.url === id)).map(([, id]) => items.find((i) => i.url === id));
    const to = nextChanged(listed, item?.url ?? null, v.since);
    // fzf may still show rows from before the last look: reload, and loaded() finds the row.
    if (to) {
      await state.write("view", { ...v, jump: to });
      return `reload(${CLI} rows)`;
    }
  }
  return "";
}

function newestUnread(data) {
  const key = data?.unread?.at(-1);
  return key ? (data.items ?? []).find((i) => key.includes(`:${i.url}:`))?.url ?? null : null;
}

function fzfArgs(head) {
  const cli = (...args) => `${CLI} ${args.join(" ")}`;
  const reset = `clear-query+disable-search+reload(${cli("rows")})+rebind(${KEYS})`;
  const keyed = (k) => `${k}:transform(${cli("key", k, "{1}", "{2}")})`;
  return [
    "--layout=reverse", "--disabled", "--no-sort", "--no-multi", "--prompt", "/ ",
    "--header", head,
    "--preview", cli("preview", "{1}", "{2}"),
    "--preview-window", `right,${PREVIEW_SHARE * 100}%,wrap`,
    "--bind", [
      "j:down", "k:up",
      `o:execute-silent(${cli("act", "open", "{2}")})`,
      `d:execute-silent(${cli("act", "diff", "{2}")})`,
      `n:transform(${cli("act", "next", "{2}")})`,
      ...ZONED.map(keyed),
      `X:execute-silent(${cli("act", "fold")})+reload(${cli("rows")})`,
      `y:execute-silent(${cli("act", "copy")})`,
      `r:reload-sync(${cli("refresh")})`,
      ...LETTERS.map((c) => `${c}:ignore`),
    ].join(","),
    "--bind", `/:enable-search+unbind(${KEYS})`,
    "--bind", `esc:transform:if [ "$FZF_INPUT_STATE" = enabled ]; then echo "${reset}"; else ${cli("key", "esc", "{1}", "{2}")}; fi`,
    "--bind", "enter:transform:[ {1} = item ] && echo accept",
    "--bind", `focus:transform-header(${cli("header", "{1}", "{2}")})`,
    "--bind", `load:transform-header(${cli("header", "{1}", "{2}")})+transform(${cli("loaded")})`,
  ];
}

async function waitForEnter(message) {
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  await prompt.question(`${message}\npress enter to close`);
  prompt.close();
}

// Hands the pull request to the configured agent, in a new tab of the workspace
// open on its worktree or else a new workspace, with the task for what it needs.
async function handoff(item) {
  const what = handoffOf(item);
  const repo = checkoutOf(item, config.projects);
  if (!what || !repo) return;
  console.log(`Starting ${config.agent[0]} on #${item.number}…`);
  const path = await worktreeFor(repo, item);
  const task = config.tasks[what[0]].replaceAll("{url}", item.url);
  await createSession(exec).startAgent(path, `#${item.number} ${item.branch.split("/").pop()}`, config.agent, task, { reuse: true });
}

async function go(item) {
  const repo = checkoutOf(item, config.projects);
  if (!repo) return browse(item.url);
  console.log(`Opening #${item.number}…`);
  const path = await worktreeFor(repo, item);
  await createSession(exec).ensure(path, `#${item.number} ${item.branch.split("/").pop()}`);
}

export async function view({ file, missing, error }) {
  if (missing || error) {
    const where = file ? file.replace(/\/config\.js$/, "") : "the plugin config dir (herdr plugin config-dir sheep-it.prs)";
    return waitForEnter(`Pull requests needs a config.js: copy config.example.js to config.js in ${where}, then edit it.${error ? `\n${error}` : ""}`);
  }
  const since = (await state.read("opened")) ?? 0;
  await state.write("opened", Date.now());
  await forget();
  const { data, archived } = await current();
  const wanted = process.env.PRS_SELECT || newestUnread(data);
  const item = (data?.items ?? []).find((i) => i.url === wanted);
  const note = wanted && data && !item ? "That pull request is not listed: it was closed, it asks nothing of you, or its repo is not in config.js" : null;
  const showArchived = Boolean(item && archivedNow(item, archived));
  const rows = listRows(data, archived, since, "", showArchived, listWidth());
  const cursor = item?.url ?? rows.find(([kind]) => kind === "item")?.[1] ?? null;
  await state.write("view", { since, showArchived, cursor, note, looked: false });
  let chosen;
  try {
    const first = (data?.items ?? []).find((i) => i.url === cursor);
    const keys = listKeys(first, first && (await cached(first)), data, archived, { showArchived });
    chosen = await pick(rows, { hidden: 2, args: fzfArgs(header(data, archived, since, note, listWidth() + 4, keys)) });
  } catch (e) {
    process.exitCode = 1;
    return waitForEnter(String(e?.message ?? e));
  } finally {
    await state.write("opened", Date.now());
  }
  const url = chosen?.fields[1];
  const picked = ((await state.read("data"))?.items ?? []).find((i) => i.url === url);
  if (!picked) return;
  try {
    if ((await ui()).then === "handoff") await handoff(picked);
    else await go(picked);
  } catch (e) {
    process.exitCode = 1;
    await waitForEnter(`\n${e?.message ?? e}`);
  }
}
