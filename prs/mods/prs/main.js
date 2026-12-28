import { View, div, svg, image } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle, TextView, TextareaState, Textarea, InputState, Input } from "gpui-base";
import { theme, settings, nextCommand, props, shared, setShared, closeOverlay, openOverlay, notify, setBadge, run, spaces, panes, checking, window, appHome, home, readTextFile } from "herdr";
import { config, configure, listingOf } from "./settings.js";
import { fill, fitsRead, resultOf, statusOf, opens, readyUnseen, startOf, catchUp, STARTS, DEMO_REVIEWS } from "./review.js";
import { pullOf, launch, runFiles, alive, stop, headOf, gitIn, addressInput, worktreeState } from "./runs.js";
import { commentsOf, latestOf, handledOf, triageOf, fixOf, blockedOf, runningBeside, addressStatusOf, addressOpens, canAddress, heardSince, DEMO_ADDRESS } from "./address.js";
import { prefillOf } from "./answers.js";
import { cliOf } from "./agents.js";
import { qaResultOf, countsOf, qaStatusOf, qaOpens, DEMO_QA } from "./qa.js";
import { Review } from "./review-view.js";
import { Address } from "./address-view.js";
import { Qa } from "./qa-view.js";
import { Checks } from "./checks-view.js";
import { failedOf, MARKS } from "./checks.js";
import { load, detail, reply, commentOn, resolve, approve, merge, worktreeFor, spaceAt, treesOf, SOURCES, DEMO, DEMO_DETAIL, DEMO_ARCHIVED } from "./data.js";
import { ageOf, alertsOf, unreadOf, matching, tokenOf, urlFor, stamped, changedSince, whatChanged, nextChanged, pillSays, archivedNow, apart, toggled, diffOf, showing, itemAt } from "./needs.js";
import { numberWidth } from "./numbers.js";
import { afterRefresh, checksShown, carried, due, stampOf, commentsHeading, commentIds, saidOf, folds, foldLabel, toggledAll, spotsCount, spotAt, quoteReplyOf, answered } from "./details.js";
import { problemsOf, loudest, waitOf } from "./problems.js";
import { langOf, langNamed, tokens, hunkRows, segments } from "./code.js";
import { html } from "./plain.js";
import { mac, shift, shifted, confirmLine } from "./keys.js";
import { buttonOf } from "./busy.js";

const REASONS = {
  "review-requested": ["review", "foreground"],
  "re-review": ["re-review", "foreground"],
  "changes-requested": ["changes", "ansi1"],
  "unanswered-comments": ["comments", "dim"],
  "ci-failed": ["CI failed", "ansi1"],
  conflict: ["conflict", "ansi1"],
  ready: ["ready", "ansi2"],
  mention: ["mention", "dim"],
  draft: ["draft", "dim"],
  "ci-pending": ["CI pending", "dim"],
  "review-pending": ["in review", "dim"],
};
const ORDER = Object.keys(REASONS);
const GROUPS = [["needs", "Needs me"], ["waiting", "Waiting on others"]];
const REVIEW = { APPROVED: ["✓", "ansi2"], CHANGES_REQUESTED: ["✗", "ansi1"] };
// Herdr's dialog title size: the header and the detail title share it, as in work.
const TITLE = 15;

function age(ms) {
  const s = (Date.now() - ms) / 1000;
  if (s < 90) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  return `${Math.floor(s / 3600)}h ago`;
}

const ago = (iso) => { const a = ageOf(iso); return a === "now" ? "just now" : `${a} ago`; };

const SYNTAX = { keyword: "ansi5", string: "ansi2", comment: "dim", number: "ansi1", constant: "ansi3" };
const hard = (text) => text.replaceAll(" ", "\u00a0");
const HUNK_LINES = 6;


const methodOf = (item) => config.projects.find((p) => p.name === item.project)?.merge ?? null;

function checkoutOf(item) {
  return listingOf(item.repo)?.checkout ?? null;
}

function handoffOf(item) {
  const has = (...reasons) => reasons.some((r) => item.reasons.includes(r));
  if (!item.mine) return has("review-requested", "re-review") ? ["review", "review"] : null;
  if (has("ci-failed")) return ["ci", "fix CI"];
  if (has("changes-requested", "unanswered-comments")) return ["comments", "address comments"];
  return null;
}

const DIALOG = { mod: "prs", kind: "dialog", width: 0.92, height: 0.85 };
const SCAN_MS = 15000;
// Each kind of headless run: the shared key that indexes it, its folder, schema and settings, the input files read
// back beside its outputs, how a finished run reads, and its "ready" toast. `toast.command` is the action's prefix.
const KINDS = {
  review: {
    name: "review", key: "prs.reviews", folder: "reviews", schema: "review.schema.json", settings: () => config.review, inputs: [],
    read: (files) => {
      const got = resultOf(files);
      return got.ok ? { ok: true, counts: { findings: got.review.findings.length, pointers: got.review.pointers.length, unreadable: got.unreadable }, session: got.session } : got;
    },
    toast: { ready: "Review ready", command: "review" },
  },
  triage: {
    name: "triage", key: "prs.address", folder: "address", schema: "triage.schema.json", settings: () => config.address.triage, inputs: ["comments.json"],
    read: (files, inputs) => {
      const got = triageOf(files, inputs["comments.json"] ?? []);
      if (!got.ok) return got;
      const choices = got.triage.items.map((i) => prefillOf(i).choice);
      const counts = { comments: choices.length, fix: choices.filter((c) => c === "fix").length, reply: choices.filter((c) => c === "reply").length, unreadable: got.unreadable, unanswered: got.unanswered };
      return { ok: true, counts, session: got.session };
    },
    toast: { ready: "Triage ready", command: "address" },
  },
  fix: {
    name: "fix", key: "prs.address", folder: "address", schema: "fix.schema.json", settings: () => config.address.fix, inputs: ["plans.json"],
    read: (files, inputs) => {
      const got = fixOf(files, inputs["plans.json"]?.plans ?? []);
      if (!got.ok) return got;
      const fixed = got.report.items.filter((i) => i.status === "fixed").length;
      return { ok: true, counts: { fixed, notFixed: got.report.items.length - fixed, passed: got.report.tests.passed }, session: got.session };
    },
    extra: async (r) => ({ fixed: await headOf(r.worktree) }),
    toast: { ready: "Fixes ready", command: "address" },
  },
  // `ended`, the worktree's commit once the run is read as finished, beside `at`, its commit at the start, tells
  // whether another run or the person moved the worktree under the steps.
  qa: {
    name: "qa", key: "prs.qa", folder: "qa", schema: "qa.schema.json", settings: () => config.qa, inputs: [],
    read: (files) => {
      const got = qaResultOf(files);
      return got.ok ? { ok: true, counts: { ...countsOf(got.report), unreadable: got.unreadable }, session: got.session } : got;
    },
    extra: async (r) => ({ ended: await headOf(r.worktree) }),
    toast: { ready: "QA ready", command: "qa" },
  },
};
// The app side of each start in STARTS: the kind of run it launches, the index entry it checks, its name in toasts,
// how it launches once the worktree and diff are in hand (true when it did), the dialog that follows it, and whether
// its key on a row opens that dialog rather than starting a run.
// `capped` runs have a dialog that reads the diff back, so their diff must fit `readTextFile`.
const RUNS = {
  review: { kind: KINDS.review, what: "Agent review", capped: true, entry: (host, url) => host.reviews()[url], launch: (host, at) => host.launchReview(at), open: (host, item) => host.openReview(item), opens: (host, item) => opens(host.entryOf(item?.url)) },
  address: { kind: KINDS.triage, what: "Address review", capped: true, entry: (host, url) => host.addressEntryOf(url), launch: (host, at) => host.launchTriage(at), open: (host, item) => host.openAddress(item), opens: (host, item) => addressOpens(host.addressEntryOf(item?.url), host.answersOf(item?.url), item?.heard) },
  qa: { kind: KINDS.qa, what: "QA run", entry: (host, url) => host.qaEntryOf(url), launch: (host, at) => host.launchQa(at), open: (host, item) => host.openQa(item), opens: (host, item) => qaOpens(host.qaEntryOf(item?.url)) },
};
// The dialogs a window draws instead of the list, by their prop: the run index each follows and the view that draws it.
// A "ready" toast's command `<prop>-<token>` opens one.
const DIALOGS = { review: { key: "prs.reviews", view: Review }, address: { key: "prs.address", view: Address }, qa: { key: "prs.qa", view: Qa } };
const RUN_KEYS = [...new Set(Object.values(KINDS).map((k) => k.key))];
const running = () => RUN_KEYS.some((key) => Object.values(shared(key) ?? {}).some((r) => r.status === "running"));

// A running run's next index entry once its agent stopped: ready with its counts, or failed with the reason.
// Null while the agent still runs.
async function endOf(r, kind) {
  try {
    let files = await runFiles(r.dir);
    if (files.code === null) {
      if (await alive(r.pid, r.dir)) return null;
      files = await runFiles(r.dir);
    }
    if (files.code === null) return { ...r, status: "failed", finished: Date.now(), reason: "stopped before it finished", session: null };
    const inputs = {};
    for (const name of kind.inputs) inputs[name] = JSON.parse((await readTextFile(`${r.dir}/${name}`)) ?? "null");
    const got = kind.read(files, inputs);
    if (!got.ok) return { ...r, status: "failed", finished: Date.now(), reason: got.reason, session: got.session };
    const extra = kind.extra ? await kind.extra(r) : {};
    return { ...r, status: "ready", finished: Date.now(), session: got.session, counts: got.counts, ...extra };
  } catch (e) {
    return { ...r, status: "failed", finished: Date.now(), reason: String(e?.message ?? e), session: null };
  }
}

const KEPT = "sheep-it.prs.details";
// Replies left unsent, by thread id or `<url>|<comment id>`, kept like the details so they outlive the dialog.
const UNSENT = "sheep-it.prs.unsent";
const TOASTS = {
  request: (i) => ({ title: `Review requested: #${i.number} ${i.title}`, body: `${i.repo} · by ${i.author}`, level: "info" }),
  ready: (i) => ({ title: `Ready to merge: #${i.number} ${i.title}`, body: i.repo, level: "success" }),
  ci: (i) => ({ title: `CI failed: #${i.number} ${i.title}`, body: i.repo, level: "error" }),
};

export default class Prs extends View {
  get details() { return (globalThis[KEPT] ??= {}); }
  set details(value) { globalThis[KEPT] = value; }
  get unsent() { return (globalThis[UNSENT] ??= {}); }

  init(_props, cx) {
    const p = props() ?? {};
    this.demo = checking() || Boolean(p.demo);
    this.badge = Boolean(p.badge);
    this.overlay = p.overlay ?? null;
    this.under = p.under ?? null;
    this.wanted = p.select ?? null;
    this.alone = Boolean(p.alone);
    this.at = p.at ?? null;
    this.landing = Boolean(this.at || this.alone);
    this.loading = false;
    this.ready = false;
    this.missing = null;
    if (this.badge) {
      if (this.demo) return;
      this.start(cx, (cx) => {
        this.refresh(cx);
        cx.timer.every(config.refreshMs, (cx) => {
          const d = shared("prs.data");
          const wait = d?.errors?.length ? waitOf(problemsOf(d.errors, "r", SOURCES).map((p) => p.kind), d.fails ?? 1, config.refreshMs) : config.refreshMs;
          if (wait > config.refreshMs && Date.now() - d.at < wait - 1000) return;
          this.refresh(cx);
        });
        this.scan(cx);
        cx.timer.every(SCAN_MS, (cx) => { if (running()) this.scan(cx); });
        cx.spawn(async (cx) => {
          for (;;) {
            const command = await nextCommand();
            const at = Date.now();
            cx.timer.after(150, () => { if ((shared("prs.shown") ?? 0) >= at - 1000) return; this.shown(command); });
          }
        });
      });
      return;
    }
    this.confirm = null;
    this.busy = null;
    this.note = null;
    this.copied = null;
    // `this.review` is whichever dialog this window draws.
    const dialog = Object.keys(DIALOGS).find((k) => p[k]);
    if (dialog) {
      this.handle = cx.focus_handle();
      this.handle.focus();
      this.review = new DIALOGS[dialog].view(this, p[dialog], this.demo);
      if (this.demo) return this.review.init(cx);
      cx.timer.after(600, () => this.handle.focus());
      this.start(cx, (cx) => this.review.init(cx));
      return;
    }
    this.sel = this.wanted;
    this.revealed = !this.sel;
    this.since = this.demo ? 0 : shared("prs.opened") ?? 0;
    if (!this.demo) this.details = carried(this.details, shared("prs.data")?.items ?? []);
    this.asked = null;
    this.zone = "list";
    this.checks = new Checks(this);
    // Props `{ demo: "log" }` open the demo row "CI is red" on its check log: no agent can press `f`.
    if (p.demo === "log") {
      this.sel = DEMO.items[4].url;
      this.checks.open(DEMO.items[4]);
    }
    this.expanded = new Set();
    // Props `{ demo: "comments" }` and `{ demo: "expanded" }` draw the demo row's comments first, folded or all open, and
    // `{ demo: "reply" }` with the cursor on the newest comment and its quote box open: no agent can scroll, click or press `z`, `l` or `c`.
    if (p.demo === "comments" || p.demo === "expanded" || p.demo === "reply") {
      this.sel = DEMO.items[4].url;
      this.commentsFirst = true;
      if (p.demo === "expanded") this.expanded = new Set(this.foldKeys(this.sel));
    }
    this.spot = 0;
    this.replying = null;
    this.discarding = false;
    this.scroll = ScrollHandle.new();
    this.threadScroll = ScrollHandle.new();
    this.handle = cx.focus_handle();
    this.filter = "";
    this.showArchived = false;
    this.filtering = false;
    this.input = InputState.new({ placeholder: "/ to filter" });
    this.input.on("change", (_e, cx) => {
      this.filter = this.input.value();
      this.sel = null;
      this.zone = "list";
      cx.notify();
    });
    this.input.on("focus", (_e, cx) => {
      this.filtering = true;
      cx.notify();
    });
    this.input.on("blur", (_e, cx) => {
      this.filtering = false;
      cx.notify();
    });
    this.input.on("submit", () => {
      this.input.blur();
      this.handle.focus();
    });
    this.handle.focus();
    if (p.demo === "reply") {
      this.zone = "comments";
      this.spot = DEMO_DETAIL.threads.length;
      this.openQuote(this.sel, spotAt(DEMO_DETAIL, this.spot), DEMO_DETAIL.id);
    }
    if (this.demo) return;
    cx.timer.after(600, () => this.handle.focus());
    setShared("prs.opened", Date.now());
    this.dock();
    this.start(cx, async (cx) => {
      if (this.landing) await this.land(cx);
      this.refresh(cx);
      this.scan(cx);
      cx.timer.every(SCAN_MS, (cx) => { if (!running()) return; this.scan(cx); cx.notify(); });
    });
    cx.spawn(async (cx) => { for (;;) { this.picked(await nextCommand()); cx.notify(); } });
  }

  // The pull request asked for by place (`at`) or alone by url: looked for in the stored look, then in a new one.
  async land(cx) {
    const find = async () => {
      const items = shared("prs.data")?.items ?? [];
      return this.at ? itemAt(items, await treesOf(items), this.at.path) : items.find((i) => i.url === this.wanted) ?? null;
    };
    let item = await find();
    if (!item && Date.now() - (shared("prs.data")?.at ?? 0) >= 30000) {
      this.loading = true;
      cx.notify();
      await this.look();
      this.loading = false;
      item = await find();
    }
    const placed = Boolean(this.at);
    this.at = null;
    this.landing = false;
    if (item) {
      this.select(item.url);
      this.wanted = item.url;
      this.revealed = false;
    } else if (this.alone) {
      notify({ title: placed ? "No listed pull request for this space" : "That pull request is not listed", level: "info" });
      this.done();
    } else this.note = "No listed pull request is on this space";
    cx.notify();
  }

  // `<dialog>-<token>` (the "ready" toasts, one per key of DIALOGS) names a pull request by its run, which can outlive its row.
  commandedOf(command) {
    const kind = Object.keys(DIALOGS).find((k) => command.startsWith(`${k}-`));
    if (!kind) return null;
    const url = urlFor(command.slice(kind.length + 1), Object.keys(shared(DIALOGS[kind].key) ?? {}).map((url) => ({ url })));
    return url ? { kind, url } : null;
  }

  shown(command) {
    const run = this.commandedOf(command);
    if (run) return openOverlay({ ...DIALOG, props: { [run.kind]: run.url, alone: true } });
    if (!command.startsWith("show")) return;
    const url = urlFor(command.slice(5), shared("prs.data")?.items ?? []);
    openOverlay(url ? { ...DIALOG, props: { select: url } } : DIALOG);
  }

  picked(command) {
    const run = this.commandedOf(command);
    if (run) {
      setShared("prs.shown", Date.now());
      return openOverlay({ ...DIALOG, props: { [run.kind]: run.url, under: this.overlay } });
    }
    if (!command.startsWith("show")) return;
    setShared("prs.shown", Date.now());
    const url = urlFor(command.slice(5), this.data()?.items ?? []);
    if (!url) return;
    if (this.replying) return (this.note = "Finish or cancel the reply first");
    this.clear();
    this.select(url);
    this.revealed = false;
  }

  // From a timer, not straight from `init()`: opened by a menu that closes, a look started there is cancelled with the menu
  // and its promise never settles.
  start(cx, then) {
    cx.timer.after(0, async (cx) => {
      this.missing = await configure();
      this.ready = !this.missing;
      cx.notify();
      if (this.ready) then(cx);
    });
  }

  data() {
    if (this.demo) return checking() ? DEMO : { ...DEMO, errors: [] };
    return shared("prs.data") ?? null;
  }

  marks() {
    return this.demo ? DEMO_ARCHIVED : shared("prs.archived") ?? {};
  }

  rows() {
    const { open, archived } = apart(matching(this.data()?.items ?? [], this.filter, (r) => REASONS[r]?.[0] ?? r), this.marks());
    const out = [];
    for (const [group, title] of GROUPS) {
      const mine = open.filter((i) => i.group === group);
      if (!mine.length) continue;
      out.push({ kind: "head", id: `h:${group}`, title, count: mine.length, changed: mine.filter((i) => changedSince(i, this.since)).length });
      this.section(out, group, mine);
    }
    if (archived.length) {
      out.push({ kind: "head", id: "h:archived", title: "Archived", count: archived.length, changed: 0, fold: this.showArchived ? "Hide" : "Show" });
      if (this.showArchived) this.section(out, "archived", archived, { archived: true });
    }
    return out;
  }

  section(out, key, items, extra = {}) {
    const known = config.projects.map((p) => p.name);
    const rank = (name) => (known.includes(name) ? known.indexOf(name) : known.length);
    const projects = [...new Set(items.map((i) => i.project))].sort((a, b) => rank(a) - rank(b));
    for (const [k, name] of projects.entries()) {
      out.push({ kind: "project", id: `p:${key}:${name}`, name, lead: k === 0 });
      const listed = items.filter((i) => i.project === name)
        .sort((a, b) => ORDER.indexOf(a.reasons[0]) - ORDER.indexOf(b.reasons[0]) || b.updatedAt.localeCompare(a.updatedAt));
      for (const item of listed) out.push({ kind: "item", id: item.url, item, ...extra });
    }
  }

  current() {
    const pick = this.rows().filter((r) => r.kind === "item");
    return pick.find((r) => r.id === this.sel) ?? (this.alone && !this.demo ? null : pick[0]) ?? null;
  }

  detailOf(url) {
    return this.demo ? DEMO_DETAIL : this.details[url] ?? null;
  }

  foldKeys(url) {
    const d = this.detailOf(url);
    const ids = commentIds(d?.comments);
    return (d?.comments ?? []).flatMap((c, m) => (folds(c) ? [`${url}|${ids[m]}`] : []));
  }

  // Where the cursor's spot sits among `#prs-detail`'s children: the description, the thread cards, the heading, the comments.
  scrollIndex(d, s) {
    return s < (d?.threads?.length ?? 0) ? s + 1 : s + 2;
  }

  refresh(cx, force = false) {
    if (this.demo || !this.ready || this.loading) return;
    const d = shared("prs.data");
    if (!force && d && Date.now() - d.at < 30000) return;
    this.loading = true;
    cx.notify();
    cx.spawn(async (cx) => {
      await this.look();
      this.loading = false;
      cx.notify();
    });
  }

  async look(own = null) {
    try {
      const prev = shared("prs.data");
      const next = await load(prev);
      const before = shared("prs.data");
      if (next.errors.length && (before?.at ?? 0) > (prev?.at ?? 0)) return;
      const { alerts, seen } = next.errors.length ? { alerts: [], seen: before?.seen ?? null } : alertsOf(before?.seen ?? null, next.items);
      const unread = this.badge ? unreadOf(before, shared("prs.opened") ?? 0, next.items, alerts) : [];
      const items = stamped(before?.items, next.items, next.at, own);
      const loud = loudest(problemsOf(next.errors, "r", SOURCES));
      const told = loud?.kind ?? null;
      setShared("prs.data", { ...next, items, seen, unread, told });
      for (const a of alerts) notify({ ...TOASTS[a.kind](a.item), action: { name: `prs.show-${tokenOf(a.item.url)}` } });
      if (this.badge && loud && before?.told !== told) notify({ title: `Pull requests: ${loud.text}`, body: "Alerts are paused. Click to see what to do.", level: "error", action: { name: "prs.show" } });
      this.dock();
    } catch (e) {
      notify({ title: "Pull requests: refresh failed", body: String(e?.message ?? e), level: "error" });
    }
  }

  // The Dock badge: alerts not looked at since the last look, plus ready agent reviews whose dialog was not opened.
  dock() {
    const d = shared("prs.data");
    const alerts = (shared("prs.opened") ?? 0) > (d?.at ?? 0) ? 0 : d?.unread?.length ?? 0;
    const n = alerts + readyUnseen(shared("prs.reviews"), shared("prs.drafts")) + readyUnseen(shared("prs.address"), shared("prs.answers"))
      + readyUnseen(shared("prs.qa"), shared("prs.qaKept"));
    setBadge(n ? String(n) : null);
  }

  reviews() {
    return this.demo ? DEMO_REVIEWS : shared("prs.reviews") ?? {};
  }

  // A pull request's `prs.address` entry: its latest triage or fix run.
  addressEntryOf(url) {
    return (this.demo ? DEMO_ADDRESS : shared("prs.address") ?? {})[url] ?? null;
  }

  // A pull request's `prs.qa` entry: its latest QA run.
  qaEntryOf(url) {
    return (this.demo ? DEMO_QA : shared("prs.qa") ?? {})[url] ?? null;
  }

  answersOf(url) {
    return this.demo ? null : shared("prs.answers")?.[url] ?? null;
  }

  // A pull request's `prs.reviews` entry, `posted` when the person posted this run's review.
  entryOf(url) {
    const r = this.reviews()[url];
    const posted = this.demo ? null : shared("prs.drafts")?.[url]?.posted;
    return r && posted?.run === r.run ? { ...r, posted } : r ?? null;
  }

  // The only writer of each run index (`prs.reviews`, `prs.address`, `prs.qa`); read at write time, as `look()` does for `prs.data`.
  track(key, updates) {
    setShared(key, { ...shared(key), ...updates });
  }

  // Reads the folder of each running run: finished ones become ready or failed, and a ready one toasts once.
  scan(cx) {
    if (this.demo || this.scanning) return;
    const mine = RUN_KEYS.flatMap((key) => Object.entries(shared(key) ?? {}).filter(([, r]) => r.status === "running").map(([url, r]) => [key, url, r]));
    if (!mine.length) return this.dock();
    this.scanning = true;
    cx.spawn(async (cx) => {
      for (const [key, url, r] of mine) {
        const kind = KINDS[r.kind ?? "review"];
        const next = await endOf(r, kind);
        if (!next) continue;
        const now = shared(key)?.[url];
        if (now?.status !== "running" || now.run !== r.run) continue;
        this.track(key, { [url]: next });
        if (next.status !== "ready") continue;
        const item = (shared("prs.data")?.items ?? []).find((i) => i.url === url);
        const { ready, command } = kind.toast;
        const title = item ? `${ready}: #${item.number} ${item.title}` : `${ready}: ${url}`;
        notify({ title, body: item?.repo ?? "", level: "success", action: { name: `prs.${command}-${tokenOf(url)}` } });
      }
      this.scanning = false;
      this.dock();
      cx.notify();
    });
  }

  openReview(item) {
    if (item) openOverlay({ ...DIALOG, props: { review: item.url, under: this.overlay, ...(this.demo ? { demo: true } : {}) } });
  }

  // Starts the run `name` of STARTS on `item` in its worktree. `ok` holds the confirmations already given with a
  // second key; `redo` is how many drafts or decisions a re-run sets aside or carries over (asked for from its dialog).
  startRun(name, item, cx, ok = {}, redo = 0) {
    if (!item || this.busy) return;
    if (this.demo) return (this.note = "Demo rows start nothing");
    const repo = checkoutOf(item);
    if (!repo) return (this.note = `No local checkout of ${item.repo} in config.js`);
    const { letter, again, starts } = STARTS[name];
    const run = RUNS[name];
    const ask = (kind, say) => { this.confirm = { kind, url: item.url, item, ok: { ...ok, [kind]: true }, redo, say: confirmLine(say, `${shift()}${letter} again ${again[kind] ?? starts}`) }; };
    const entry = run.entry(this, item.url);
    const { readOnly, command } = run.kind.settings();
    const cli = cliOf(command);
    const next = startOf(name, { entry, ok, redo, number: item.number, now: Date.now(), readOnly, cli, limits: shared("limits.data")?.[cli] });
    if (next.stop) return this.stopRun(name, item, entry, cx);
    if (next.ask) return ask(next.ask, next.say);
    this.busy = { id: `${name} ${item.url}`, says: `Preparing #${item.number}…` };
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const worktree = await worktreeFor(repo, item);
        const { head, patch } = await pullOf(item.url);
        if (run.capped && !fitsRead(patch)) throw new Error(`Its diff is over 1 MiB, more than the ${name} dialog can read`);
        // From the list, follow the run in its dialog; a dialog follows its own re-run.
        if (await run.launch(this, { item, worktree, head, patch, ok, ask }) && !this.review) run.open(this, item);
      } catch (e) {
        notify({ title: `${run.what} for #${item.number} did not start`, body: String(e?.message ?? e), level: "error" });
      }
      this.busy = null;
      cx.notify();
    });
  }

  // Launches an agent review, first moving a reused worktree to the head when `catchUp` can; otherwise it asks.
  async launchReview({ item, worktree, head, patch, ok, ask }) {
    const at = await headOf(worktree);
    if (at !== head && !ok["review-tree"]) {
      const beside = this.runningEntries().some((r) => r?.status === "running" && r.worktree === worktree);
      const left = await catchUp(gitIn(worktree), { head, beside, pr: item });
      if (left) {
        ask("review-tree", `The worktree is at ${String(at).slice(0, 7)}, the pull request at ${head.slice(0, 7)}: ${left}`);
        return false;
      }
      notify({ title: `Moved the worktree to ${head.slice(0, 7)}`, level: "info" });
    }
    await this.launchRun(KINDS.review, item, worktree, head, { "diff.patch": patch });
    return true;
  }

  // Launches a QA run, unless the worktree is not at the pull request's head and that was not confirmed. A QA run
  // starts on a dirty worktree and beside a review or a triage, never beside a fix run (`runningBeside`); `at` records the worktree's commit at the start.
  async launchQa({ item, worktree, head, patch, ok, ask }) {
    const beside = runningBeside({ kind: "qa", worktree, runs: this.runningEntries() });
    if (beside) {
      this.note = beside;
      return false;
    }
    const at = await headOf(worktree);
    if (at !== head && !ok["qa-tree"]) {
      ask("qa-tree", `The worktree is at ${String(at).slice(0, 7)}, the pull request at ${head.slice(0, 7)}`);
      return false;
    }
    await this.launchRun(KINDS.qa, item, worktree, head, { "diff.patch": patch }, { at });
    return true;
  }

  // Launches a triage of the comments others left, unless the worktree is blocked or nothing is left to address.
  async launchTriage({ item, worktree, head, patch }) {
    const state = await worktreeState(worktree);
    const blocked = blockedOf({ kind: "triage", rebasing: state.rebasing, detached: state.detached, dirty: state.dirty, at: state.head, head, worktree, runs: this.runningEntries(), number: item.number });
    if (blocked) {
      this.note = blocked;
      return false;
    }
    const raw = await addressInput(item.url);
    const me = shared("prs.data")?.me ?? "";
    const after = handledOf(this.addressEntryOf(item.url), this.answersOf(item.url));
    const comments = commentsOf(raw, me, after);
    if (!comments.length) {
      this.note = `Nothing to address on #${item.number}`;
      return false;
    }
    await this.launchRun(KINDS.triage, item, worktree, head, { "diff.patch": patch, "comments.json": JSON.stringify(comments, null, 2) }, { asked: comments.length, after, latest: latestOf(raw, me) });
    return true;
  }

  // Writes the run's folder with its `inputs` (`{ <file name>: text }`), starts the agent on it and records the run
  // as running. The prompt knows each input file as `{<name without extension>}`, its path. The schema is written
  // beside them for CLIs that take it as a file (`{schemaFile}`); `{prompt}` is for a CLI that ignores stdin.
  async launchRun(kind, item, worktree, head, inputs, entryExtra = {}) {
    const schema = JSON.stringify(JSON.parse(await readTextFile(`${appHome()}/mods/prs/${kind.schema}`)));
    const { prompt: asked, command, reads } = kind.settings();
    const started = Date.now();
    const run = String(started);
    const dir = `${home()}/.local/state/sheep-it/prs/${kind.folder}/${tokenOf(item.url)}/${run}`;
    const out = `${dir}/out.json`;
    const schemaFile = `${dir}/schema.json`;
    const files = Object.fromEntries(Object.keys(inputs).map((name) => [name.replace(/\.[^.]*$/, ""), `${dir}/${name}`]));
    const prompt = fill(asked, { url: item.url, head, out, schemaFile, ...files });
    const argv = command.map((a) => fill(a, { schema, schemaFile, url: item.url, out, prompt }));
    const pid = await launch({ dir, worktree, prompt, inputs: { ...inputs, "schema.json": schema }, meta: { url: item.url, head, worktree, started, argv, reads }, argv });
    this.track(kind.key, { [item.url]: { kind: kind.name, run, dir, worktree, head, started, pid, status: "running", ...entryExtra } });
  }

  // Kills a running run (a hung agent, or a pid another process took after a reboot) and records it as failed in
  // its index. `name` is its start's in RUNS.
  stopRun(name, item, entry, cx) {
    const { what, kind: { key } } = RUNS[name];
    this.busy = { id: `${name} ${item.url}`, says: `Stopping the run on #${item.number}…` };
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        await stop(entry.pid, entry.dir);
      } catch (e) {
        this.busy = null;
        notify({ title: `${what} for #${item.number} did not stop`, body: String(e?.message ?? e), level: "error" });
        return cx.notify();
      }
      this.busy = null;
      const now = shared(key)?.[item.url];
      if (now?.status === "running" && now.run === entry.run) this.track(key, { [item.url]: { ...now, status: "failed", finished: Date.now(), reason: "stopped by you", session: null } });
      this.dock();
      cx.notify();
    });
  }

  // ⇧R, ⇧F and ⇧Q on a row: open the run `name` of RUNS when it has something to show, else start one.
  openOrStart(name, item, cx) {
    const run = RUNS[name];
    if (run.opens(this, item)) return run.open(this, item);
    this.startRun(name, item, cx);
  }

  openAddress(item) {
    if (item) openOverlay({ ...DIALOG, props: { address: item.url, under: this.overlay, ...(this.demo ? { demo: true } : {}) } });
  }

  openQa(item) {
    if (item) openOverlay({ ...DIALOG, props: { qa: item.url, under: this.overlay, ...(this.demo ? { demo: true } : {}) } });
  }

  // The runs that may block another in a worktree: every entry of the run indexes; `blockedOf` picks the ones that do.
  runningEntries() {
    return RUN_KEYS.flatMap((key) => Object.values(shared(key) ?? {}));
  }

  // Starts the fix run on the plans the person approved, in the worktree the triage ran in, at the triage's head.
  startFix(item, cx, plans) {
    const triage = this.addressEntryOf(item.url);
    if (this.busy || triage?.kind !== "triage" || triage.status !== "ready") return;
    this.busy = { id: `fix ${item.url}`, says: `Starting fixes on #${item.number}…` };
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const state = await worktreeState(triage.worktree);
        const blocked = blockedOf({ kind: "fix", rebasing: state.rebasing, detached: state.detached, dirty: state.dirty, at: state.head, head: triage.head, worktree: triage.worktree, runs: this.runningEntries(), number: item.number });
        if (blocked) this.note = blocked;
        else await this.launchRun(KINDS.fix, item, triage.worktree, triage.head, { "plans.json": JSON.stringify({ plans }, null, 2) }, { triage, asked: plans.length });
      } catch (e) {
        notify({ title: `Address review for #${item.number} did not start`, body: String(e?.message ?? e), level: "error" });
      }
      this.busy = null;
      cx.notify();
    });
  }

  done() {
    if (this.overlay) closeOverlay(this.overlay);
  }

  // A tab opened from a run's dialog shows only once the list it was opened over (`under`) closes too.
  leave() {
    if (this.under) closeOverlay(this.under);
    this.done();
  }

  again(cx) {
    this.copied = null;
    this.details = afterRefresh(this.details);
    this.refresh(cx, true);
  }

  copy(cx) {
    const p = problemsOf(this.data()?.errors ?? [], "r", SOURCES).find((p) => p.command);
    if (!p) return false;
    cx.write_to_clipboard(p.command);
    this.copied = p.command;
    this.note = `Copied ${p.command}`;
    return true;
  }

  close() {
    if (this.review) return this.review.close();
    this.leaveReply({ focus: false });
    if (this.badge || this.demo) return;
    setShared("prs.opened", Date.now());
    this.dock();
  }

  worktree(item, cx, then) {
    if (this.demo) return (this.note = "Demo rows open nothing");
    const repo = checkoutOf(item);
    if (!repo) return cx.open_url(item.url);
    this.busy = { says: `Opening #${item.number}…` };
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const path = await worktreeFor(repo, item);
        this.busy = null;
        this.done();
        then(path, `#${item.number} ${item.branch.split("/").pop()}`);
      } catch (e) {
        this.busy = null;
        notify({ title: `Worktree for #${item.number} failed`, body: String(e?.message ?? e), level: "error" });
      }
      cx.notify();
    });
  }

  go(item, cx) {
    if (!item || this.busy) return;
    this.worktree(item, cx, (path, name) => {
      const space = spaceAt(path, spaces(), panes());
      if (space) run("space.select", { id: space.id });
      else run("space.new", { folder: path, name });
    });
  }

  handoff(item, cx) {
    if (!item || this.busy) return;
    const what = handoffOf(item);
    if (!what) return (this.note = "Nothing to hand off on this pull request");
    if (!checkoutOf(item)) return (this.note = `No local checkout of ${item.repo} in config.js`);
    const task = config.tasks[what[0]].replaceAll("{url}", item.url);
    this.worktree(item, cx, (path, name) => {
      const space = spaceAt(path, spaces(), panes());
      if (!space) return run("space.new", { folder: path, name, argv: config.agent, task });
      run("tab.new", { space: space.id, folder: path, argv: config.agent, task });
      run("space.select", { id: space.id });
    });
  }

  // No `space`, so the tab opens in the shown one: a diff needs no checkout.
  diff(item) {
    if (!item) return;
    if (this.demo) return (this.note = "Demo rows open no diff");
    run("tab.new", { name: `#${item.number} diff`, argv: showing(diffOf(item).source, config.diff) });
    this.done();
  }

  // Not before `ready`: the first draw can still belong to the menu that opened the dialog, and its timer goes with the menu.
  want(row, cx) {
    if (!this.ready || !row || this.demo || !due(this.details[row.id], row.item) || this.asked === row.id) return;
    this.asked = row.id;
    cx.timer.after(200, (cx) => {
      if (this.asked !== row.id) return;
      this.asked = null;
      if (this.current()?.id !== row.id) return;
      const stamp = stampOf(row.item);
      const old = this.details[row.id];
      this.details[row.id] = { ...old, loading: true };
      cx.notify();
      cx.spawn(async (cx) => {
        try { this.details[row.id] = { ...(await detail(row.id)), stamp }; } catch (e) { this.details[row.id] = { ...old, loading: false, error: String(e?.message ?? e), stamp }; }
        cx.notify();
      });
    });
  }

  act(label, url, action, cx, onDone = () => {}) {
    if (this.busy) return;
    if (this.demo) return (this.note = "Demo rows send nothing to GitHub");
    this.busy = { says: label };
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        await action();
        onDone();
        delete this.details[url];
        await this.look(url);
      } catch (e) {
        notify({ title: `${label.replace(/…$/, "")} failed`, body: String(e?.message ?? e), level: "error" });
      }
      this.busy = null;
      cx.notify();
    });
  }

  // The reply goes to what it was opened on, even if a refresh re-sorts the threads and comments meanwhile:
  // `{ kind: "thread", url, key, threadId }` or `{ kind: "comment", url, key, subject }`, `subject` the pull request's node id.
  // A reply left unsent under that key comes back; else the box opens on `prefill` (a comment's quote), cursor at the end.
  openBox(target, prefill = "") {
    this.replyTo = { ...target, prefill };
    this.replying = TextareaState.new({ placeholder: "Reply…", rows: 4 });
    this.replying.set_auto_grow(4, 16);
    const text = this.unsent[target.key] ?? prefill;
    this.replying.set_value(text);
    this.replying.set_selected_range({ start: text.length, end: text.length });
    this.replying.on("submit", (e, cx) => { if (e?.secondary) this.send(cx); });
    this.replying.focus();
  }

  // A quote reply is kept under `<url>|<comment id>`, the key `foldKeys` gives the same comment.
  openQuote(url, spot, subject) {
    this.openBox({ kind: "comment", url, key: `${url}|${spot.id}`, subject }, quoteReplyOf(spot.comment));
  }

  // Text the person wrote: not blank, and not the quote the box opened on.
  typed() {
    const text = this.replying.value();
    return Boolean(text.trim()) && text !== this.replyTo.prefill;
  }

  closeReply(focus = true) {
    this.replying?.release();
    this.replying = null;
    this.replyTo = null;
    this.discarding = false;
    if (focus) this.handle.focus();
  }

  // Every way out of a reply but sending it or a discard: its text waits unsent under its key, for c to open again.
  // Returns whether there was text to keep.
  leaveReply({ focus = true } = {}) {
    if (!this.replying) return false;
    const kept = this.typed();
    if (kept) this.unsent[this.replyTo.key] = this.replying.value();
    else delete this.unsent[this.replyTo.key];
    this.closeReply(focus);
    return kept;
  }

  // esc: an empty reply or an untouched quote closes at once, one with text asks once more.
  cancelReply() {
    if (!this.discarding && this.typed()) return (this.discarding = true);
    delete this.unsent[this.replyTo.key];
    this.closeReply();
  }

  send(cx) {
    const to = this.replyTo;
    if (!this.replying || !to || this.busy) return;
    if (this.current()?.id !== to.url) return (this.note = "That pull request left the list: the reply was not sent");
    const body = this.replying.value();
    if (!body.trim()) return (this.note = "An empty reply is not sent");
    const sent = () => { delete this.unsent[to.key]; this.closeReply(); };
    if (to.kind === "thread") return this.act("Replying…", to.url, () => reply(to.threadId, body), cx, sent);
    if (!answered(body)) return (this.note = "Write a reply under the quote");
    this.act("Commenting…", to.url, () => commentOn(to.subject, body), cx, sent);
  }

  confirmed(c, cx) {
    const start = c.kind.split("-")[0];
    if (Object.hasOwn(STARTS, start)) return this.startRun(start, c.item, cx, c.ok, c.redo);
    const item = this.current()?.item;
    if (!item || item.url !== c.url) return;
    if (c.kind === "resolve") this.act("Resolving…", c.url, () => resolve(c.thread), cx);
    else if (c.kind === "approve") this.act(`Approving #${item.number}…`, c.url, () => approve(c.url), cx);
    else if (c.kind === "merge") this.act(`Merging #${item.number}…`, c.url, () => merge(c.url, methodOf(item)), cx);
  }

  canApprove(item) {
    return Boolean(item) && !item.mine;
  }

  canMerge(item) {
    return Boolean(item) && item.mine && item.reasons.includes("ready") && Boolean(methodOf(item));
  }

  replyKey(e, cx) {
    this.note = null;
    if (e.keystroke === "escape") this.cancelReply();
    else if (e.keystroke === "cmd-enter" || e.keystroke === "ctrl-enter") this.send(cx);
    else {
      this.discarding = false;
      return cx.notify();
    }
    cx.stop_propagation();
    cx.notify();
  }

  clear() {
    this.input.set_value("");
    this.filter = "";
    this.input.blur();
    this.handle.focus();
  }

  filterKey(e, cx, move) {
    const k = e.keystroke;
    if (k === "escape") this.clear();
    else if (k === "down") move(1);
    else if (k === "up") move(-1);
    else return;
    cx.stop_propagation();
    cx.notify();
  }

  key(e, cx, move) {
    if (this.replying) return this.replyKey(e, cx);
    if (this.filtering) return this.filterKey(e, cx, move);
    this.note = null;
    const k = e.keystroke;
    const item = this.current()?.item;
    const d = item && this.detailOf(item.url);
    const spot = item ? spotAt(d, this.spot) : null;
    const thread = spot?.kind === "thread" ? spot.thread : null;
    if (this.confirm) {
      const c = this.confirm;
      this.confirm = null;
      const start = STARTS[c.kind.split("-")[0]];
      const run = Boolean(start);
      const again = start ? shifted(e, start.letter.toLowerCase()) : c.kind === "resolve" && k === "x";
      if (again || (k === "enter" && !run)) this.confirmed(c, cx);
      if (again || k === "enter" || k === "x" || k === "escape") {
        cx.stop_propagation();
        return cx.notify();
      }
    }
    if (this.checks.key(e, cx, item)) return;
    if (k === "escape") {
      if (!this.filter) return this.done();
      this.clear();
      cx.stop_propagation();
      return cx.notify();
    }
    if (this.toggleKeys(e, cx)) return;
    if (this.alone && ((this.zone !== "comments" && k === "x") || shifted(e, "x") || k === "n" || k === "/")) return;
    if (k === "l" || k === "right") { this.checks.close(); if (spotsCount(d)) { this.zone = "comments"; this.threadScroll.scroll_to_item(this.scrollIndex(d, this.spot)); } }
    else if (k === "h" || k === "left") this.zone = "list";
    else if (this.zone === "comments" && (k === "down" || k === "j" || k === "up" || k === "k")) {
      const n = spotsCount(d);
      this.spot = n ? (this.spot + (k === "down" || k === "j" ? 1 : -1) + n) % n : 0;
      this.threadScroll.scroll_to_item(this.scrollIndex(d, this.spot));
    } else if (k === "down" || k === "j") move(1);
    else if (k === "up" || k === "k") move(-1);
    else if (shifted(e, "x")) this.fold();
    else if (this.zone === "comments" && k === "c") {
      if (this.busy) return;
      if (thread?.canReply) this.openBox({ kind: "thread", url: item.url, key: thread.id, threadId: thread.id });
      else if (spot?.kind === "comment") this.openQuote(item.url, spot, d.id);
    }
    else if (this.zone === "comments" && k === "x") { if (thread?.canResolve && !thread.resolved && !this.busy) this.confirm = { kind: "resolve", url: item.url, thread: thread.id }; }
    else if (k === "x") this.archive(item);
    else if (k === "o") { if (item) cx.open_url(item.url); }
    else if (shifted(e, "o")) { const dep = item && this.detailOf(item.url)?.deployment; if (dep) cx.open_url(dep.url); }
    else if (k === "u") { if (!item) return; cx.write_to_clipboard(item.url); this.note = `Copied ${item.url}`; }
    else if (k === "enter") this.go(item, cx);
    else if (k === "a") this.handoff(item, cx);
    else if (k === "d") this.diff(item);
    else if (shifted(e, "r")) this.openOrStart("review", item, cx);
    else if (shifted(e, "f")) { if (canAddress(item, this.addressEntryOf(item?.url)) && (this.demo || checkoutOf(item))) this.openOrStart("address", item, cx); }
    else if (shifted(e, "q")) { if (item && (this.demo || checkoutOf(item))) this.openOrStart("qa", item, cx); }
    else if (k === "r") this.again(cx);
    else if (shifted(e, "a")) { if (this.canApprove(item) && !this.busy) this.confirm = { kind: "approve", url: item.url }; }
    else if (shifted(e, "m")) { if (this.canMerge(item) && !this.busy) this.confirm = { kind: "merge", url: item.url }; }
    else if (k === "f") this.checks.open(item);
    else if (k === "z") {
      const keys = item ? this.foldKeys(item.url) : [];
      if (!keys.length || this.checks.shown(item)) return;
      this.expanded = toggledAll(this.expanded, keys);
    }
    else if (k === "n") {
      const items = this.rows().filter((r) => r.kind === "item" && !r.archived).map((r) => r.item);
      const url = nextChanged(items, item?.url ?? null, this.since);
      if (url) {
        this.select(url);
        this.scroll.scroll_to_item(this.rows().findIndex((r) => r.id === url));
      }
    }
    else if (k === "y") { if (!this.copy(cx)) return; }
    else if (k === "/") this.input.focus();
    else return;
    cx.stop_propagation();
    cx.notify();
  }

  select(url) {
    this.sel = url;
    this.checks.close();
    this.zone = "list";
    this.spot = 0;
    this.confirm = null;
    this.copied = null;
    const kind = this.replyTo?.kind;
    if (this.leaveReply()) this.note = `Reply kept, not sent  ·  c on its ${kind} opens it again`;
  }

  archive(item) {
    if (!item) return;
    if (this.demo) return (this.note = "Demo rows cannot be archived");
    const pick = this.rows().filter((r) => r.kind === "item");
    const at = pick.findIndex((r) => r.id === item.url);
    const was = archivedNow(item, this.marks());
    setShared("prs.archived", toggled(this.marks(), this.data()?.items ?? [], item.url, Date.now()));
    this.select((pick[at + 1] ?? pick[at - 1])?.id ?? null);
    this.note = was ? `#${item.number} is listed again` : `Archived #${item.number}. It comes back when something changes  ·  ${shift()}X shows archived`;
  }

  fold() {
    this.showArchived = !this.showArchived;
  }

  row(r, t, on, first = false, numberW = 32) {
    // Three levels, each on its own edge: a group heading at the row's edge with room above it, a project line on the
    // numbers' edge with a little room above it after another project's rows, then the rows.
    if (r.kind === "head") {
      return h_flex().id(r.id).h(first ? 26 : 38).flex_none().px(12).pt(first ? 6 : 18).gap(6).items_center().text_size(11).font_semibold().text_color(t.dim)
        .child(div().text_color(t.muted).child(r.title)).child(div().text_color(t.dim).child(String(r.count)))
        .when(r.changed > 0, (el) => el.child(div().text_color(t.accent).tooltip("Changed since you last opened this list").child(`${r.changed} changed`)))
        .when(Boolean(r.fold), (el) => el.child(this.quiet(div().id("prs-fold"), t).tooltip("Archived pull requests stay here until something changes on them")
          .on_click((_e, cx) => { this.fold(); cx.notify(); }).child(r.fold ?? "")));
    }
    if (r.kind === "project") {
      return h_flex().id(r.id).h(r.lead ? 22 : 30).flex_none().pt(r.lead ? 0 : 8).pl(26).pr(12).items_center().text_size(11).text_color(t.dim).child(r.name);
    }
    const i = r.item;
    const [label, color] = REASONS[i.reasons[0]] ?? [i.reasons[0], "dim"];
    const marked = !r.archived && changedSince(i, this.since);
    const address = this.addressEntryOf(i.url);
    const agent = address ? addressStatusOf(address, this.answersOf(i.url), Date.now(), i.heard) : statusOf(this.entryOf(i.url), Date.now());
    const qa = qaStatusOf(this.qaEntryOf(i.url), Date.now());
    return h_flex().id(`row-${r.id}`).h(26).flex_none().mx(4).px(8).gap(8).items_center().rounded(7).cursor_pointer()
      .when(on, (el) => el.bg(t.selected))
      .when(!on, (el) => el.hover((s) => s.bg(t.hover)))
      .on_click((e, cx) => {
        if (this.sel === r.id || e.click_count === 2) return this.go(i, cx);
        this.select(r.id);
        cx.notify();
      })
      .when(marked, (el) => el.tooltip(whatChanged(i, (r) => REASONS[r]?.[0] ?? r)))
      .when(Boolean(r.archived), (el) => el.tooltip("Archived: hidden until something changes"))
      .child(div().w(6).flex_none().when(marked, (el) => el.child(div().size(6).rounded_full().bg(t.accent))))
      .child(div().flex_none().min_w(numberW).whitespace_nowrap().text_color(i.draft || r.archived ? t.dim : t.muted).child(`#${i.number}`))
      .child(h_flex().flex_1().min_w(0).gap(4).items_center()
        .child(div().flex_none().text_color(t.dim).child(`${i.repo.split("/").pop()} ·`))
        .child(div().flex_1().min_w(0).truncate().text_color(r.archived ? t.dim : marked || on ? t.foreground : t.muted).child(i.title)))
      .when(!i.mine, (el) => el.child(div().flex_none().text_size(11).text_color(t.dim).child(`by ${i.author}`)))
      .when(Boolean(agent), (el) => el.child(h_flex().id(`agent-${r.id}`).flex_none().gap(3).items_center().text_size(11).text_color(t[agent.color]).tooltip(agent.tip)
        .child(this.glyph(agent, 10, t)).when(Boolean(agent.count), (el) => el.child(agent.count ?? ""))))
      .when(Boolean(qa), (el) => el.child(h_flex().id(`qa-${r.id}`).flex_none().gap(3).items_center().text_size(11).text_color(t[qa.color]).tooltip(qa.tip)
        .child(div().text_color(t.dim).child("QA")).child(this.glyph(qa, 10, t)).when(Boolean(qa.count), (el) => el.child(qa.count ?? ""))))
      .child(div().flex_none().text_size(11).text_color(r.archived ? t.dim : t[color]).child(label))
      .when(i.group === "waiting", (el) => el.child(div().flex_none().w(26).text_right().text_size(11).text_color(t.dim).child(ageOf(i.updatedAt))));
  }

  // A run's state as an icon: a spinner while it runs, a pen when ready, `compare` when fixes are ready to check,
  // `!` when failed, a check once posted, and a QA run's worst result as its mark.
  glyph(s, size, t) {
    if (s.glyph === "mark") return div().flex_none().text_color(t[s.color]).child(s.mark);
    if (s.glyph === "alert") return div().flex_none().text_color(t[s.color]).child("!");
    const icon = { spinner: "spinner", pen: "square-pen", check: "circle-check", compare: "git-compare" }[s.glyph];
    return svg(`mods/prs/${icon}.svg`).size(size).flex_none().text_color(s.glyph === "spinner" ? t.working : t[s.color])
      .when(s.glyph === "spinner", (el) => el.spin(900));
  }

  // The right pane's line about a run, with what to do next: `name` is the run in RUNS its action opens or starts,
  // drawn as the pane's one solid button when `primary`.
  agentLine(item, s, t, name, primary) {
    const [what, ...rest] = s.line.split(" · ");
    return h_flex().flex_none().gap(6).items_center().px(10).py(7).rounded(7).bg(t.raised).text_size(11.5).text_color(t.dim)
      .child(this.glyph(s, 12, t))
      .child(div().flex_none().text_color(s.glyph === "alert" ? t.ansi1 : t.foreground).child(what))
      .child(div().flex_1().min_w(0).truncate().child(rest.length ? `· ${rest.join(" · ")}` : ""))
      .when(Boolean(s.action), (el) => el.child(this.button(`${name}-action-${item.url}`, s.action ?? "", t, (cx) => this.openOrStart(name, item, cx), primary, RUNS[name].opens(this, item) ? null : `${name} ${item.url}`)));
  }

  mono(el) {
    const family = settings().font_family;
    return typeof family === "string" && family ? el.font_family(family) : el;
  }

  avatar(who, t) {
    return h_flex().size(20).flex_none().rounded_full().items_center().justify_center().bg(t.raised).border_1().border_color(t.border)
      .text_size(10).font_semibold().text_color(t.muted).child((who || "?")[0].toUpperCase());
  }

  byline(who, what, at, t, bot = false, mark = null) {
    return h_flex().gap(8).items_center().child(this.avatar(who, t))
      .child(div().text_size(12).font_semibold().text_color(t.foreground).child(who || "ghost"))
      .when(bot, (el) => el.child(this.tag("bot", t.dim)))
      .child(h_flex().gap(4).items_center()
        .when(Boolean(mark), (el) => el.child(div().flex_none().text_size(11).text_color(t[mark[1]]).child(mark[0])))
        .child(div().text_size(11).text_color(t.dim).child(at ? `${what} ${ago(at)}` : what)));
  }

  tag(label, color) {
    return div().flex_none().px(8).rounded_full().border_1().border_color(color).text_size(10.5).text_color(color).child(label);
  }

  plain(id, text, color) {
    return TextView.html(id, `<span>${html(text)}</span>`).selectable(true).text_color(color);
  }

  copyable(el, id, text) {
    return el.id(id).cursor_pointer().tooltip(`Copy ${text}`).accessibility_label(`Copy ${text}`)
      .on_click((_e, cx) => { cx.write_to_clipboard(text); this.note = `Copied ${text}`; cx.notify(); });
  }

  // `at`: true marks the line a finding or pointer points at with a bar on its left edge; false keeps the bar's room.
  codeRow(row, lang, t, at = null) {
    const number = (n) => div().w(34).flex_none().text_right().text_color(t.dim).child(n === null ? "" : String(n));
    const sign = row.kind === "+" ? t.ansi2 : row.kind === "-" ? t.ansi1 : t.dim;
    return h_flex().w_full().h(20).flex_none().items_center()
      .when(at !== null, (el) => el.border_l(2).border_color(at ? t.accent : t.background))
      .when(row.kind === "+", (el) => el.bg(t.ansi2 + "18")).when(row.kind === "-", (el) => el.bg(t.ansi1 + "18"))
      .child(number(row.old)).child(number(row.new))
      .child(div().w(22).flex_none().text_center().text_color(sign).child(row.kind === " " ? "" : row.kind))
      .child(h_flex().flex_1().min_w(0).overflow_hidden().text_color(t.foreground)
        .children(this.code(row.text, lang, t)));
  }

  code(text, lang, t) {
    return tokens(text, lang).map((tk) => div().flex_none().whitespace_nowrap()
      .when(Boolean(tk.kind), (el) => el.text_color(t[SYNTAX[tk.kind]])).child(hard(tk.text)));
  }

  prose(id, markdown, t, lang = null) {
    return v_flex().gap(8).children(segments(markdown).map((part, k) => {
      if (part.kind === "text") return TextView.markdown(`${id}-${k}`, part.text).selectable(true);
      const known = langNamed(part.info) ?? lang;
      const key = `${id}-${k}`;
      return v_flex().flex_none().rounded(6).overflow_hidden().bg(t.background).border_1().border_color(t.border)
        .child(h_flex().h(22).flex_none().px(12).items_center().justify_between().border_b(1).border_color(t.border).text_size(11)
          .child(this.mono(div().text_color(t.dim)).child(part.info.split(/\s+/)[0]))
          .child(this.quiet(div().id(`${key}-copy`), t).tooltip("Copy this code").accessibility_label("Copy this code")
            .on_click((_e, cx) => { cx.write_to_clipboard(part.lines.join("\n")); this.copied = key; cx.notify(); })
            .child(this.copied === key ? "Copied" : "Copy")))
        .child(this.mono(v_flex().id(key).flex_none().px(12).py(8).overflow_x_scrollbar().text_size(11.5).text_color(t.foreground))
          .children(part.lines.map((line) => h_flex().h(20).flex_none().items_center().children(this.code(line, known, t)))));
    }));
  }

  card(th, n, url, t) {
    const on = this.zone === "comments" && n === this.spot;
    const foot = this.replying && this.replyTo?.key === th.id ? this.replyBox(t) : null;
    const open = on || Boolean(foot) || (!th.resolved && !th.outdated);
    const hint = !foot && this.unsent[th.id] ? "✎ Unsent reply" : null;
    return this.threadCard(t, th, `${url}-${n}`, { id: `thread-${n}`, on, open, foot, hint });
  }

  replyBox(t) {
    return div().flex_none().m(10).rounded(6).border_1().border_color(t.input).bg(t.background).p(6).child(Textarea.new(this.replying));
  }

  // A review thread as a card: its path, the hunk it sits on and every message. Drawn by the list and the address dialog.
  // `on` gives it the accent border, `open` false folds it to its header, `at` marks that line of the hunk,
  // `hint` sits on the header's right in the interface font, and `foot` goes at the bottom, inside the card.
  threadCard(t, th, key, { id = `thread-${key}`, on = false, open = true, at = null, hint = null, foot = null } = {}) {
    const rows = open ? hunkRows(th.hunk, HUNK_LINES) : [];
    const lang = langOf(th.path);
    const bar = () => h_flex().h(30).flex_none().px(10).gap(8).items_center().bg(t.raised).text_size(11.5).text_color(t.muted);
    const named = (el) => el
      .child(div().flex_1().min_w(0).truncate().child(this.plain(`sel-path-${key}`, `${th.path}${th.line ? `:${th.line}` : ""}`, t.muted)))
      .when(!open, (el) => el.child(div().flex_none().text_color(t.dim).child(`${th.comments.length} ${th.comments.length === 1 ? "comment" : "comments"}`)))
      .when(Boolean(th.resolved), (el) => el.child(this.tag("Resolved", t.ansi2)))
      .when(Boolean(th.outdated && !th.resolved), (el) => el.child(this.tag("Outdated", t.dim)));
    const head = hint
      ? bar().child(named(this.mono(h_flex().flex_1().min_w(0).gap(8).items_center()))).child(div().flex_none().text_color(t.dim).child(hint))
      : named(this.mono(bar()));
    return v_flex().id(id).flex_none().rounded(8).border_1().border_color(on ? t.accent : t.border).overflow_hidden()
      .child(head)
      .when(rows.length > 0, (el) => el.child(this.mono(v_flex().flex_none().py(2).border_t(1).border_color(t.border).bg(t.background).text_size(11.5))
        .children(rows.map((row) => this.codeRow(row, lang, t, at === null ? null : row.new === at)))))
      .when(open, (el) => el.children(th.comments.map((c, m) => v_flex().flex_none().px(10).py(8).gap(4).border_t(1).border_color(t.border)
        .child(this.byline(c.author, "commented", c.at, t, Boolean(c.bot)))
        .child(div().pl(28).child(this.prose(`md-${key}-${m}`, c.body ?? "", t, lang))))))
      .when(Boolean(foot), (el) => el.child(foot));
  }

  // `on`, `hint` and `foot` as in `threadCard`; `hint` sits left of a folded box's `Expand N lines`.
  box(id, who, what, at, body, t, { mark = null, bot = false, fold = null, on = false, hint = null, foot = null } = {}) {
    const shut = Boolean(fold) && !fold.open;
    const label = fold?.open ? "Collapse this comment" : "Expand this comment";
    const header = h_flex().h(32).flex_none().px(10).items_center().bg(t.raised).when(!shut, (el) => el.border_b(1).border_color(t.border));
    const hinted = (el) => el.when(Boolean(hint), (el) => el.child(div().flex_none().text_size(11.5).text_color(t.dim).child(hint)));
    return v_flex().flex_none().rounded(8).border_1().border_color(on ? t.accent : t.border).overflow_hidden()
      .child(fold
        ? hinted(header.id(`fold-${id}`).gap(10).cursor_pointer().hover((s) => s.bg(t.hover)).tooltip(label).accessibility_label(label)
          .on_click((_e, cx) => { fold.toggle(); cx.notify(); })
          .child(div().flex_none().child(this.byline(who, what, at, t, bot, mark)))
          .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.muted).child(fold.open ? "" : fold.gist)))
          .child(this.quiet(div().flex_none().text_size(11), t).child(fold.open ? "Collapse" : `Expand ${fold.lines} lines`))
        : hinted(header.child(this.byline(who, what, at, t, bot, mark)).when(Boolean(hint), (el) => el.child(div().flex_1()))))
      .when(!shut, (el) => el.child(div().px(12).py(10).child(this.prose(id, body, t))))
      .when(Boolean(foot), (el) => el.child(foot));
  }

  // The header of the agent review and address review dialogs: what the dialog is, the pull request, and `by` on the right.
  // `steps`, when given, sits between the pull request and `by`.
  dialogHead(t, title, item, by, steps = null) {
    return h_flex().flex_none().px(14).py(10).gap(12).items_center().border_b(1).border_color(t.border)
      .child(image("mods/prs/sheep.png").size(28).flex_none())
      .child(div().flex_none().text_size(TITLE).font_semibold().text_color(t.foreground).child(title))
      .child(h_flex().flex_1().min_w(0).gap(8).items_center().text_size(TITLE)
        .child(div().flex_none().text_color(t.muted).child(`#${item.number}`))
        .child(div().min_w(0).truncate().text_color(t.muted).child(item.title ? `${item.repo.split("/").pop()} · ${item.title}` : item.repo)))
      .when(Boolean(steps), (el) => el.child(steps))
      .child(div().flex_none().text_size(11).text_color(t.dim).child(by));
  }

  // A dialog's footer: what it says (`{ text, warn }`, warn drawn as a question), else its keys, most needed first, with
  // `?` and esc pinned right. A key that does not fit wraps onto the hidden second line, so it drops whole; `?` shows all.
  keyFooter(t, said, keys, esc = this.alone ? "close" : "back") {
    const all = !said && this.allKeys;
    const hint = ([k, label]) => h_flex().h(28).flex_none().gap(5).items_center().child(div().text_color(t.muted).child(k)).child(label);
    return h_flex().flex_none().px(14).border_t(1).border_color(t.border).text_size(11)
      .when(!all, (el) => el.h(28).items_center())
      .text_color(this.busy ? t.working : this.confirm || said?.warn ? t.ansi3 : t.dim)
      .child(said ? said.text : h_flex().flex_1().min_w(0).gap(14).items_start()
        .child(h_flex().flex_1().min_w(0).flex_wrap().content_start().gap_x(14).when(!all, (el) => el.h(28).overflow_hidden()).children(keys.map(hint)))
        .child(h_flex().flex_none().gap(14).child(hint(["?", all ? "fewer keys" : "all keys"])).child(hint(["esc", esc]))));
  }

  // `?` lays every key hint out in the footer, and folds them back.
  toggleKeys(e, cx) {
    if (e.key_char !== "?") return false;
    this.allKeys = !this.allKeys;
    cx.stop_propagation();
    cx.notify();
    return true;
  }

  // A dialog's title, at Herdr's dialog title size.
  heading(text, t) {
    return div().flex_none().text_size(TITLE).font_semibold().text_color(t.foreground).child(text);
  }

  // The primary action of a pane in solid, or a secondary one in the raised fill, as work draws its buttons.
  // `slow` is the action's id in `busy`, for one that waits its turn; without it the button always works.
  button(id, label, t, action, primary = false, slow = null) {
    const b = buttonOf(slow && this.busy, slow, label);
    const solid = primary && b.state !== "working";
    return div().id(id).h(26).px(10).gap(6).flex().flex_none().items_center().rounded(6).text_size(12)
      .bg(solid ? t.solid : t.raised).text_color(solid ? t.solid_foreground : t.foreground)
      .when(b.state === "ready", (el) => el.cursor_pointer().hover((s) => s.opacity(0.8)).on_click((_e, cx) => { action(cx); cx.notify(); }))
      .when(b.state === "blocked", (el) => el.opacity(0.5))
      .when(b.state === "working", (el) => el.child(this.spinner(t)))
      .child(b.label);
  }

  // The one solid button of a run's dialog, which starts what `slow` names. `look` is "ready", "asking" (its second
  // press is due) or "refused"; `hint` is drawn beside it.
  bigButton(id, label, hint, look, t, slow, action) {
    const b = buttonOf(this.busy, slow, label);
    const live = b.state === "ready" && look !== "refused";
    const quiet = b.state === "working" || look === "refused";
    return h_flex().flex_none().gap(10).items_center().pt(4)
      .child(h_flex().id(id).flex_none().h(32).px(14).gap(8).items_center().rounded(7).font_semibold()
        .bg(quiet ? t.raised : look === "asking" ? t.ansi3 : t.solid)
        .text_color(b.state === "working" ? t.foreground : quiet ? t.dim : t.solid_foreground)
        .when(live, (el) => el.cursor_pointer().on_click((_e, cx) => { action(cx); cx.notify(); }))
        .when(b.state === "blocked", (el) => el.opacity(0.5))
        .when(b.state === "working", (el) => el.child(this.spinner(t)))
        .child(b.label))
      .when(b.state === "ready", (el) => el.child(div().text_size(11.5).text_color(t.dim).child(hint)));
  }

  // An action drawn as accent text that waits its turn, as a banner's Re-run.
  slowLink(id, label, t, slow, action) {
    const b = buttonOf(this.busy, slow, label);
    return h_flex().id(id).flex_none().gap(6).items_center().text_color(b.state === "ready" ? t.accent : t.dim)
      .when(b.state === "ready", (el) => el.cursor_pointer().on_click((_e, cx) => { action(cx); cx.notify(); }))
      .when(b.state === "working", (el) => el.child(this.spinner(t)))
      .child(b.label);
  }

  spinner(t) {
    return svg("mods/prs/spinner.svg").size(11).flex_none().text_color(t.working).spin(900);
  }

  // A secondary action drawn as text: muted, foreground under the pointer.
  quiet(el, t) {
    return el.cursor_pointer().text_color(t.muted).hover((s) => s.text_color(t.foreground));
  }

  // A dialog box header's Save and Cancel while its text is edited, each with its key in the dim colour beside it.
  // Cancel turns `Discard` in yellow while a discard waits for its second press.
  editActions(t, id, discarding, save, cancel) {
    const action = (key, label, hint, color, then) => h_flex().id(`${id}-${key}`).flex_none().gap(4).cursor_pointer()
      .on_click((_e, cx) => { then(); cx.notify(); })
      .child(div().text_color(color).child(label)).child(div().text_color(t.dim).child(hint));
    return [action("save", "Save", `${mac() ? "⌘" : "Ctrl+"}⏎`, t.accent, save),
      action("cancel", discarding ? "Discard" : "Cancel", "esc", discarding ? t.ansi3 : t.accent, cancel)];
  }

  // A dialog's body while its run is not ready: the glyph and title, then what is going on.
  runPane(t, glyph, title, says) {
    return v_flex().flex_1().min_h(0).p(14).gap(8).text_size(12.5)
      .child(h_flex().flex_none().gap(8).items_center().child(glyph)
        .child(this.heading(String(title ?? "").split("\n")[0].replace(/`/g, ""), t)))
      .child(div().flex_none().text_color(t.dim).child(says));
  }

  detail(row, t) {
    const pane = v_flex().flex_1().min_w(0).h_full().p(14).gap(10).when(!this.alone, (el) => el.border_l(1).border_color(t.border));
    if (!row && this.alone) return pane.child(div().text_color(t.dim).child(this.landing ? "Looking for this space’s pull request…" : "This pull request left the list."));
    if (!row && this.filter.trim()) return pane;
    if (!row && this.data()?.errors?.length) return pane;
    const hidden = !row && this.data() && !this.showArchived ? apart(this.data().items ?? [], this.marks()).archived.length : 0;
    if (!row && hidden === 1) return pane.child(div().text_color(t.dim).child(`Nothing needs you, nothing is waiting. 1 archived pull request is hidden until something changes on it: ${shift()}X shows it.`));
    if (!row && hidden > 1) return pane.child(div().text_color(t.dim).child(`Nothing needs you, nothing is waiting. ${hidden} archived pull requests are hidden until something changes on them: ${shift()}X shows them.`));
    if (!row) return pane.child(div().text_color(t.dim).child(this.data() ? "Nothing needs you, nothing is waiting." : "Loading…"));
    const i = row.item;
    const d = this.detailOf(i.url) ?? {};
    if (this.checks.shown(i)) return pane.child(this.checks.render(i, t));
    const name = (id, text) => this.copyable(this.mono(div().flex_none().px(6).rounded(5).bg(t.raised).text_size(11).text_color(t.accent)).hover((s) => s.text_color(t.foreground)).child(text), id, text);
    const ids = commentIds(d.comments);
    const agent = statusOf(this.entryOf(i.url), Date.now());
    const addressed = addressStatusOf(this.addressEntryOf(i.url), this.answersOf(i.url), Date.now(), i.heard);
    const qa = qaStatusOf(this.qaEntryOf(i.url), Date.now());
    return pane
      .child(h_flex().flex_none().gap(8).items_start()
        .child(div().flex_1().min_w(0).text_size(TITLE).font_semibold().text_color(t.foreground).child(this.plain(`sel-title-${i.url}`, i.title, t.foreground)))
        .child(h_flex().flex_none().gap(12).items_center()
          .child(this.copyable(this.quiet(div().flex_none().text_size(11), t), `copy-link-${i.url}`, i.url).child("Copy link"))
          .child(this.copyable(div().flex_none().px(4).mx(-4).rounded(5).text_size(TITLE).text_color(t.dim).hover((s) => s.bg(t.hover)).child(`#${i.number}`), `copy-number-${i.url}`, `#${i.number}`))))
      .child(h_flex().flex_none().flex_wrap().gap(6).items_center().text_size(11.5).text_color(t.dim)
        .child(i.draft ? this.tag("Draft", t.dim) : this.tag("Open", t.ansi2))
        .child(div().text_color(t.muted).font_semibold().child(this.plain(`sel-author-${i.url}`, i.author, t.muted)))
        .child("wants to merge into")
        .when(Boolean(d.base), (el) => el.child(name(`copy-base-${i.url}`, d.base)).child("from"))
        .child(name(`copy-head-${i.url}`, i.branch))
        .child(h_flex().child("· ").child(this.plain(`sel-repo-${i.url}`, i.repo, t.dim)))
        .when(Boolean(d.facts), (el) => el.child(div().child(`· ${d.facts}`))))
      .child(h_flex().flex_none().flex_wrap().gap(10).items_center().text_size(11.5).text_color(t.muted)
        .children(i.reasons.map((reason) => {
          const [label, color] = REASONS[reason] ?? [reason, "dim"];
          return this.tag(label, t[color]);
        }))
        .when((d.reviews ?? []).length > 0, (el) => el.child(div().text_color(t.dim).child("Reviews")))
        .children((d.reviews ?? []).map((r) => h_flex().gap(4).child(div().text_color(t[REVIEW[r.state]?.[1] ?? "dim"]).child(REVIEW[r.state]?.[0] ?? "·")).child(r.who)))
        .when(checksShown(d.checks).length > 0, (el) => el.child(div().text_color(t.dim).child("Checks")))
        .children(checksShown(d.checks).map((c) => h_flex().gap(4)
          .when(c.key != null, (el) => el.id(`check-${i.url}-${c.key}`).cursor_pointer().px(4).mx(-4).rounded(5).hover((s) => s.bg(t.hover))
            .tooltip(`Show the check log of ${c.label}`).accessibility_label(`Show the check log of ${c.label}`)
            .on_click((_e, cx) => { this.checks.open(i, c.key); cx.notify(); }))
          .child(div().text_color(t[MARKS[c.state][1]]).child(MARKS[c.state][0])).child(c.label)))
        .when(Boolean(d.deployment), (el) => el.child(div().text_color(t.dim).child("Deployment"))
          .child(this.quiet(div().id(`deploy-${d.deployment.url}`).flex_none().px(4).mx(-4).rounded(5).hover((s) => s.bg(t.hover)), t)
            .tooltip(`Open ${d.deployment.url}`).accessibility_label(`Open ${d.deployment.url}`)
            .on_click((_e, cx) => cx.open_url(d.deployment.url))
            .child(`${d.deployment.environment.length > 24 ? `${d.deployment.environment.slice(0, 23)}…` : d.deployment.environment} ↗`))))
      .when(Boolean(agent), (el) => el.child(this.agentLine(i, agent, t, "review", true)))
      .when(Boolean(addressed), (el) => el.child(this.agentLine(i, addressed, t, "address", !agent?.action)))
      .when(Boolean(qa), (el) => el.child(this.agentLine(i, qa, t, "qa", !agent?.action && !addressed?.action)))
      .when(Boolean(row.archived), (el) => el.child(div().flex_none().text_size(11.5).text_color(t.dim).child("Archived: hidden until something changes · x lists it again")))
      .when(!row.archived && changedSince(i, this.since), (el) => el.child(h_flex().flex_none().gap(6).items_center().text_size(11.5).text_color(t.dim)
        .child(div().size(6).flex_none().rounded_full().bg(t.accent))
        .child(`${whatChanged(i, (r) => REASONS[r]?.[0] ?? r)} · ${age(i.changed.at)}`)))
      .when(Boolean(d.loading || d.error), (el) => el.child(div().flex_none().text_size(11.5).text_color(d.loading ? t.dim : t.ansi1).child(d.loading
        ? (d.facts ? "Updating…" : "Loading…")
        : this.plain(`sel-error-${i.url}`, `${d.facts ? "Could not update, showing what was loaded before" : "Could not load this pull request"}: ${String(d.error).split("\n")[0]} · r tries again`, t.ansi1))))
      .child(v_flex().id("prs-detail").flex_1().min_h(0).gap(10).overflow_y_scrollbar().track_scroll(this.threadScroll).text_size(12.5).text_color(t.foreground)
        .when(!this.commentsFirst && Boolean(d.facts), (el) => el.child(this.box(`md-${i.url}`, i.author, "opened this pull request", null, d.body?.trim() || "*No description.*", t)))
        .when(!this.commentsFirst, (el) => el.children((d.threads ?? []).map((th, n) => this.card(th, n, i.url, t))))
        .when(Boolean(commentsHeading(d)), (el) => el.child(div().flex_none().text_size(11.5).text_color(t.dim).child(commentsHeading(d))))
        .children((d.comments ?? []).map((c, m) => {
          const key = `${i.url}|${ids[m]}`;
          const fold = folds(c) ? { open: this.expanded.has(key), gist: c.gist, lines: c.lines, toggle: () => { this.expanded = toggledAll(this.expanded, [key]); } } : null;
          const on = this.zone === "comments" && spotAt(d, this.spot)?.id === ids[m];
          const foot = this.replying && this.replyTo?.key === key ? this.replyBox(t) : null;
          const hint = !foot && this.unsent[key] ? "✎ Unsent reply" : null;
          return this.box(`md-${i.url}-c-${ids[m]}`, c.author, saidOf(c), c.at, c.body ?? "", t, { mark: REVIEW[c.state] ?? null, bot: Boolean(c.bot), fold, on, hint, foot });
        })));
  }

  status(t) {
    const d = this.data();
    return h_flex().flex_none().gap(8).items_center().text_size(11).text_color(t.dim)
      .when(this.loading, (el) => el.child(svg("mods/prs/spinner.svg").size(11).flex_none().text_color(t.working).spin(900)))
      .when(Boolean(d?.at), (el) => el.child(`Updated ${age(d.at)}`));
  }

  problems(t) {
    const d = this.data();
    const list = problemsOf(d?.errors ?? [], "r", SOURCES);
    const slow = waitOf(list.map((p) => p.kind), d?.fails ?? 1, config.refreshMs) > config.refreshMs;
    const kept = d?.items?.length ? `Rows are from ${age(d.stale ?? d.at)}.` : "Nothing to show until a refresh works.";
    return v_flex().flex_none().mx(4).mt(4).px(8).py(6).gap(3).rounded(7).bg(t.raised).text_size(11.5)
      .children(list.map((p, n) => h_flex().gap(6).items_start()
        .child(div().flex_none().text_color(p.quiet ? t.ansi3 : t.ansi1).child("!"))
        .child(v_flex().flex_1().min_w(0)
          .child(div().text_color(t.foreground).child(p.text))
          .when(Boolean(p.fix), (el) => el.child(h_flex().flex_wrap().gap(8)
            .child(div().text_color(t.dim).child(p.fix ?? ""))
            .when(Boolean(p.command), (el) => el.child(div().id(`prs-copy-${n}`).cursor_pointer().text_color(t.accent)
              .on_click((_e, cx) => { this.copy(cx); cx.notify(); })
              .child(this.copied === p.command ? "Copied" : "Copy")))))
          .when(p.kind !== "other", (el) => el.child(div().id(`prs-raw-${n}`).truncate().text_color(t.dim).tooltip(p.raw).child(p.raw))))))
      .child(h_flex().flex_wrap().gap(8)
        .child(div().text_color(t.dim).child(slow ? `${kept} Checking less often until this is fixed.` : kept))
        .child(div().id("prs-again").text_color(this.loading ? t.dim : t.accent)
          .when(!this.loading, (el) => el.cursor_pointer().on_click((_e, cx) => this.again(cx)))
          .child(this.loading ? "Trying…" : "Try again")));
  }

  hints(item) {
    if (this.missing) return "esc close";
    if (this.busy) return this.busy.says;
    if (this.note) return this.note;
    if (this.sel && this.sel === this.wanted && this.data() && item?.url !== this.sel) return "That pull request is not listed: it was closed, it asks nothing of you, or its repo is not in config.js  ·  j k move  ·  esc close";
    if (this.confirm && this.confirm.url !== item?.url) this.confirm = null;
    const c = this.confirm;
    if (c?.kind === "approve") return confirmLine(`Approve #${item.number} ${item.title}?`, "⏎ confirm");
    if (c?.kind === "merge") return confirmLine(`Merge #${item.number} into ${this.detailOf(item.url)?.base ?? "its base branch"} with ${methodOf(item)}?`, "⏎ confirm");
    if (c?.kind === "resolve") return confirmLine("Resolve this thread?", "⏎ confirm", "x again");
    if (c?.say) return c.say;
    const send = `${window()?.platform === "macos" ? "⌘" : "Ctrl+"}⏎`;
    if (this.discarding) return `Discard this reply?  ·  esc again discards  ·  ${send} sends`;
    if (this.replying) return `${send} send  ·  esc discard  ·  kept if you move on`;
    if (this.filtering) return "type to filter  ·  ↑↓ move  ·  ⏎ keep  ·  esc clear";
    const spot = item && spotAt(this.detailOf(item.url), this.spot);
    const thread = spot?.kind === "thread" ? spot.thread : null;
    const folding = item && this.foldKeys(item.url).length > 0 && ["z", foldLabel(this.foldKeys(item.url).every((k) => this.expanded.has(k)))];
    if (this.zone === "comments") {
      return [thread?.canReply && ["c", "reply"], spot?.kind === "comment" && ["c", "quote reply"], thread?.canResolve && !thread.resolved && ["x", "resolve"],
        folding, ["h", this.alone ? "back" : "list"], ["j k", "move"]].filter(Boolean);
    }
    if (this.checks.shown(item)) return this.checks.hints(item);
    const handoff = item && checkoutOf(item) && handoffOf(item);
    const listed = !this.alone;
    const agent = item && this.entryOf(item.url);
    const review = opens(agent) ? "open review" : !(item && (this.demo || checkoutOf(item))) ? null
      : agent?.status === "failed" ? "retry review" : "agent review";
    const addressed = item && this.addressEntryOf(item.url);
    const address = !(item && canAddress(item, addressed) && (this.demo || checkoutOf(item))) ? null
      : heardSince(addressed, this.answersOf(item.url), item.heard) ? "triage new comments" : addressOpens(addressed) ? "open address review" : addressed?.status === "failed" ? "retry address review" : "address review";
    const qaEntry = item && this.qaEntryOf(item.url);
    const qa = !(item && (this.demo || checkoutOf(item))) ? null : qaOpens(qaEntry) ? "open QA" : qaEntry?.status === "failed" ? "retry QA" : "run QA";
    // Most needed first: the footer drops hints from the end when they do not fit.
    const keys = [item && (checkoutOf(item) ? ["⏎", "open worktree"] : ["⏎", "open in browser"]),
      this.canApprove(item) && [`${shift()}A`, "approve"], this.canMerge(item) && [`${shift()}M`, "merge"],
      item && failedOf(this.detailOf(item.url)?.checks).length > 0 && ["f", "check log"],
      item && review && [`${shift()}R`, review], address && [`${shift()}F`, address], item && qa && [`${shift()}Q`, qa],
      spotsCount(this.detailOf(item?.url)) > 0 && ["l", "comments"],
      folding, handoff && ["a", `${handoff[1]} with ${config.agent[0]}`],
      listed && item && (archivedNow(item, this.marks()) ? ["x", "list again"] : ["x", "archive"]),
      listed && apart(this.data()?.items ?? [], this.marks()).open.some((i) => changedSince(i, this.since)) && ["n", "next changed"],
      item && diffOf(item).since ? ["d", "diff since my review"] : ["d", "diff"], !(item && !checkoutOf(item)) && ["o", "browser"], item && this.detailOf(item.url)?.deployment && [`${shift()}O`, "open deployment"], item && ["u", "copy link"], listed && ["/", "filter"],
      listed && apart(this.data()?.items ?? [], this.marks()).archived.length > 0 && [`${shift()}X`, `${this.showArchived ? "hide" : "show"} archived`],
      problemsOf(this.data()?.errors ?? [], "r", SOURCES).some((p) => p.command) && ["y", "copy command"], ["r", "refresh"], listed && ["j k", "move"]];
    return keys.filter(Boolean);
  }

  unset(t) {
    return v_flex().flex_1().min_h(0).p(14).gap(6).text_size(12.5)
      .child(div().text_color(t.foreground).child(`Pull requests needs a config.js: copy config.example.js to config.js in ${appHome()}/mods/prs, then edit it.`))
      .child(div().text_size(11).text_color(t.dim).child(this.missing));
  }

  pill(t) {
    const { open, archived } = apart(this.data()?.items ?? [], this.marks());
    const n = open.filter((i) => i.group === "needs").length;
    const changed = this.demo ? 0 : open.filter((i) => changedSince(i, shared("prs.opened") ?? 0)).length;
    const said = problemsOf(this.data()?.errors ?? [], "r", SOURCES);
    const says = pillSays(n, open.length - n, changed, said.map((p) => p.text), archived.length);
    return h_flex().id("prs-badge").size_full().h(28).px(12).gap(6).items_center().justify_end().bg(t.chrome).border_t(1).border_color(t.border)
      .text_size(11).text_color(n > 0 ? t.foreground : t.dim).cursor_pointer().hover((s) => s.bg(t.hover))
      .on_click(() => openOverlay(DIALOG))
      .when(!this.missing, (el) => el.tooltip(says).accessibility_label(says))
      .when(this.loading, (el) => el.child(svg("mods/prs/spinner.svg").size(11).flex_none().text_color(t.working).spin(900)))
      .when(!this.missing && changed > 0, (el) => el.child(div().size(6).flex_none().rounded_full().bg(t.accent)))
      .when(!this.missing && said.some((p) => !p.quiet), (el) => el.child(div().flex_none().text_color(t.ansi1).child("!")))
      .child(this.missing ? "Pull requests: no config.js" : `${n} need me · ${open.length - n} waiting`);
  }

  render(cx) {
    const t = theme();
    if (this.badge) return this.pill(t);
    if (this.review) {
      return v_flex().id("prs").track_focus(this.handle).size_full().min_h(0).bg(t.popover).text_size(12.8)
        .on_key_down((e, cx) => { if (this.review.editing || !this.toggleKeys(e, cx)) this.review.key(e, cx); })
        .child(this.missing ? this.unset(t) : this.review.render(t, cx));
    }
    if (!this.revealed && this.sel && archivedNow({ url: this.sel, changed: (this.data()?.items ?? []).find((i) => i.url === this.sel)?.changed }, this.marks())) this.showArchived = true;
    const rows = this.rows();
    const pick = rows.filter((r) => r.kind === "item");
    const sel = pick.find((r) => r.id === this.sel) ?? (this.alone && !this.demo ? null : pick[0]) ?? null;
    // From every listed number, not only the shown ones, so filtering does not move the titles.
    const numberW = numberWidth((this.data()?.items ?? []).map((i) => i.number));
    if (!this.revealed && sel && sel.id === this.sel) {
      this.revealed = true;
      this.scroll.scroll_to_item(rows.indexOf(sel));
    }
    this.want(sel, cx);
    this.checks.want(sel?.item, cx);
    const said = this.hints(sel?.item);
    const move = (by) => {
      if (this.alone || !pick.length) return;
      const next = pick[(Math.max(0, pick.indexOf(sel)) + by + pick.length) % pick.length];
      this.select(next.id);
      this.scroll.scroll_to_item(rows.indexOf(next));
    };
    return v_flex().id("prs").track_focus(this.handle).size_full().min_h(0).bg(t.popover).text_size(12.8)
      .on_key_down((e, cx) => this.key(e, cx, move))
      .when(!this.alone, (el) => el.child(h_flex().flex_none().px(14).py(10).gap(12).items_center().border_b(1).border_color(t.border)
        .child(image("mods/prs/sheep.png").size(28).flex_none())
        .child(div().flex_none().text_size(TITLE).font_semibold().text_color(t.foreground).child("Pull requests"))
        .child(h_flex().h(36).flex_1().min_w(0).px(10).gap(8).items_center().rounded(9).border_1().border_color(this.filtering ? t.accent : t.border).bg(t.background)
          .child(svg("mods/prs/search.svg").size(15).flex_none().text_color(t.dim))
          .child(Input.new(this.input).flex_1().h_full().text_size(12.8).text_color(t.foreground)))
        .child(this.status(t))))
      .child(this.missing ? this.unset(t) : h_flex().flex_1().min_h(0).items_start()
        .when(!this.alone, (el) => el.child(v_flex().w(390).flex_none().h_full().min_h(0)
          .when(Boolean(this.data()?.errors?.length), (el) => el.child(this.problems(t)))
          .child(v_flex().id("prs-list").flex_1().min_h(0).pt(4).pb(8).overflow_y_scrollbar().track_scroll(this.scroll)
            .when(!rows.length && Boolean(this.filter.trim()), (el) => el.child(div().p(14).text_color(t.dim).child(`Nothing matches “${this.filter.trim()}”.`)))
            .children(rows.map((r, n) => this.row(r, t, r === sel, n === 0, numberW))))))
        .child(this.detail(sel, t)))
      .child(this.keyFooter(t, typeof said === "string" ? { text: said, warn: this.discarding } : null, typeof said === "string" ? [] : said, this.checks.shown(sel?.item) ? "back" : "close"));
  }
}
