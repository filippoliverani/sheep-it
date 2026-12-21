// The agent review dialog: the review's outline on the left, the selected item on the right, and one GitHub review to submit.
// `Prs` builds it for props `{ review: <url> }` and lends it its widgets (`prose`, `codeRow`, `mono`, `tag`, `plain`, `copyable`).
import { div } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle, TextareaState, Textarea } from "gpui-base";
import { shared, setShared, notify, run, spaces, panes, exec, readTextFile } from "herdr";
import { config } from "./settings.js";
import { fill, resultOf, spanOf, plural, DEMO_REVIEW, DEMO_FILES, DEMO_REVIEWS } from "./review.js";
import { linesOf, hunkAt, outlineOf, tally, startAt, elide, decided, keptOnLeave, draftsOf, posts, carriedOf, bodyLineOf, payloadOf, entryFor, DEMO_PATCH } from "./drafts.js";
import { runFiles, postReview, commitsSince } from "./runs.js";
import { qaResultOf, keptFor, qaNoteOf, movedOf, DEMO_QA, DEMO_QA_RUN, DEMO_QA_KEPT } from "./qa.js";
import { hunkRows, langOf } from "./code.js";
import { spaceAt, DEMO } from "./data.js";
import { showing } from "./needs.js";
import { mac, shift, shifted, confirmLine } from "./keys.js";

// The dialog's own letters, in one place: `a`, `u` and `x` mean something else in the list (hand off, copy link, archive).
export const KEYS = { keep: "a", drop: "x", edit: "e", undo: "u", resume: "t", open: "o", diff: "d" };

const SEVERITY = { blocking: ["Blocking", "ansi1"], "should-fix": ["Should fix", "ansi3"], nit: ["Nit", "dim"] };
const DOT = { blocking: "ansi1", "should-fix": "ansi3" };
const MARK = { undecided: ["○", "dim"], kept: ["✓", "ansi2"], edited: ["✎", "accent"], dropped: ["✗", "dim"] };
const STATE = { undecided: "Undecided", kept: "Kept", edited: "Edited", dropped: "Dropped" };
const VERDICTS = [["comment", "Comment"], ["approve", "Approve"], ["request-changes", "Request changes"]];
const VERDICT_TAG = { comment: "muted", approve: "ansi2", "request-changes": "ansi1" };
const HUNK_LINES = 8;
// How often the dialog reads `prs.reviews` to follow its run; the list and the badge copy do the scanning.
const FOLLOW_MS = 5000;

const bare = (text) => String(text ?? "").split("\n")[0].replace(/`/g, "");
const labelOf = (verdict) => VERDICTS.find(([v]) => v === verdict)?.[1] ?? verdict;
// What the QA note in the body depends on: the QA run, its state and the steps the person added.
const stampOf = (url) => JSON.stringify([shared("prs.qa")?.[url]?.run, shared("prs.qa")?.[url]?.status, shared("prs.qaKept")?.[url]?.kept]);

// `this.qa` from a read QA run, the person's `prs.qaKept` entry and the run's entry: null when no step is added.
function qaPartOf(got, kept, entry) {
  const note = got.ok ? qaNoteOf(got.report, kept, entry) : null;
  return note ? { note, steps: kept.kept.length, head: entry.head, moved: movedOf(entry) } : null;
}

// The listed pull request, or what its URL says when it left the list.
export function itemOf(url, demo) {
  const found = (demo ? DEMO.items : shared("prs.data")?.items ?? []).find((i) => i.url === url);
  if (found) return found;
  const [, owner = "", name = "", , n = ""] = url.replace(/^https?:\/\/[^/]+/, "").split("/");
  return { url, repo: `${owner}/${name}`, number: Number(n) || 0, title: "", author: "", mine: false, head: null };
}

export class Review {
  constructor(host, url, demo) {
    this.host = host;
    this.url = url;
    this.demo = demo;
    this.item = itemOf(url, demo);
    this.entry = null;
    this.review = null;
    this.error = null;
    this.at = "overview";
    this.editing = null;
    this.discarding = false;
    this.posting = false;
    this.files = {};
    this.since = null;
    // The QA steps the person added, as the note that ends the body: `{ note, steps, head, moved }`, or null.
    this.qa = null;
    this.qaStamp = null;
    this.outlineScroll = ScrollHandle.new();
  }

  init(cx) {
    if (this.demo) {
      this.entry = DEMO_REVIEWS[this.url] ?? DEMO_REVIEWS["https://example.com/pr/1"];
      if (this.entry.status !== "ready") return;
      this.review = resultOf({ code: "0", stdout: JSON.stringify(DEMO_REVIEW), stderr: null, out: null }).review;
      this.patch = DEMO_PATCH;
      this.lines = linesOf(DEMO_PATCH);
      this.files = DEMO_FILES;
      this.mine = { run: this.entry.run, drafts: { f1: { state: "kept" }, f2: { state: "dropped" } }, aside: [], body: null, verdict: null, opened: 1, posted: null };
      this.loadQa();
      return this.pick(this.host.wanted ?? this.opening());
    }
    this.reload(cx);
    cx.timer.every(FOLLOW_MS, (cx) => this.follow(cx));
  }

  reload(cx) {
    this.loading = true;
    cx.spawn(async (cx) => {
      try { await this.load(); } catch (e) { this.error = String(e?.message ?? e); }
      this.loading = false;
      cx.notify();
    });
  }

  // Follows the run in `prs.reviews`: a running one ticks its minutes, and a run that finishes, fails or is
  // replaced by a re-run loads again.
  follow(cx) {
    if (this.loading) return;
    const now = shared("prs.reviews")?.[this.url];
    if (!now) return;
    if (now.run === this.entry?.run && now.status === this.entry?.status) {
      if (now.status === "running") cx.notify();
      if (this.review && stampOf(this.url) !== this.qaStamp) cx.spawn(async (cx) => { await this.loadQa(); cx.notify(); });
      return;
    }
    this.reload(cx);
    cx.notify();
  }

  // An open edit is saved first, before `prs.drafts` is read: a new run then sets it aside with the other drafts.
  async load() {
    this.leaveEdit();
    this.error = null;
    const entry = shared("prs.reviews")?.[this.url];
    if (!entry) throw new Error("This pull request has no agent review.");
    if (entry.status !== "ready") {
      this.entry = entry;
      this.review = null;
      this.posting = false;
      return;
    }
    const got = resultOf(await runFiles(entry.dir));
    if (!got.ok) {
      this.entry = entry;
      throw new Error(got.reason);
    }
    const kept = shared("prs.drafts")?.[this.url] ?? null;
    let previous = null;
    if (kept && kept.run !== entry.run) {
      const old = resultOf(await runFiles(`${entry.dir.slice(0, entry.dir.lastIndexOf("/"))}/${kept.run}`));
      if (old.ok) previous = old.review;
    }
    this.entry = entry;
    this.files = {};
    this.since = null;
    this.review = got.review;
    this.patch = (await readTextFile(`${entry.dir}/diff.patch`)) ?? "";
    this.lines = linesOf(this.patch);
    this.mine = entryFor(kept, entry.run, previous);
    this.pick(this.opening());
    this.mine = { ...this.mine, opened: Date.now() };
    this.save();
    this.host.dock();
    await this.readFiles();
    await this.loadQa();
    if (this.item.head && this.item.head !== entry.head) this.since = await commitsSince(this.item.repo, entry.head, this.item.head);
  }

  // The lines around each finding off the diff, each pointer and each set-aside draft, read from the worktree.
  async readFiles() {
    const paths = new Set([...this.review.findings, ...this.review.pointers, ...this.mine.aside].map((x) => x.path));
    for (const path of paths) {
      const text = await readTextFile(`${this.entry.worktree}/${path}`).catch(() => null);
      if (text !== null) this.files[path] = { from: 1, lines: text.split("\n") };
    }
  }

  // The note of the QA steps the person added in the QA dialog; read only, `prs.qa` and `prs.qaKept` are written there.
  // A changed note disarms a pending post, so what is confirmed is what is posted.
  async loadQa() {
    if (this.demo) {
      const e = DEMO_QA[this.url];
      this.qa = e?.status === "ready" ? qaPartOf(qaResultOf({ code: "0", stdout: JSON.stringify(DEMO_QA_RUN), stderr: null, out: null, meta: null }), DEMO_QA_KEPT, e) : null;
      return;
    }
    const stamp = stampOf(this.url);
    if (stamp !== this.qaStamp) this.posting = false;
    this.qaStamp = stamp;
    const e = shared("prs.qa")?.[this.url];
    if (e?.status !== "ready") {
      this.qa = null;
      return;
    }
    this.qa = qaPartOf(qaResultOf(await runFiles(e.dir)), keptFor(shared("prs.qaKept")?.[this.url] ?? null, e.run), e);
  }

  around(path, line) {
    const file = this.files[path];
    if (!file) return [];
    return file.lines.map((text, k) => [file.from + k, text]).filter(([n]) => Math.abs(n - line) <= 2);
  }

  close() {
    this.leaveEdit({ focus: false });
  }

  save() {
    if (this.demo) return;
    setShared("prs.drafts", { ...shared("prs.drafts"), [this.url]: this.mine });
  }

  rows() {
    return outlineOf(this.review, this.mine, this.lines).rows;
  }

  opening() {
    const rows = this.rows();
    return rows[startAt(rows, this.mine)].id;
  }

  selected() {
    if (this.at === "submit") return { kind: "submit", id: "submit" };
    return this.rows().find((r) => r.id === this.at) ?? this.rows()[0];
  }

  pick(id) {
    const saved = this.leaveEdit();
    this.at = id;
    this.posting = false;
    const at = this.rows().findIndex((r) => r.id === id);
    if (at >= 0) this.outlineScroll.scroll_to_item(at);
    if (saved) this.host.note = saved;
  }

  move(by) {
    const ids = [...this.rows().filter((r) => r.kind !== "head").map((r) => r.id), "submit"];
    const at = Math.max(0, ids.indexOf(this.at));
    this.pick(ids[(at + by + ids.length) % ids.length]);
  }

  verdict() {
    return this.item.mine ? "comment" : this.mine.verdict ?? this.review.verdict;
  }

  body() {
    return this.mine.body ?? this.review.body;
  }

  // What the person can do with a row's draft; the same list drives the keys, the footer and the draft box.
  // A pointer has a draft only once the person wrote one.
  allowed(r) {
    if (this.mine.posted || !["finding", "pointer", "aside"].includes(r.kind)) return [];
    const state = r.kind === "pointer" ? this.mine.drafts[r.id]?.state : r.state;
    if (!state) return ["edit"];
    return state === "undecided" ? ["keep", "edit", "drop"] : state === "dropped" ? ["undo"] : ["edit", "drop", "undo"];
  }

  act(action) {
    const r = this.selected();
    if (!this.allowed(r).includes(action)) return;
    if (action === "edit") return this.edit(r.id, this.draftText(r));
    this.mine = decided(this.mine, r.id, action);
    this.save();
    if (this.demo) this.host.note = "Demo drafts are not kept";
  }

  // A row's draft as it stands: the person's text, else the agent's comment; a pointer starts empty.
  draftText(r) {
    if (r.kind === "aside") return r.aside.text;
    return this.mine.drafts[r.id]?.text ?? r.finding?.comment ?? "";
  }

  // Refused while a run loads: `load()` replaces the drafts the edit would be saved into.
  edit(id, text) {
    if (this.loading) return;
    this.leaveEdit();
    this.host.note = null;
    this.posting = false;
    const state = TextareaState.new({ placeholder: id === "body" ? "Review body…" : "Comment…", rows: 6 });
    state.set_auto_grow(6, 16);
    state.set_value(text);
    state.on("submit", (e, cx) => { if (e?.secondary) { this.saveEdit(); cx.notify(); } });
    state.focus();
    this.editing = { id, state, opened: text };
  }

  // ⌘⏎ or Save: the text as it stands; an empty one drops the draft.
  saveEdit() {
    if (!this.editing) return;
    const { id, state } = this.editing;
    const value = state.value();
    this.stopEdit();
    this.commit(id, value);
  }

  commit(id, value) {
    this.mine = id === "body" ? { ...this.mine, body: value } : decided(this.mine, id, "edit", value);
    this.save();
    if (this.demo) this.host.note = "Demo drafts are not kept";
  }

  // Every way out of an edit but a discard: a changed text is saved, anything else changes nothing.
  // Returns the footer line that says where the text went, or null.
  leaveEdit({ focus = true } = {}) {
    if (!this.editing) return null;
    const { id, state, opened } = this.editing;
    const value = state.value();
    this.stopEdit(focus);
    if (!keptOnLeave(opened, value)) return null;
    this.commit(id, value);
    if (this.demo) return "Demo drafts are not kept";
    const at = id === "body" ? null : this.placeOf(this.rows().find((r) => r.id === id) ?? {});
    return at ? `Edit saved on ${elide(at.path)}:${at.line}` : id === "body" ? "Review body saved" : "Edit saved";
  }

  // esc or Cancel: an unchanged text closes at once, a changed one asks once more.
  cancelEdit() {
    if (this.discarding || this.editing.state.value() === this.editing.opened) return this.stopEdit();
    this.discarding = true;
    this.editing.state.focus();
  }

  stopEdit(focus = true) {
    this.editing?.state.release();
    this.editing = null;
    this.discarding = false;
    if (focus) this.host.handle.focus();
  }

  choose(verdict) {
    if (this.mine.posted || (this.item.mine && verdict !== "comment")) return;
    this.mine = { ...this.mine, verdict };
    this.save();
  }

  placeOf(r) {
    return r.finding ?? r.pointer ?? r.aside ?? null;
  }

  // ⏎ on a finding, pointer or set-aside draft: its file in the configured editor, in the worktree.
  open(r) {
    const at = this.placeOf(r);
    if (!at) return;
    if (this.demo) return (this.host.note = "Demo reviews open nothing");
    if (!config.editor) return (this.host.note = "Set editor in config.js to open files");
    const [cmd, ...args] = config.editor.map((a) => fill(a, { path: `${this.entry.worktree}/${at.path}`, line: String(at.line) }));
    exec(cmd, args, { cwd: this.entry.worktree })
      .then((r) => { if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim().split("\n")[0] || `exited with ${r.code}`); })
      .catch((e) => notify({ title: `${cmd} did not open ${at.path}`, body: String(e?.message ?? e), level: "error" }));
  }

  // t: the agent's session again, in a terminal tab in the worktree, as the list's hand-off opens one.
  resume() {
    if (this.demo) return (this.host.note = "Demo reviews resume nothing");
    const session = this.entry?.session;
    if (!session) return (this.host.note = "This run has no session to resume");
    const worktree = this.entry.worktree;
    const argv = config.review.resume.map((a) => fill(a, { session }));
    const space = spaceAt(worktree, spaces(), panes());
    if (space) {
      run("tab.new", { space: space.id, folder: worktree, argv });
      run("space.select", { id: space.id });
    } else run("space.new", { folder: worktree, name: `#${this.item.number} review`, argv });
    this.host.leave();
  }

  // d: the diff the agent reviewed, in the viewer `diff` names, as the list's `d` shows the live one.
  diff() {
    if (this.demo) return (this.host.note = "Demo reviews open no diff");
    run("tab.new", { name: `#${this.item.number} diff`, argv: showing(["cat", `${this.entry.dir}/diff.patch`], config.diff) });
    this.host.leave();
  }

  rerun(cx) {
    const aside = this.mine.posted ? 0 : carriedOf(this.review, this.mine).length;
    this.host.startRun("review", this.item, cx, {}, aside);
  }

  // The first ⏎ on Submit asks; the second posts.
  firstPost() {
    if (this.mine.posted) return;
    this.leaveEdit();
    if (this.demo) return (this.host.note = "Demo reviews send nothing to GitHub");
    const got = payloadOf(this.payloadArgs());
    if (got.error) return (this.host.note = got.error);
    this.posting = true;
  }

  payloadArgs() {
    return { review: this.review, entry: this.mine, lines: this.lines, commit: this.entry.head, mine: this.item.mine, extra: this.qa?.note ?? "" };
  }

  post(cx) {
    const host = this.host;
    if (host.busy || this.mine.posted) return;
    this.leaveEdit();
    const got = payloadOf(this.payloadArgs());
    if (got.error) return (host.note = got.error);
    host.busy = `Posting review on #${this.item.number}…`;
    cx.spawn(async (cx) => {
      try {
        await postReview(this.item.repo, this.item.number, got.payload, this.entry.dir);
        this.mine = { ...this.mine, posted: { at: Date.now(), run: this.entry.run } };
        this.save();
        notify({ title: `Review posted on #${this.item.number}`, level: "success" });
        await host.look(this.url);
      } catch (e) {
        notify({ title: `Review on #${this.item.number} was not posted`, body: String(e?.message ?? e), level: "error" });
      }
      host.busy = null;
      cx.notify();
    });
  }

  confirmText() {
    const n = tally(this.review, this.mine, this.lines);
    const what = [n.inline && plural(n.inline, "inline comment"), n.inBody && `${n.inBody} in the body`, this.qa && `${plural(this.qa.steps, "QA step")} in the body`]
      .filter(Boolean).join(" and ") || "the review body";
    const left = n.undecided ? ` ${n.undecided} undecided ${n.undecided === 1 ? "is" : "are"} left out` : "";
    return confirmLine(`Post ${what} as ${labelOf(this.verdict())} on #${this.item.number}?${left}`, "⏎ confirm");
  }

  key(e, cx) {
    const host = this.host;
    const k = e.keystroke;
    const handled = () => { cx.stop_propagation(); cx.notify(); };
    if (this.editing) {
      host.note = null;
      if (k === "escape") this.cancelEdit();
      else if (k === "cmd-enter" || k === "ctrl-enter") this.saveEdit();
      else {
        this.discarding = false;
        return cx.notify();
      }
      return handled();
    }
    host.note = null;
    if (host.confirm) {
      const c = host.confirm;
      host.confirm = null;
      if (shifted(e, "r")) host.confirmed(c, cx);
      if (shifted(e, "r") || k === "escape" || k === "enter") return handled();
    }
    if (this.posting) {
      this.posting = false;
      if (k === "enter") this.post(cx);
      if (k === "enter" || k === "escape") return handled();
    }
    if (k === "escape") return host.done();
    if (!this.review) {
      if (shifted(e, "r") && this.entry) host.startRun("review", this.item, cx);
      else if (k === KEYS.open) cx.open_url(this.url);
      else return;
      return handled();
    }
    const r = this.selected();
    if (k === "down" || k === "j") this.move(1);
    else if (k === "up" || k === "k") this.move(-1);
    else if (shifted(e, "s")) this.pick("submit");
    else if (shifted(e, "r")) this.rerun(cx);
    else if (r.kind === "submit" && ["1", "2", "3"].includes(k)) this.choose(VERDICTS[Number(k) - 1][0]);
    else if (r.kind === "submit" && k === KEYS.edit) { if (!this.mine.posted) this.edit("body", this.body()); }
    else if (r.kind === "submit" && k === "enter") this.firstPost();
    else if (k === KEYS.keep) this.act("keep");
    else if (k === KEYS.drop) this.act("drop");
    else if (k === KEYS.edit) this.act("edit");
    else if (k === KEYS.undo) this.act("undo");
    else if (k === "enter") this.open(r);
    else if (k === KEYS.resume) this.resume();
    else if (k === KEYS.diff) this.diff();
    else if (k === KEYS.open) cx.open_url(this.url);
    else return;
    handled();
  }

  hints(r) {
    const posted = Boolean(this.mine.posted);
    const fresh = r.kind === "pointer" && !this.mine.drafts[r.id];
    const decide = this.allowed(r).map((a) => [KEYS[a], fresh ? "write a comment" : a]);
    if (r.kind === "submit") {
      if (posted) return [[KEYS.open, "open on GitHub"], ["j k", "move"]];
      return [[this.item.mine ? "1" : "1 2 3", "verdict"], [KEYS.edit, "edit body"], ["⏎", "post"], ["j k", "move"], [`${shift()}R`, "re-run"]];
    }
    return [...decide, this.placeOf(r) && ["⏎", "editor"], [KEYS.diff, "diff"], ["j k", "move"], this.entry?.session && [KEYS.resume, "resume in terminal"], [`${shift()}S`, "submit"], [`${shift()}R`, "re-run"]].filter(Boolean);
  }

  footer(t, keys) {
    const host = this.host;
    const save = `${mac() ? "⌘" : "Ctrl+"}⏎`;
    const said = host.busy ?? host.note ?? host.confirm?.say ?? (this.posting ? this.confirmText() : null)
      ?? (this.discarding ? `Discard your changes?  ·  esc again discards  ·  ${save} saves` : null)
      ?? (this.editing ? `${save} save  ·  esc discard  ·  moving on saves` : null);
    return host.keyFooter(t, said === null ? null : { text: said, warn: this.posting || this.discarding }, keys);
  }

  editActions(id, t) {
    return this.host.editActions(t, `rv-${id}`, this.discarding, () => this.saveEdit(), () => this.cancelEdit());
  }

  render(t) {
    const top = v_flex().flex_1().size_full().min_h(0).child(this.header(t));
    if (!this.review && this.entry && !this.error) return top.child(this.waiting(t)).child(this.footer(t, this.waitHints()));
    if (!this.review) {
      return top.child(div().flex_1().p(14).text_color(this.error ? t.ansi1 : t.dim).child(this.error ?? "Loading the review…")).child(this.footer(t, []));
    }
    const { rows, submit } = outlineOf(this.review, this.mine, this.lines);
    const r = this.selected();
    return top
      .when(Boolean(this.item.head) && this.item.head !== this.entry.head, (el) => el.child(this.behind(t)))
      .child(h_flex().flex_1().min_h(0).items_start()
        .child(v_flex().w(390).flex_none().h_full().min_h(0)
          .child(v_flex().id("review-outline").flex_1().min_h(0).pt(4).pb(8).overflow_y_scrollbar().track_scroll(this.outlineScroll)
            .children(rows.map((row) => this.outlineRow(row, row.id === r.id, t))))
          .child(div().flex_none().py(4).border_t(1).border_color(t.border).child(this.submitRow(submit, r.kind === "submit", t))))
        .child(this.pane(r, t)))
      .child(this.footer(t, this.hints(r)));
  }

  // A run not ready yet: running (the dialog turns into the review when it is), or failed.
  waiting(t) {
    const e = this.entry;
    const at = e.head ? ` at ${e.head.slice(0, 7)}` : "";
    const [glyph, title, says] = e.status === "running"
      ? [this.host.glyph({ glyph: "spinner" }, 14, t), `Reviewing #${this.item.number}${at} · ${spanOf(Date.now() - e.started)}`,
        "The agent reads the pull request in its worktree, in the background. This turns into the review when it is ready. You can close it: a toast says when it is ready."]
      : [div().flex_none().text_color(t.ansi1).child("!"), `The review of #${this.item.number} failed: ${e.reason ?? "no reason given"}`, `${shift()}R tries again.`];
    return this.host.runPane(t, glyph, title, says);
  }

  waitHints() {
    return [[`${shift()}R`, this.entry.status === "running" ? "stop review" : "try again"], [KEYS.open, "open on GitHub"]];
  }

  header(t) {
    const i = this.item;
    const by = [i.author && `by ${i.author}`, this.entry?.head?.slice(0, 7), this.entry?.finished && `${spanOf(Date.now() - this.entry.finished)} ago`].filter(Boolean).join(" · ");
    return this.host.dialogHead(t, "Agent review", i, by);
  }

  behind(t) {
    const since = this.since === null ? "new commits since" : `${plural(this.since, "commit")} since`;
    return h_flex().flex_none().mx(4).mt(4).px(10).py(6).gap(6).items_center().rounded(7).bg(t.raised).text_size(11.5)
      .child(div().flex_none().text_color(t.ansi3).child("!"))
      .child(div().flex_none().text_color(t.foreground).child(`Reviewed ${this.entry.head.slice(0, 7)} · ${since}`))
      .child(div().flex_1().min_w(0).text_color(t.dim).child("A re-run sets your kept and edited drafts aside to decide again; undecided findings and dropped drafts are not carried over."))
      .child(div().id("review-rerun").flex_none().cursor_pointer().text_color(t.accent).on_click((_e, cx) => { this.rerun(cx); cx.notify(); }).child("Re-run review"));
  }

  outlineRow(r, on, t) {
    if (r.kind === "head") {
      return h_flex().id(`rv-${r.id}`).h(26).flex_none().px(10).pt(6).gap(6).items_center().text_size(11).font_semibold()
        .child(div().size(6).flex_none().rounded_full().bg(t[DOT[r.severity] ?? "dim"]))
        .child(div().text_color(t.muted).child(r.title)).child(div().text_color(t.dim).child(String(r.count)));
    }
    const row = h_flex().id(`rv-row-${r.id}`).h(26).flex_none().mx(4).px(8).gap(8).items_center().rounded(7).cursor_pointer()
      .when(on, (el) => el.bg(t.selected)).when(!on, (el) => el.hover((s) => s.bg(t.hover)))
      .on_click((_e, cx) => { this.pick(r.id); cx.notify(); });
    if (r.kind === "overview") return row.child(div().w(14).flex_none()).child(div().flex_1().min_w(0).truncate().text_color(t.foreground).child("Overview"));
    const at = this.placeOf(r);
    const pointer = r.kind === "pointer" && r.state === "undecided";
    const [mark, color] = pointer ? ["→", "dim"] : MARK[r.state];
    const title = r.kind === "aside" ? r.aside.text : at.title;
    return row.child(div().w(14).flex_none().text_center().text_color(t[color]).child(mark))
      .child(div().flex_1().min_w(0).truncate()
        .text_color(pointer ? t.muted : r.state === "undecided" ? t.foreground : r.state === "dropped" ? t.dim : t.muted)
        .when(r.state === "dropped", (el) => el.line_through())
        .child(bare(title)))
      .when(!r.onDiff && !pointer, (el) => el.child(div().flex_none().text_size(11).text_color(t.dim).child("in body")))
      .child(this.host.mono(div().flex_none().text_size(11).text_color(t.dim)).child(`${elide(at.path)}:${at.line}`));
  }

  submitRow(submit, on, t) {
    const n = submit.tally;
    return h_flex().id("rv-submit").mx(4).px(8).h(30).gap(8).items_center().rounded(7).cursor_pointer()
      .when(on, (el) => el.bg(t.selected)).when(!on, (el) => el.hover((s) => s.bg(t.hover)))
      .on_click((_e, cx) => { this.pick("submit"); cx.notify(); })
      .child(div().flex_none().font_semibold().text_color(t.foreground).child("Submit review"))
      .child(div().flex_1())
      .when(Boolean(submit.posted), (el) => el.child(div().flex_none().text_size(11).text_color(t.muted).child(`Posted ${spanOf(Date.now() - (submit.posted?.at ?? 0))} ago`)))
      .when(!submit.posted, (el) => el.child(div().flex_none().text_size(11).text_color(t.muted).child(`${n.kept} of ${n.total} kept`))
        .when(n.undecided > 0, (el) => el.child(div().flex_none().text_size(11).text_color(t.ansi3).child(`${n.undecided} undecided`))));
  }

  title(text, t) {
    return this.host.heading(bare(text), t);
  }

  pill(path, line, t) {
    const h = this.host;
    return h.copyable(h.mono(div().flex_none().px(6).rounded(5).bg(t.raised).text_size(11).text_color(t.accent)).hover((s) => s.text_color(t.foreground))
      .child(`${path}:${line}`), `rv-path-${path}-${line}`, `${path}:${line}`);
  }

  where(at, tags, t) {
    return h_flex().flex_none().flex_wrap().gap(8).items_center().text_size(11.5).text_color(t.dim)
      .children(tags).child(this.pill(at.path, at.line, t))
      .child(this.demo || config.editor ? "⏎ opens it in your editor" : "Set editor in config.js to open files");
  }

  code(rows, path, t) {
    return v_flex().flex_none().rounded(8).border_1().border_color(t.border).overflow_hidden()
      .child(this.host.mono(v_flex().flex_none().py(2).bg(t.background).text_size(11.5)).children(rows.map(([row, at]) => this.host.codeRow(row, langOf(path), t, at))));
  }

  hunk(at, t) {
    return this.code(hunkRows(hunkAt(this.patch, at.path, at.line), HUNK_LINES).map((row) => [row, row.new === at.line]), at.path, t);
  }

  file(at, t) {
    const lines = this.around(at.path, at.line);
    if (!lines.length) return div().flex_none().text_size(11.5).text_color(t.dim).child(`${at.path} could not be read from the worktree.`);
    return this.code(lines.map(([n, text]) => [{ kind: " ", old: null, new: n, text }, n === at.line]), at.path, t);
  }

  offDiff(at, t) {
    return v_flex().flex_none().gap(6)
      .child(h_flex().flex_none().flex_wrap().gap(6).items_center().text_size(11.5)
        .child(div().text_color(t.ansi3).child("Not in the diff:"))
        .child(div().text_color(t.dim).child(`if kept, it goes in the review body as ${elide(at.path)}:${at.line}, not on the line`)))
      .child(this.file(at, t));
  }

  pane(r, t) {
    const h = this.host;
    const pane = v_flex().id(`rv-pane-${r.id}`).flex_1().min_w(0).h_full().p(14).gap(12).border_l(1).border_color(t.border).overflow_y_scrollbar().text_size(12.5).text_color(t.foreground);
    if (r.kind === "submit") return this.submitPane(pane, t);
    if (r.kind === "finding") {
      const f = r.finding;
      const [severity, color] = SEVERITY[f.severity];
      return pane.child(this.title(f.title, t))
        .child(this.where(f, [h.tag(severity, t[color]), h.tag(f.confidence, f.confidence === "confirmed" ? t.muted : t.dim)], t))
        .child(r.onDiff ? this.hunk(f, t) : this.offDiff(f, t))
        .child(h.prose(`rv-an-${f.id}`, f.analysis, t, langOf(f.path)))
        .child(this.draftBox(r, f, t));
    }
    if (r.kind === "pointer") {
      const p = r.pointer;
      const draft = this.mine.drafts[p.id];
      return pane.child(this.title(p.title, t))
        .child(this.where(p, [h.tag("for you to read", t.muted)], t))
        .child(this.around(p.path, p.line).length || !r.onDiff ? this.file(p, t) : this.hunk(p, t))
        .child(h.prose(`rv-why-${p.id}`, p.reason, t, langOf(p.path)))
        .child(draft || this.editing?.id === p.id ? this.draftBox(r, p, t)
          : div().flex_none().text_size(11.5).text_color(t.dim).child(`No comment is drafted for a pointer. ${KEYS.edit} writes one on this line.`));
    }
    if (r.kind === "aside") {
      const a = r.aside;
      return pane.child(this.title("A draft from the earlier review", t))
        .child(this.where(a, [], t))
        .child(r.onDiff ? this.hunk(a, t) : this.offDiff(a, t))
        .child(this.draftBox(r, a, t));
    }
    const v = this.review.verdict;
    return pane.child(this.title("Overview", t))
      .child(h.prose("rv-explanation", this.review.explanation, t))
      .child(div().flex_none().text_size(13).font_semibold().text_color(t.foreground).child("Summary"))
      .child(h.prose("rv-summary", this.review.summary, t))
      .child(h_flex().flex_none().gap(8).items_center().text_size(11.5).text_color(t.dim).child("The agent suggests").child(h.tag(labelOf(v), t[VERDICT_TAG[v]])))
      .when(!this.review.findings.length, (el) => el.child(div().flex_none().text_color(t.dim).child("No findings: nothing to comment on inline.")));
  }

  draftBox(r, at, t) {
    const h = this.host;
    const editing = this.editing?.id === r.id;
    const state = r.state;
    const text = this.draftText(r);
    const [mark, color] = editing ? ["✎", "accent"] : MARK[state];
    // Keep is the card's primary action; the others are quiet text.
    const action = (key, label) => key === "keep" ? h.button(`rv-${r.id}-${key}`, label, t, () => this.act(key), true)
      : h.quiet(div().id(`rv-${r.id}-${key}`), t).on_click((_e, cx) => { this.act(key); cx.notify(); }).child(label);
    const actions = editing ? this.editActions(r.id, t) : this.allowed(r).map((a) => action(a, a[0].toUpperCase() + a.slice(1)));
    return v_flex().flex_none().rounded(8).border_1().border_color(editing ? t.accent : t.border).overflow_hidden()
      .child(h_flex().h(32).flex_none().px(10).gap(8).items_center().bg(t.raised).border_b(1).border_color(t.border).text_size(11.5)
        .child(div().flex_none().text_color(t.foreground).font_semibold().child("Draft comment"))
        .child(div().flex_none().text_color(t.dim).child(r.onDiff ? `on ${elide(at.path)}:${at.line}` : "in the review body"))
        .child(div().flex_1())
        .child(h_flex().flex_none().gap(4).text_color(t[color]).child(mark).child(editing ? "Editing" : STATE[state]))
        .when(actions.length > 0, (el) => el.child(div().flex_none().w(1).h(14).bg(t.border)).child(h_flex().flex_none().gap(12).children(actions))))
      .child(editing
        ? h.mono(div().flex_none().m(10).rounded(6).border_1().border_color(t.input).bg(t.background).p(6).text_size(12)).child(Textarea.new(this.editing.state))
        : div().px(12).py(10).child(state === "dropped" ? h.plain(`rv-dropped-${r.id}`, text, t.dim) : h.prose(`rv-draft-${r.id}`, text, t, langOf(at.path))));
  }

  // The Submit pane's part of the body that comes from the QA dialog, with what may make it stale.
  qaPart(t) {
    const qa = this.qa;
    const warn = (text) => div().text_size(11.5).text_color(t.ansi3).child(text);
    return v_flex().gap(4).pt(8).border_t(1).border_color(t.border)
      .child(div().text_size(11).text_color(t.dim).child(`Added from QA · ${plural(qa.steps, "step")}`))
      .when(qa.head !== this.entry.head, (el) => el.child(warn(`QA ran ${qa.head.slice(0, 7)}, this review read ${this.entry.head.slice(0, 7)}`)))
      .when(Boolean(qa.moved), (el) => el.child(warn(`The worktree moved to ${qa.moved?.to} during the QA run`)))
      .child(this.host.prose("rv-body-qa", qa.note, t));
  }

  submitPane(pane, t) {
    const h = this.host;
    const all = draftsOf(this.review, this.mine, this.lines);
    const kept = all.filter(posts);
    const inline = kept.filter((d) => d.onDiff);
    const inBody = kept.filter((d) => !d.onDiff);
    const undecided = all.filter((d) => d.state === "undecided");
    const dropped = all.filter((d) => d.state === "dropped");
    const verdict = this.verdict();
    const posted = this.mine.posted;
    const refused = payloadOf(this.payloadArgs()).error ?? null;
    const places = (list) => list.map((d) => `${elide(d.path)}:${d.line}`).join("  ");
    const choice = (key, label, value) => {
      const on = verdict === value;
      return h_flex().id(`rv-verdict-${value}`).flex_none().h(30).px(12).gap(8).items_center().rounded(7).cursor_pointer().border_1()
        .border_color(on ? t.accent : t.border).when(on, (el) => el.bg(t.selected))
        .on_click((_e, cx) => { this.choose(value); cx.notify(); })
        .child(div().text_size(11).text_color(t.dim).child(key))
        .child(div().text_color(on ? t.foreground : t.muted).child(label))
        .when(value === this.review.verdict, (el) => el.child(div().text_size(11).text_color(t.dim).child("suggested")));
    };
    const line = (mark, color, text, where, id = null) => h_flex().flex_none().gap(8).items_center()
      .when(Boolean(id), (el) => el.id(id ?? "").cursor_pointer().on_click((_e, cx) => { this.pick(undecided[0].id); cx.notify(); }))
      .child(div().w(14).flex_none().text_center().text_color(t[color]).child(mark))
      .child(div().flex_none().text_color(color === "ansi3" ? t.ansi3 : t.foreground).child(text))
      .when(Boolean(where), (el) => el.child(h.mono(div().text_size(11).text_color(t.dim)).child(where)));
    // What goes out, by where it lands and whose words it is: the agent's text as drafted, or the person's edit.
    const sent = [[inline, (n) => plural(n, "inline comment")], [inBody, (n) => `${n} in the body`]].flatMap(([list, what]) => [
      ["✓", "ansi2", "as drafted", list.filter((d) => d.state === "kept")],
      ["✎", "accent", "edited", list.filter((d) => d.state === "edited")],
    ].filter(([, , , some]) => some.length).map(([mark, color, how, some]) => [mark, color, `${what(some.length)} ${how}`, some]));
    const added = inBody.map(bodyLineOf).join("\n\n");
    const editingBody = this.editing?.id === "body";
    return pane
      .child(this.title("Submit review", t))
      .child(div().flex_none().text_size(11.5).text_color(t.dim).child(`One review on #${this.item.number} with what you kept. Nothing reaches GitHub until you confirm.`))
      .child(h_flex().flex_none().gap(8).items_center()
        .children(VERDICTS.filter(([v]) => !this.item.mine || v === "comment").map(([v, label], k) => choice(String(k + 1), label, v)))
        .when(Boolean(this.item.mine), (el) => el.child(div().text_size(11.5).text_color(t.dim).child("Your own pull request: only Comment can be posted"))))
      .child(v_flex().flex_none().rounded(8).border_1().border_color(editingBody ? t.accent : t.border).overflow_hidden()
        .child(h_flex().h(32).flex_none().px(10).gap(8).items_center().bg(t.raised).border_b(1).border_color(t.border).text_size(11.5)
          .child(div().text_color(t.foreground).font_semibold().child("Review body"))
          .child(div().flex_1())
          .when(!posted && !editingBody, (el) => el.child(div().id("rv-edit-body").cursor_pointer().text_color(t.accent)
            .on_click((_e, cx) => { this.edit("body", this.body()); cx.notify(); }).child("Edit")))
          .when(editingBody, (el) => el.child(h_flex().flex_none().gap(12).children(this.editActions("body", t)))))
        .child(v_flex().px(12).py(10).gap(10)
          .child(editingBody
            ? h.mono(div().flex_none().rounded(6).border_1().border_color(t.input).bg(t.background).p(6).text_size(12)).child(Textarea.new(this.editing.state))
            : this.body().trim() ? h.prose("rv-body", this.body(), t) : div().text_color(t.dim).child("No body"))
          .when(Boolean(added), (el) => el.child(v_flex().gap(4).pt(8).border_t(1).border_color(t.border)
            .child(div().text_size(11).text_color(t.dim).child("Added from kept drafts not in the diff"))
            .child(h.prose("rv-body-added", added, t))))
          .when(Boolean(this.qa), (el) => el.child(this.qaPart(t)))))
      .child(v_flex().flex_none().gap(6).text_size(12.5)
        .children(sent.map(([mark, color, text, list]) => line(mark, color, text, places(list))))
        .when(undecided.length > 0 && !posted, (el) => el.child(line("○", "ansi3", `${undecided.length} undecided, left out`, places(undecided), "rv-undecided")))
        .when(dropped.length > 0, (el) => el.child(line("✗", "dim", `${dropped.length} dropped`, null))))
      .child(posted
        ? div().flex_none().text_color(t.muted).child(`Posted ${spanOf(Date.now() - posted.at)} ago as ${labelOf(verdict)} · ${KEYS.open} opens it on GitHub`)
        : h_flex().flex_none().gap(10).items_center().pt(4)
          .child(h_flex().id("rv-post").flex_none().h(32).px(14).gap(8).items_center().rounded(7).font_semibold()
            .bg(refused ? t.raised : this.posting ? t.ansi3 : t.solid).text_color(refused ? t.dim : t.solid_foreground)
            .when(!refused, (el) => el.cursor_pointer().on_click((_e, cx) => { if (this.posting) { this.posting = false; this.post(cx); } else this.firstPost(); cx.notify(); }))
            .child(this.posting ? "⏎ again to post" : `Post review as ${labelOf(verdict)}`))
          .child(div().text_size(11.5).text_color(t.dim).child(refused ?? (this.posting ? "esc cancels" : "⏎"))));
  }
}
