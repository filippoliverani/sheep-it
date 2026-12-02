// The look, as look() in prs/mods/prs/main.js does it inside the app: load the
// pull requests, mark what changed, post alerts, write data.json, and report
// the sidebar tokens of each workspace on a listed pull request's worktree.
// This file is the only writer of data.json. `node look.mjs [--force]` runs
// one look; without --force a look that keeps failing is skipped (backoff).
// `--own <url>` names the pull request the person just changed, so the change
// is not marked as someone else's.
import { existsSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath, pathToFileURL } from "node:url";
import { exec } from "../lib/herdr.mjs";
import * as state from "../lib/state.mjs";
import { createSession } from "../lib/session.mjs";
import { config, configure, listingOf } from "../../prs/mods/prs/settings.js";
import { load, spaceAt, SOURCES } from "../../prs/mods/prs/data.js";
import { alertsOf, unreadOf, stamped } from "../../prs/mods/prs/needs.js";
import { problemsOf, loudest, waitOf } from "../../prs/mods/prs/problems.js";
import { treeIn } from "../../prs/mods/prs/trees.js";

export const MOD_DIR = fileURLToPath(new URL("../../prs/mods/prs", import.meta.url));
const SOURCE = "plugin:sheep-it.prs";
// Herdr shows only the first of several toasts sent within a second.
const TOAST_GAP_MS = 1100;

const TOASTS = {
  request: (i) => [`Review requested: #${i.number} ${i.title}`, `${i.repo} · by ${i.author}`, "request"],
  ready: (i) => [`Ready to merge: #${i.number} ${i.title}`, i.repo, "done"],
  ci: (i) => [`CI failed: #${i.number} ${i.title}`, i.repo, "request"],
};

const CI = { SUCCESS: "ci-pass", FAILURE: "ci-fail", ERROR: "ci-fail", PENDING: "ci-running", EXPECTED: "ci-running" };
const REVIEW = { APPROVED: "approved", CHANGES_REQUESTED: "changes", REVIEW_REQUIRED: "needs-review" };

// The names and values the retired sidebar plugin reported, so a sidebar configured for it keeps working.
export const tokensOf = (item) => ({
  pr: item ? `#${item.number}` : null,
  pr_state: item ? (item.draft ? "draft" : "open") : null,
  ci: CI[item?.ci] ?? null,
  review: REVIEW[item?.review] ?? null,
});

export function checkoutOf(item, projects) {
  return listingOf(item.repo, projects)?.checkout ?? null;
}

function real(path) {
  try {
    return realpathSync(path);
  } catch {
    return path;
  }
}

async function report(session, items, paths) {
  const { sp, ps } = await session.spacesAndPanes();
  const on = new Map();
  for (const item of items) {
    const space = paths.has(item.url) ? spaceAt(paths.get(item.url), sp, ps) : null;
    if (space && !on.has(space.id)) on.set(space.id, item);
  }
  for (const s of sp) await session.tokens(s.id, SOURCE, tokensOf(on.get(s.id)));
}

export async function look({ store, session, load, trees = async () => new Map(), own = null, wait = sleep }) {
  let posted = 0;
  const notify = async (...toast) => {
    if (posted++) await wait(TOAST_GAP_MS);
    return session.notify(...toast);
  };
  return store.locked("look", async () => {
    const before = await store.read("data");
    const opened = (await store.read("opened")) ?? 0;
    const next = await load(before);
    const failed = next.errors.length > 0;
    const { alerts, seen } = failed ? { alerts: [], seen: before?.seen ?? null } : alertsOf(before?.seen ?? null, next.items);
    const unread = [...new Set(unreadOf(before, opened, next.items, alerts))];
    const items = stamped(before?.items, next.items, next.at, own);
    const loud = loudest(problemsOf(next.errors, "r", SOURCES));
    const told = loud?.kind ?? null;
    const unshown = [];
    for (const a of alerts) if (!(await notify(...TOASTS[a.kind](a.item)))) unshown.push(a.key);
    const wrote = { ...next, items, seen: seen && seen.filter((key) => !unshown.includes(key)), unread, told };
    await store.write("data", wrote);
    if (loud && before?.told !== told) await notify(`Pull requests: ${loud.text}`, "Alerts are paused. Open Pull requests to see what to do.", "request");
    if (!failed) await report(session, items, await trees(items));
    return wrote;
  });
}

// A look that keeps failing waits longer each time, as the mod's badge copy does.
export function backedOff(data, every, now) {
  if (!data?.errors?.length) return false;
  const wait = waitOf(problemsOf(data.errors, "r", SOURCES).map((p) => p.kind), data.fails ?? 1, every);
  return wait > every && now - data.at < wait - 1000;
}

async function treesOf(items, projects) {
  const listings = new Map();
  const paths = new Map();
  for (const item of items) {
    const repo = checkoutOf(item, projects);
    if (!repo) continue;
    if (!listings.has(repo)) {
      const r = await exec("git", ["worktree", "list", "--porcelain"], { cwd: repo }).catch(() => null);
      listings.set(repo, r?.code === 0 ? r.stdout : "");
    }
    const path = treeIn(listings.get(repo), item);
    if (path) paths.set(item.url, real(path));
  }
  return paths;
}

// Loads config.js from the plugin's config dir, in the mod's format. Its
// `./x.js` imports resolve in the mod folder (lib/register.mjs).
export async function boot() {
  process.env.SHEEP_MOD_DIR = MOD_DIR;
  const dir = process.env.HERDR_PLUGIN_CONFIG_DIR;
  const file = dir ? join(dir, "config.js") : null;
  if (!file || !existsSync(file)) return { file, missing: true, error: null };
  return { file, missing: false, error: await configure(() => import(pathToFileURL(file).href)) };
}

export async function run({ force = false, own = null } = {}) {
  // tick.sh's stamp: a look started from the popup counts too, so an event right after it does not start another.
  await state.touch("last-look");
  const { missing, error } = await boot();
  if (missing) return null;
  if (error) throw new Error(`config.js: ${error}`);
  if (!force && backedOff(await state.read("data"), config.refreshMs, Date.now())) return null;
  return look({ store: state, session: createSession(exec), load, trees: (items) => treesOf(items, config.projects), own });
}

if (process.argv[1] && real(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const at = process.argv.indexOf("--own");
  await run({ force: process.argv.includes("--force"), own: at > 0 ? process.argv[at + 1] : null });
}
