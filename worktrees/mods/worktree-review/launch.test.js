import test, { after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { baseOf, filesFor, launchOf, placeIn } from "./launch.js";

const made = [];
after(() => made.forEach((dir) => rmSync(dir, { recursive: true, force: true })));

// Runs the tab's real script in a folder of its own. No test passes a `close` that ends a terminal: this may run in one.
function scene({ env } = {}) {
  const tmp = mkdtempSync(join(tmpdir(), "worktree-review-"));
  made.push(tmp);
  const files = filesFor(join(tmp, "app home"), "/code/shop.12");
  const opened = join(tmp, "opened");
  return {
    tmp,
    files,
    opened: () => existsSync(opened),
    notes: () => (existsSync(files.notes) ? readFileSync(files.notes, "utf8") : null),
    run(review, { base = null, close = null } = {}) {
      const [cmd, ...args] = launchOf({ review, base, files, open: ["touch", opened], close });
      return spawnSync(cmd, args, { input: "", encoding: "utf8", env });
    },
  };
}

test("what the notes command prints waits in the notes file and the mod is opened", () => {
  const s = scene();
  s.run({ command: ["true"], notes: ["printf", "1. a 'quoted' $HOME note\\n"] });
  assert.equal(s.notes(), "1. a 'quoted' $HOME note\n");
  assert.equal(s.opened(), true);
});

test("a tool that prints its review hands it over through {printed}", () => {
  const s = scene();
  const r = s.run({ command: ["printf", "exported\\n"], notes: ["cat", "{printed}"] });
  assert.equal(s.notes(), "exported\n");
  assert.equal(r.stdout, "");
  assert.equal(existsSync(s.files.printed), false);
});

test("a tool's screen is left alone when notes do not name {printed}", () => {
  assert.equal(scene().run({ command: ["printf", "drawn\\n"], notes: ["printf", "n\\n"] }).stdout, "drawn\n");
});

test("no notes means the tool only shows", () => {
  const s = scene();
  const r = s.run({ command: ["true"], notes: null });
  assert.equal(r.status, 0);
  assert.equal(s.opened(), false);
  assert.equal(s.notes(), null);
});

test("notes that print nothing leave waiting notes as they were", () => {
  const s = scene();
  mkdirSync(dirname(s.files.notes), { recursive: true });
  writeFileSync(s.files.notes, "old\n");
  s.run({ command: ["true"], notes: ["true"] });
  assert.equal(s.notes(), "old\n");
  s.run({ command: ["true"], notes: ["printf", " \\n\\n"] });
  assert.equal(s.notes(), "old\n");
  assert.equal(s.opened(), false);
});

test("a tool that fails never runs the notes command", () => {
  const s = scene();
  const ran = join(s.tmp, "ran");
  assert.equal(s.run({ command: ["sh", "-c", "exit 3"], notes: ["touch", ran] }).status, 1);
  assert.equal(existsSync(ran), false);
});

test("{base} is the commit, or HEAD without one", () => {
  const range = { command: ["printf", "%s\\n", "{base}..HEAD"], notes: null };
  assert.equal(scene().run(range, { base: "abc123" }).stdout, "abc123..HEAD\n");
  assert.equal(scene().run(range).stdout, "HEAD..HEAD\n");
});

test("the tab's terminal is ended last, by its id", () => {
  const look = { command: ["true"], notes: null };
  const close = ["printf", "closed %s\\n"];
  const { HC_TERMINAL_ID: _own, ...outside } = process.env;
  assert.ok(scene({ env: { ...outside, HC_TERMINAL_ID: "t9" } }).run(look, { close }).stdout.endsWith("closed t9\n"));
  assert.equal(scene({ env: outside }).run(look, { close }).stdout.includes("closed"), false);
});

const WORKTREES = `worktree /tmp/shop
HEAD 1111111111111111111111111111111111111111
branch refs/heads/main

worktree /tmp/shop.12
HEAD 2222222222222222222222222222222222222222
branch refs/heads/me/12-fix-cart

`;

test("the main branch is the main checkout's", () => {
  assert.deepEqual(placeIn(WORKTREES, "/tmp/shop.12"), { branch: "me/12-fix-cart", main: "main" });
  assert.deepEqual(placeIn(WORKTREES, "/tmp/shop"), { branch: "main", main: null });
});

// A repo with one commit on `main`, and git run in any folder with no settings of the person's.
function repo() {
  const tmp = realpathSync(mkdtempSync(join(tmpdir(), "worktree-review-")));
  made.push(tmp);
  const env = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1", GIT_AUTHOR_NAME: "a", GIT_AUTHOR_EMAIL: "a@example.com", GIT_COMMITTER_NAME: "a", GIT_COMMITTER_EMAIL: "a@example.com" };
  const run = (cwd, ...args) => { const r = spawnSync("git", args, { cwd, env, encoding: "utf8" }); return { code: r.status, stdout: r.stdout, stderr: r.stderr }; };
  const git = (cwd, ...args) => { const r = run(cwd, ...args); assert.equal(r.code, 0, r.stderr); return r.stdout.trim(); };
  const shop = join(tmp, "shop");
  git(tmp, "init", "-q", "-b", "main", shop);
  git(shop, "commit", "-q", "--allow-empty", "-m", "one");
  return { tmp, shop, git, first: git(shop, "rev-parse", "HEAD"), base: (top) => baseOf(async (...args) => run(top, ...args), placeIn(git(top, "worktree", "list", "--porcelain"), top)) };
}

test("a worktree of a bare repo is compared with the default branch", async () => {
  const { tmp, shop, git, first, base } = repo();
  const bare = join(tmp, "shop.git");
  const feat = join(tmp, "feat");
  git(tmp, "clone", "-q", "--bare", shop, bare);
  git(bare, "worktree", "add", "-q", "-b", "feat", feat, "main");
  git(feat, "commit", "-q", "--allow-empty", "-m", "two");
  assert.equal(await base(feat), first);
});

test("a feature branch in the main checkout is compared with origin's default branch, whatever its name", async () => {
  const { tmp, shop, git, first, base } = repo();
  git(shop, "branch", "-m", "main", "trunk");
  const mine = join(tmp, "mine");
  git(tmp, "clone", "-q", shop, mine);
  git(mine, "switch", "-q", "-c", "feat");
  git(mine, "commit", "-q", "--allow-empty", "-m", "two");
  assert.equal(await base(mine), first);
});

test("the default branch itself has nothing to be compared with", async () => {
  const { tmp, shop, git, base } = repo();
  assert.equal(await base(shop), null);
  const mine = join(tmp, "mine");
  git(tmp, "clone", "-q", shop, mine);
  git(mine, "commit", "-q", "--allow-empty", "-m", "two");
  assert.equal(await base(mine), null);
});

test("a worktree is compared with the main checkout's branch first", async () => {
  const { tmp, shop, git, first, base } = repo();
  const feat = join(tmp, "feat");
  git(shop, "switch", "-q", "-c", "next");
  git(shop, "commit", "-q", "--allow-empty", "-m", "two");
  const second = git(shop, "rev-parse", "HEAD");
  git(shop, "worktree", "add", "-q", "-b", "feat", feat);
  git(feat, "commit", "-q", "--allow-empty", "-m", "three");
  assert.notEqual(second, first);
  assert.equal(await base(feat), second);
});

test("a worktree's files are named after its path", () => {
  assert.deepEqual(filesFor("/home/me/.config/herdr-app", "/code/shop.12-fix"), {
    notes: "/home/me/.config/herdr-app/worktree-review/%2Fcode%2Fshop.12-fix.md",
    printed: "/home/me/.config/herdr-app/worktree-review/%2Fcode%2Fshop.12-fix.out",
  });
});

test("paths that differ only in punctuation keep their notes apart", () => {
  assert.notEqual(filesFor("/app", "/code/a.b").notes, filesFor("/app", "/code/a-b").notes);
});
