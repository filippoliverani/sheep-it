// The QA run dialog: the run's steps grouped by result on the left, the selected step or the overview on the right.
// A step the person adds goes into the body of the agent review's Submit; the dialog itself posts nothing.
// `Prs` builds it for props `{ qa: <url> }` and lends it its widgets (`dialogHead`, `keyFooter`, `runPane`, `heading`,
// `tag`, `prose`, `button`, `quiet`, `glyph`).
import { div } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle } from "gpui-base";
import { shared, setShared, run, spaces, panes } from "herdr";
import { config } from "./settings.js";
import { fill, spanOf, plural, DEMO_REVIEWS } from "./review.js";
import { qaResultOf, countsOf, qaOutlineOf, keptFor, toggledStep, qaNoteOf, qaReportOf, movedOf, DEMO_QA, DEMO_QA_RUN, DEMO_QA_KEPT } from "./qa.js";
import { runFiles, commitsSince } from "./runs.js";
import { itemOf } from "./review-view.js";
import { spaceAt } from "./data.js";
import { shift, shifted } from "./keys.js";

// A step's result: its mark in the outline, its colour, and its tag in the pane.
const RESULT = { fail: ["✗", "ansi1", "Fail"], blocked: ["–", "ansi3", "Blocked"], pass: ["✓", "ansi2", "Pass"] };
// How often the dialog reads `prs.qa` to follow its run; the list and the badge copy do the scanning.
const FOLLOW_MS = 5000;

export class Qa {
  constructor(host, url, demo) {
    this.host = host;
    this.url = url;
    this.demo = demo;
    this.item = itemOf(url, demo);
    this.entry = null;
    this.report = null;
    this.unreadable = 0;
    this.mine = null;
    this.error = null;
    this.loading = false;
    this.at = "overview";
    // No text is edited here: `Prs` sends every key to `key`.
    this.editing = null;
    this.since = null;
    this.moved = null;
    this.outlineScroll = ScrollHandle.new();
  }

  init(cx) {
    if (this.demo) {
      this.entry = DEMO_QA[this.url] ?? DEMO_QA["https://example.com/pr/1"];
      this.moved = movedOf(this.entry);
      if (this.entry.status !== "ready") return;
      const got = qaResultOf({ code: "0", stdout: JSON.stringify(DEMO_QA_RUN), stderr: null, out: null, meta: null });
      this.report = got.report;
      this.unreadable = got.unreadable;
      this.mine = DEMO_QA_KEPT;
      return this.pick(this.host.wanted ?? "overview");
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

  // Follows the run in `prs.qa`: a running one ticks its minutes, and a run that finishes, fails or is replaced by a
  // re-run loads again.
  follow(cx) {
    if (this.loading) return;
    const now = shared("prs.qa")?.[this.url];
    if (!now) return;
    if (now.run === this.entry?.run && now.status === this.entry?.status) {
      if (now.status === "running") cx.notify();
      return;
    }
    this.reload(cx);
    cx.notify();
  }

  async load() {
    this.error = null;
    const entry = shared("prs.qa")?.[this.url];
    if (!entry) throw new Error("This pull request has no QA run.");
    this.moved = movedOf(entry);
    if (entry.status !== "ready") {
      this.entry = entry;
      this.report = null;
      return;
    }
    const got = qaResultOf(await runFiles(entry.dir));
    if (!got.ok) {
      this.entry = entry;
      throw new Error(got.reason);
    }
    this.entry = entry;
    this.since = null;
    this.report = got.report;
    this.unreadable = got.unreadable;
    this.mine = keptFor(shared("prs.qaKept")?.[this.url] ?? null, entry.run);
    this.pick("overview");
    this.mine = { ...this.mine, opened: Date.now() };
    this.save();
    this.host.dock();
    if (this.item.head && this.item.head !== entry.head) this.since = await commitsSince(this.item.repo, entry.head, this.item.head);
  }

  close() {}

  // The only writer of `prs.qaKept`.
  save() {
    if (this.demo) return;
    setShared("prs.qaKept", { ...shared("prs.qaKept"), [this.url]: this.mine });
  }

  rows() {
    return qaOutlineOf(this.report, this.mine);
  }

  selected() {
    const rows = this.rows();
    return rows.find((r) => r.id === this.at) ?? rows[0];
  }

  pick(id) {
    this.at = id;
    const at = this.rows().findIndex((r) => r.id === id);
    if (at >= 0) this.outlineScroll.scroll_to_item(at);
  }

  move(by) {
    const ids = this.rows().filter((r) => r.kind !== "head").map((r) => r.id);
    const at = Math.max(0, ids.indexOf(this.at));
    this.pick(ids[(at + by + ids.length) % ids.length]);
  }

  // a on a step: in the review, or out of it again.
  toggle() {
    const r = this.selected();
    if (r.kind !== "step") return;
    this.mine = toggledStep(this.mine, r.id);
    this.save();
  }

  copy(cx) {
    cx.write_to_clipboard(qaReportOf(this.report, this.entry));
    this.host.note = `Copied the QA report (${plural(this.report.steps.length, "step")})`;
  }

  // t: the agent's session again, in a terminal tab in the worktree, as the list's hand-off opens one.
  resume() {
    if (this.demo) return (this.host.note = "Demo runs resume nothing");
    const session = this.entry?.session;
    if (!session) return (this.host.note = "This run has no session to resume");
    const worktree = this.entry.worktree;
    const argv = config.qa.resume.map((a) => fill(a, { session }));
    const space = spaceAt(worktree, spaces(), panes());
    if (space) {
      run("tab.new", { space: space.id, folder: worktree, argv });
      run("space.select", { id: space.id });
    } else run("space.new", { folder: worktree, name: `#${this.item.number} QA`, argv });
    this.host.leave();
  }

  rerun(cx) {
    this.host.startRun("qa", this.item, cx, {}, this.mine.kept.length);
  }

  key(e, cx) {
    const host = this.host;
    const k = e.keystroke;
    const handled = () => { cx.stop_propagation(); cx.notify(); };
    host.note = null;
    if (host.confirm) {
      const c = host.confirm;
      host.confirm = null;
      if (shifted(e, "q")) host.confirmed(c, cx);
      if (shifted(e, "q") || k === "escape" || k === "enter") return handled();
    }
    if (k === "escape") return host.done();
    if (!this.report) {
      if (shifted(e, "q") && this.entry) host.startRun("qa", this.item, cx);
      else if (k === "o") cx.open_url(this.url);
      else return;
      return handled();
    }
    const r = this.selected();
    if (k === "down" || k === "j") this.move(1);
    else if (k === "up" || k === "k") this.move(-1);
    else if (shifted(e, "q")) this.rerun(cx);
    else if (k === "a" && r.kind === "step") this.toggle();
    else if (k === "y") this.copy(cx);
    else if (k === "t") this.resume();
    else if (k === "o") cx.open_url(this.url);
    else return;
    handled();
  }

  hints(r) {
    return [r.kind === "step" && ["a", r.kept ? "take out of review" : "add to review"], ["y", "copy report"], ["j k", "move"],
      this.entry?.session && ["t", "resume in terminal"], ["o", "open on GitHub"], [`${shift()}Q`, "re-run"]].filter(Boolean);
  }

  waitHints() {
    return [[`${shift()}Q`, this.entry.status === "running" ? "stop QA" : "try again"], ["o", "open on GitHub"]];
  }

  footer(t, keys) {
    const host = this.host;
    const said = host.busy ?? host.note ?? host.confirm?.say ?? null;
    return host.keyFooter(t, said === null ? null : { text: said, warn: false }, keys);
  }

  render(t) {
    const top = v_flex().flex_1().size_full().min_h(0).child(this.header(t));
    if (!this.report && this.entry && !this.error) return top.child(this.waiting(t)).child(this.footer(t, this.waitHints()));
    if (!this.report) {
      return top.child(div().flex_1().p(14).text_color(this.error ? t.ansi1 : t.dim).child(this.error ?? "Loading the QA run…")).child(this.footer(t, []));
    }
    const rows = this.rows();
    const r = this.selected();
    return top
      .when(Boolean(this.moved), (el) => el.child(this.movedBanner(t)))
      .when(Boolean(this.item.head) && this.item.head !== this.entry.head, (el) => el.child(this.behind(t)))
      .child(h_flex().flex_1().min_h(0).items_start()
        .child(v_flex().id("qa-outline").w(390).flex_none().h_full().min_h(0).pt(4).pb(8).overflow_y_scrollbar().track_scroll(this.outlineScroll)
          .children(rows.map((row) => this.outlineRow(row, row.id === r.id, t))))
        .child(this.pane(r, t)))
      .child(this.footer(t, this.hints(r)));
  }

  // A run not ready yet: running (the dialog turns into the report when it is), or failed.
  waiting(t) {
    const e = this.entry;
    const at = e.head ? ` at ${e.head.slice(0, 7)}` : "";
    const [glyph, title, says] = e.status === "running"
      ? [this.host.glyph({ glyph: "spinner" }, 14, t), `Running QA on #${this.item.number}${at} · ${spanOf(Date.now() - e.started)}`,
        "The agent walks the steps in the pull request's worktree, in the background. This turns into the report when it is ready. You can close it: a toast says when it is ready."]
      : [div().flex_none().text_color(t.ansi1).child("!"), `QA of #${this.item.number} failed: ${e.reason ?? "no reason given"}`, `${shift()}Q tries again.`];
    return this.host.runPane(t, glyph, title, says);
  }

  header(t) {
    const i = this.item;
    const by = [i.author && `by ${i.author}`, this.entry?.head?.slice(0, 7), this.entry?.finished && `${spanOf(Date.now() - this.entry.finished)} ago`].filter(Boolean).join(" · ");
    return this.host.dialogHead(t, "QA run", i, by);
  }

  // A raised banner above the columns: a warning, what it means, and Re-run QA.
  banner(t, id, title, says, color = t.foreground) {
    return h_flex().flex_none().mx(4).mt(4).px(10).py(6).gap(6).items_center().rounded(7).bg(t.raised).text_size(11.5)
      .child(div().flex_none().text_color(t.ansi3).child("!"))
      .child(div().flex_none().text_color(color).child(title))
      .child(div().flex_1().min_w(0).text_color(t.dim).child(says))
      .child(div().id(id).flex_none().cursor_pointer().text_color(t.accent).on_click((_e, cx) => { this.rerun(cx); cx.notify(); }).child("Re-run QA"));
  }

  movedBanner(t) {
    return this.banner(t, "qa-rerun-moved", `The worktree moved from ${this.moved.from} to ${this.moved.to} during this run`,
      "A step may have walked either commit: read each step's evidence, or re-run.", t.ansi3);
  }

  behind(t) {
    const since = this.since === null ? "new commits since" : `${plural(this.since, "commit")} since`;
    return this.banner(t, "qa-rerun", `QA ran ${this.entry.head.slice(0, 7)} · ${since}`, "A re-run forgets the steps you added.");
  }

  outlineRow(r, on, t) {
    if (r.kind === "head") {
      return h_flex().id(`qa-${r.id}`).h(26).flex_none().px(10).pt(6).gap(6).items_center().text_size(11).font_semibold()
        .child(div().size(6).flex_none().rounded_full().bg(t[RESULT[r.status][1]]))
        .child(div().text_color(t.muted).child(r.title)).child(div().text_color(t.dim).child(String(r.count)));
    }
    const row = h_flex().id(`qa-row-${r.id}`).h(26).flex_none().mx(4).px(8).gap(8).items_center().rounded(7).cursor_pointer()
      .when(on, (el) => el.bg(t.selected)).when(!on, (el) => el.hover((s) => s.bg(t.hover)))
      .on_click((_e, cx) => { this.pick(r.id); cx.notify(); });
    if (r.kind === "overview") return row.child(div().w(14).flex_none()).child(div().flex_1().min_w(0).truncate().text_color(t.foreground).child("Overview"));
    const [mark, color] = RESULT[r.step.status];
    return row.child(div().w(14).flex_none().text_center().text_color(t[color]).child(mark))
      .child(div().flex_1().min_w(0).truncate().text_color(t.foreground).child(r.step.title))
      .when(r.kept, (el) => el.child(div().flex_none().text_size(11).text_color(t.accent).child("review")));
  }

  // A heading over the agent's markdown, or a dim line when it gave none.
  section(id, title, text, t) {
    return v_flex().flex_none().gap(6)
      .child(div().flex_none().text_size(13).font_semibold().text_color(t.foreground).child(title))
      .child(text.trim() ? this.host.prose(id, text, t) : div().flex_none().text_color(t.dim).child("None given."));
  }

  pane(r, t) {
    const h = this.host;
    const pane = v_flex().id(`qa-pane-${r.id}`).flex_1().min_w(0).h_full().p(14).gap(12).border_l(1).border_color(t.border).overflow_y_scrollbar().text_size(12.5).text_color(t.foreground);
    if (r.kind === "step") {
      const s = r.step;
      const [, color, label] = RESULT[s.status];
      return pane.child(h.heading(s.title, t))
        .child(h_flex().flex_none().gap(8).items_center().text_size(11.5)
          .child(h.tag(label, t[color]))
          .child(div().text_color(r.kept ? t.accent : t.dim).child(r.kept ? "in the review" : "not in the review")))
        .child(this.section(`qa-exp-${s.id}`, "Expected", s.expected, t))
        .child(this.section(`qa-ev-${s.id}`, s.status === "blocked" ? "What it needs" : "Evidence", s.evidence, t))
        .child(h_flex().flex_none().justify_end()
          .child(r.kept
            ? h.quiet(div().id(`qa-out-${s.id}`), t).text_size(12).on_click((_e, cx) => { this.toggle(); cx.notify(); }).child("Take out")
            : h.button(`qa-add-${s.id}`, "Add to review", t, () => this.toggle(), true)));
    }
    const { steps, summary } = this.report;
    const counts = countsOf(this.report);
    const tags = [["pass", "passed"], ["fail", "failed"], ["blocked", "blocked"]].filter(([, word]) => counts[word])
      .map(([status, word]) => h.tag(`${counts[word]} ${word}`, t[RESULT[status][1]]));
    const note = qaNoteOf(this.report, this.mine, this.entry);
    const reviewed = Boolean((this.demo ? DEMO_REVIEWS : shared("prs.reviews") ?? {})[this.url]);
    return pane.child(h.heading("Overview", t))
      .when(Boolean(summary.trim()), (el) => el.child(h.prose("qa-summary", summary, t)))
      .when(tags.length > 0, (el) => el.child(h_flex().flex_none().gap(8).items_center().children(tags)))
      .when(this.unreadable > 0, (el) => el.child(div().flex_none().text_size(11.5).text_color(t.dim).child(`${plural(this.unreadable, "step")} unreadable, left out`)))
      .when(!steps.length, (el) => el.child(div().flex_none().text_color(t.dim).child("The agent found no step to walk.")))
      .when(steps.length > 0, (el) => el
        .child(v_flex().flex_none().rounded(8).border_1().border_color(t.border).overflow_hidden()
          .child(h_flex().h(32).flex_none().px(10).items_center().bg(t.raised).border_b(1).border_color(t.border).text_size(11.5)
            .child(div().text_color(t.foreground).font_semibold().child("In the review")))
          .child(div().px(12).py(10).child(note ? h.prose("qa-note", note, t)
            : div().text_color(t.dim).child("No step is added. a on a step adds it to the body of the agent review."))))
        .child(div().flex_none().text_size(11.5).text_color(t.dim)
          .child(reviewed ? `Goes in the body when you submit the agent review (${shift()}R in the list)` : "This pull request has no agent review: y copies the report")));
  }
}
