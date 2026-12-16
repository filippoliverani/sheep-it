// The address review dialog's right pane: the selected comment, the Overview, and the pinned row's Run fixes, fix
// run, failed run, check and Submit. `Address` builds it with itself and the host, whose widgets it borrows.
import { div } from "gpui-kit";
import { v_flex, h_flex, Textarea } from "gpui-base";
import { shared } from "herdr";
import { config } from "./settings.js";
import { spanOf, plural } from "./review.js";
import { rerequestOf, patchFiles, short, replies } from "./address.js";
import { canChoose, CHOICES, STARTED, bare, plansOf, conversationOf, submitOf } from "./answers.js";
import { elide } from "./drafts.js";
import { hunkRows, langOf } from "./code.js";
import { shift } from "./keys.js";

const VERDICT = { confirmed: ["confirmed", "muted"], refuted: ["refuted", "muted"], unproven: ["unproven", "ansi3"], none: ["nothing to check", "dim"] };
const HUNK_LINES = 8;

export const placeOf = (d) => (d.comment.kind === "thread" ? `${elide(d.comment.path ?? "")}${d.comment.line ? `:${d.comment.line}` : ""}` : d.comment.kind === "review" ? `${d.comment.author}'s review` : d.comment.author);

export class AddressPanes {
  constructor(dialog, host) {
    this.dialog = dialog;
    this.host = host;
  }

  title(text, t) {
    return div().flex_none().min_w(0).truncate().text_size(15.5).font_semibold().text_color(t.foreground).child(bare(text));
  }

  // One line of a list: a 14px mark, the text, then its places in mono (or plain words, `plainWhere`).
  line(mark, color, text, where, t, tone = "foreground", plainWhere = false) {
    const h = this.host;
    return h_flex().flex_none().gap(8).items_center()
      .child(div().w(14).flex_none().text_center().text_color(t[color]).child(mark))
      .child(div().flex_none().text_color(t[tone]).child(text))
      .when(Boolean(where), (el) => el.child((plainWhere ? div() : h.mono(div())).min_w(0).truncate().text_size(11).text_color(t.dim).child(where ?? "")));
  }

  button(id, label, hint, state, t, onClick) {
    return h_flex().flex_none().gap(10).items_center().pt(4)
      .child(h_flex().id(id).flex_none().h(32).px(14).gap(8).items_center().rounded(7).font_semibold()
        .bg(state === "refused" ? t.raised : state === "asking" ? t.ansi3 : t.solid).text_color(state === "refused" ? t.dim : t.solid_foreground)
        .when(state !== "refused", (el) => el.cursor_pointer().on_click((_e, cx) => { onClick(cx); cx.notify(); }))
        .child(label))
      .child(div().text_size(11.5).text_color(t.dim).child(hint));
  }

  // A box with a raised header: the reply, the fix plan, the fix, the conversation comment.
  textBox(name, where, state, actions, body, t, on = false) {
    return v_flex().flex_none().rounded(8).border_1().border_color(on ? t.accent : t.border).overflow_hidden()
      .child(h_flex().h(32).flex_none().px(10).gap(8).items_center().bg(t.raised).border_b(1).border_color(t.border).text_size(11.5)
        .child(div().flex_none().text_color(t.foreground).font_semibold().child(name))
        .child(div().flex_none().min_w(0).truncate().text_color(t.dim).child(where))
        .child(div().flex_1())
        .when(Boolean(state), (el) => el.child(div().flex_none().text_color(t[state?.[1] ?? "dim"]).child(state?.[0] ?? "")))
        .when(Boolean(state) && actions.length > 0, (el) => el.child(div().flex_none().w(1).h(14).bg(t.border)))
        .when(actions.length > 0, (el) => el.child(h_flex().flex_none().gap(12).children(actions))))
      .child(body);
  }

  textAction(id, label, color, t, onClick) {
    return div().id(id).flex_none().cursor_pointer().text_color(color).on_click((_e, cx) => { onClick(cx); cx.notify(); }).child(label);
  }

  editActions(t) {
    const d = this.dialog;
    return this.host.editActions(t, `ad-${d.editing.id}-${d.editing.field}`, d.discarding, () => d.saveEdit(), () => d.cancelEdit());
  }

  editor(t) {
    return this.host.mono(div().flex_none().m(10).rounded(6).border_1().border_color(t.input).bg(t.background).p(6).text_size(12)).child(Textarea.new(this.dialog.editing.state));
  }

  code(hunk, path, t) {
    return v_flex().flex_none().rounded(8).border_1().border_color(t.border).overflow_hidden()
      .child(this.host.mono(v_flex().flex_none().py(2).bg(t.background).text_size(11.5)).children(hunkRows(hunk, HUNK_LINES).map((row) => this.host.codeRow(row, langOf(path), t))));
  }

  // A changed file of the live diff: its name over each of its hunks.
  fileDiff(f, t) {
    return v_flex().flex_none().gap(4)
      .child(this.host.mono(div().text_size(11).text_color(t.muted)).child(f.path))
      .children(f.hunks.map((hunk) => this.code(hunk, f.path, t)));
  }

  pane(r, stage, tally, t) {
    const pane = v_flex().id(`ad-pane-${r.id}`).flex_1().min_w(0).h_full().p(14).gap(12).border_l(1).border_color(t.border)
      .overflow_y_scrollbar().track_scroll(this.dialog.paneScroll).text_size(12.5).text_color(t.foreground);
    if (r.kind === "pinned") {
      if (stage === "fixing") return this.fixingPane(pane, t);
      if (stage === "fix-failed") return this.failedPane(pane, t);
      if (this.dialog.submitting()) return this.submitPane(pane, stage, tally, t);
      return this.runFixesPane(pane, tally, t);
    }
    if (r.kind === "overview") return stage === "checking" || stage === "submitted" ? this.checkPane(pane, t) : this.overviewPane(pane, tally, t);
    return this.commentPane(pane, r, stage, t);
  }

  overviewPane(pane, tally, t) {
    const d = this.dialog.decisions();
    const places = (choice) => d.filter((x) => x.choice === choice).map(placeOf).join("  ");
    const u = this.dialog.unread;
    return pane.child(this.title("Overview", t))
      .child(this.host.prose("ad-summary", this.dialog.triage.summary, t))
      .child(v_flex().flex_none().gap(6)
        .when(tally.fix > 0, (el) => el.child(this.line("◆", "accent", `${tally.fix} to fix`, places("fix"), t)))
        .when(tally.reply > 0, (el) => el.child(this.line("◇", "muted", `${tally.reply} reply only`, places("reply"), t)))
        .when(tally.skip > 0, (el) => el.child(this.line("✗", "dim", `${tally.skip} skipped`, places("skip"), t, "muted"))))
      .when(u.unanswered > 0, (el) => el.child(div().flex_none().text_size(11.5).text_color(t.ansi3).child(`${plural(u.unanswered, "comment")} the agent did not answer`)))
      .when(u.unreadable > 0, (el) => el.child(div().flex_none().text_size(11.5).text_color(t.ansi3).child(`${plural(u.unreadable, "answer")} unreadable, left out`)))
      .child(div().flex_none().text_size(11.5).text_color(t.dim).child("The choices are the agent's suggestions until you change them. Nothing is fixed, pushed or posted from here."));
  }

  choices(r, stage, t) {
    const d = r.decision;
    const started = STARTED.includes(stage);
    const locked = started && d.choice === "fix";
    const done = stage === "submitted";
    return h_flex().flex_none().gap(8).items_center()
      .children(CHOICES.map(([value, label], k) => {
        const on = d.choice === value;
        const can = !done && canChoose(d, value, started);
        return h_flex().id(`ad-choice-${value}`).flex_none().h(30).px(12).gap(8).items_center().rounded(7).border_1()
          .border_color(on && !locked && !done ? t.accent : t.border).when(on, (el) => el.bg(t.selected))
          .when(can, (el) => el.cursor_pointer().on_click((_e, cx) => { this.dialog.choose(r, value); cx.notify(); }))
          .child(div().text_size(11).text_color(t.dim).child(String(k + 1)))
          .child(div().text_color(on ? t.foreground : can ? t.muted : t.dim).child(label))
          .when(value === d.proposed.choice && !locked && !done, (el) => el.child(div().text_size(11).text_color(t.dim).child("suggested")));
      }))
      .when(locked && !done, (el) => el.child(div().text_size(11.5).text_color(t.dim).child(`Fixed: the choice is locked. ${shift()}D throws the fixes away.`)));
  }

  said(d, t) {
    const h = this.host;
    const c = d.comment;
    if (c.kind === "thread") {
      const hint = this.dialog.demo || config.editor ? "⏎ opens it in your editor" : "Set editor in config.js to open files";
      return h.threadCard(t, { path: c.path, line: c.line, hunk: c.hunk, comments: c.thread }, `ad-${d.id}`, { at: c.line ?? null, hint });
    }
    return v_flex().flex_none().rounded(8).border_1().border_color(t.border).overflow_hidden()
      .child(h_flex().h(32).flex_none().px(10).items_center().bg(t.raised).border_b(1).border_color(t.border)
        .child(h.byline(c.author, c.kind === "review" ? "reviewed" : "commented", c.at, t, c.bot)))
      .child(div().px(12).py(10).child(h.prose(`ad-said-${d.id}`, c.body, t)));
  }

  check(d, t) {
    const [label, color] = VERDICT[d.verdict];
    return v_flex().flex_none().gap(6)
      .child(h_flex().flex_none().gap(8).items_center().text_size(11.5).text_color(t.dim).child(this.host.tag(label, t[color])).child("the agent's check"))
      .child(this.host.prose(`ad-ev-${d.id}`, d.evidence || "No evidence given.", t, langOf(d.comment.path ?? "")));
  }

  replyBox(r, stage, t) {
    const h = this.host;
    const d = r.decision;
    const can = this.dialog.allowed(r);
    const editing = this.dialog.editing?.id === r.id && this.dialog.editing.field === "reply";
    const skipped = d.choice === "skip";
    const done = stage === "submitted";
    const where = skipped ? "not posted" : d.comment.kind === "thread" ? "in the thread" : "in the one conversation comment, under a quote";
    const edited = d.reply !== d.proposed.reply;
    const actions = editing ? this.editActions(t) : skipped ? [] : [
      can.includes("reply") && this.textAction(`ad-${r.id}-edit`, "Edit", t.accent, t, () => this.dialog.act(r, "reply")),
      can.includes("proposed") && this.textAction(`ad-${r.id}-proposed`, "Use proposal", t.accent, t, () => this.dialog.act(r, "proposed")),
    ].filter(Boolean);
    const state = editing ? ["✎ Editing", "accent"] : edited && !skipped && !done ? ["✎ Edited", "accent"] : null;
    const text = String(d.reply ?? "").trim();
    const body = editing ? this.editor(t) : v_flex().px(12).py(10).gap(10)
      .child(text ? (skipped ? h.plain(`ad-reply-${r.id}`, d.reply, t.dim) : h.prose(`ad-reply-${r.id}`, d.reply, t))
        : div().text_color(t.dim).child(skipped ? "No reply was proposed." : "No reply yet: e writes one."))
      .when(d.aside && edited, (el) => el.child(this.proposal(`ad-prop-${r.id}`, d.proposed.reply || "No reply.", t)));
    return this.textBox("Reply", done && !skipped ? "as posted" : where, state, actions, body, t, editing);
  }

  planBox(r, stage, t) {
    const h = this.host;
    const d = r.decision;
    const editing = this.dialog.editing?.id === r.id && this.dialog.editing.field === "plan";
    const started = STARTED.includes(stage);
    const actions = editing ? this.editActions(t) : started || !this.dialog.allowed(r).includes("plan") ? [] : [this.textAction(`ad-${r.id}-plan`, "Edit", t.accent, t, () => this.dialog.act(r, "plan"))];
    const text = String(d.plan ?? "").trim();
    const body = editing ? this.editor(t) : v_flex().px(12).py(10).gap(10)
      .child(text ? h.prose(`ad-plan-${r.id}`, d.plan, t) : div().text_color(t.ansi3).child("No plan yet: p writes one. Fixes cannot run without it."))
      .when(d.aside && d.plan !== d.proposed.plan, (el) => el.child(this.proposal(`ad-prop-plan-${r.id}`, d.proposed.plan || "No plan.", t)));
    return this.textBox("Fix plan", started ? "sent to the fix run" : "goes to the fix run as written", editing ? ["✎ Editing", "accent"] : null, actions, body, t, editing);
  }

  // Under a carried-over text the person changed: what the new triage proposes instead.
  proposal(id, text, t) {
    return v_flex().gap(4).pt(8).border_t(1).border_color(t.border)
      .child(div().text_size(11).text_color(t.dim).child("This triage proposes"))
      .child(this.host.plain(id, text, t.muted));
  }

  fixBox(r, t) {
    const f = r.fixed;
    const files = patchFiles(this.dialog.patch).filter((x) => f.files.includes(x.path));
    return this.textBox("Fix", f.files.map((p) => elide(p)).join("  "), f.status === "fixed" ? ["✓ Fixed", "ansi2"] : ["! Not fixed", "ansi1"], [],
      v_flex().px(12).py(10).gap(10).child(this.host.prose(`ad-fix-${r.id}`, f.summary || "No summary.", t)).children(files.map((x) => this.fileDiff(x, t))), t);
  }

  carried(r, t) {
    return h_flex().flex_none().px(10).py(6).gap(6).items_center().rounded(7).bg(t.raised).text_size(11.5)
      .child(div().flex_none().text_color(t.ansi3).child("!"))
      .child(div().flex_none().text_color(t.foreground).child("Your earlier decision, carried over"))
      .child(div().flex_1().min_w(0).truncate().text_color(t.dim).child("Check it against this triage."))
      .child(this.textAction(`ad-${r.id}-keep`, "Keep mine", t.accent, t, () => this.dialog.act(r, "keep")))
      .child(this.textAction(`ad-${r.id}-use`, "Use proposal", t.accent, t, () => this.dialog.act(r, "proposed")));
  }

  commentPane(pane, r, stage, t) {
    const d = r.decision;
    const checked = Boolean(r.fixed);
    return pane.child(this.title(d.title, t))
      .child(this.choices(r, stage, t))
      .when(d.aside, (el) => el.child(this.carried(r, t)))
      .when(checked, (el) => el.child(this.fixBox(r, t)).child(this.replyBox(r, stage, t)))
      .child(this.said(d, t))
      .child(this.check(d, t))
      .when(!checked, (el) => el.child(this.replyBox(r, stage, t)))
      .when(d.choice === "fix", (el) => el.child(this.planBox(r, stage, t)));
  }

  runFixesPane(pane, tally, t) {
    const fixes = this.dialog.decisions().filter((d) => d.choice === "fix");
    const got = plansOf(this.dialog.decisions());
    const asking = this.dialog.asking === "run";
    return pane.child(this.title("Run fixes", t))
      .child(div().flex_none().text_size(11.5).text_color(t.dim).child("One headless run fixes these together, test-first, and folds each fix into the commit that introduced the code. Nothing is pushed or posted."))
      .child(v_flex().flex_none().gap(6)
        .children(fixes.map((d) => {
          const planned = Boolean(String(d.plan ?? "").trim());
          return this.line("◆", planned ? "accent" : "ansi3", bare(d.title), planned ? placeOf(d) : "no plan: p writes one", t, planned ? "foreground" : "ansi3", !planned);
        }))
        .when(tally.reply > 0, (el) => el.child(this.line("◇", "muted", `${tally.reply} reply only, posted at Submit`, null, t, "muted")))
        .when(tally.skip > 0, (el) => el.child(this.line("✗", "dim", `${tally.skip} skipped`, null, t, "muted"))))
      .child(got.error
        ? this.button("ad-run", `Run fixes on ${plural(tally.fix, "comment")}`, got.error, "refused", t, () => {})
        : this.button("ad-run", asking ? "⏎ again to start" : `Run fixes on ${plural(tally.fix, "comment")}`, asking ? "esc cancels" : "⏎", asking ? "asking" : "ready", t,
          (cx) => { if (this.dialog.asking === "run") { this.dialog.asking = null; this.dialog.startFix(cx); } else this.dialog.first(); }));
  }

  fixingPane(pane, t) {
    const e = this.dialog.index;
    return pane.child(h_flex().flex_none().gap(8).items_center().child(this.host.glyph({ glyph: "spinner" }, 14, t))
      .child(this.title(`Fixing ${plural(e.asked ?? 0, "comment")} on #${this.dialog.item.number} · ${spanOf(Date.now() - e.started)}`, t)))
      .child(div().flex_none().text_color(t.dim).child("The agent works in the worktree, in the background, and commits without pushing. This turns into the fixes to check when it is ready. You can close it: a toast says when it is ready."))
      .child(v_flex().flex_none().gap(6).children(this.dialog.decisions().filter((d) => d.choice === "fix").map((d) => this.line("◆", "accent", bare(d.title), placeOf(d), t))))
      .child(div().flex_none().text_size(11.5).text_color(t.dim).child("Replies can still be edited while it runs. The choices are locked until it ends."));
  }

  failedPane(pane, t) {
    const e = this.dialog.index;
    const s = this.dialog.state;
    const moved = s && (s.head !== e.head || s.dirty);
    return pane.child(h_flex().flex_none().gap(8).items_center().child(div().flex_none().text_color(t.ansi1).child("!"))
      .child(this.title(`The fix run failed: ${e.reason ?? "no reason given"}`, t)))
      .child(div().flex_none().text_color(t.dim).child("Nothing was pushed or posted. Your decisions are kept."))
      .when(Boolean(moved), (el) => el.child(h_flex().flex_none().px(10).py(6).gap(6).items_center().rounded(7).bg(t.raised).text_size(11.5)
        .child(div().flex_none().text_color(t.ansi3).child("!"))
        .child(div().flex_none().text_color(t.foreground).child("The worktree is not where the run started"))
        .child(div().flex_1().min_w(0).truncate().text_color(t.dim)
          .child(`at ${short(s?.head)}${s?.head !== e.head ? `, past ${short(e.head)}` : ""}${s?.dirty ? ", with uncommitted changes" : ""}`))))
      .child(v_flex().flex_none().gap(6)
        .when(Boolean(e.session), (el) => el.child(h_flex().gap(8)
          .child(div().w(130).flex_none().child(this.textAction("ad-resume", "Resume the session", t.accent, t, () => this.dialog.resume())))
          .child(div().text_color(t.dim).child("t · finish the fixes with the agent in a terminal, then come back"))))
        .child(h_flex().gap(8)
          .child(div().w(130).flex_none().child(this.textAction("ad-discard", "Throw it away", t.ansi1, t, () => { if (this.dialog.canDiscard()) this.dialog.asking = "discard"; })))
          .child(div().text_color(t.dim).child(`${shift()}D · reset the worktree to ${short(e.head)}, then Run fixes again`))));
  }

  checkPane(pane, t) {
    const rep = this.dialog.report;
    const e = this.dialog.index;
    const s = this.dialog.state;
    const files = patchFiles(this.dialog.patch);
    const fixed = this.dialog.decisions().filter((d) => rep?.items.find((i) => i.id === d.id)?.status === "fixed");
    const notFixed = this.dialog.decisions().filter((d) => rep?.items.find((i) => i.id === d.id)?.status === "not-fixed");
    const lastLines = (text, n) => String(text ?? "").split("\n").filter((l) => l.trim()).slice(-n);
    if (!rep) return pane.child(this.title("Overview", t)).child(div().flex_none().text_color(t.dim).child("The fix run's report could not be read."));
    return pane.child(this.title("Overview", t))
      .child(this.host.prose("ad-report", rep.summary, t))
      .when(Boolean(s && e.fixed && s.head !== e.fixed), (el) => el.child(h_flex().flex_none().px(10).py(6).gap(6).items_center().rounded(7).bg(t.raised).text_size(11.5)
        .child(div().flex_none().text_color(t.ansi3).child("!"))
        .child(div().flex_none().text_color(t.foreground).child(`Tests not run since HEAD moved from ${short(e.fixed)} to ${short(s?.head)}`))))
      .child(v_flex().flex_none().gap(6)
        .child(rep.tests.passed
          ? this.line("✓", "ansi2", `${rep.tests.command} passed`, lastLines(rep.tests.output, 1)[0] ?? "", t)
          : this.line("✗", "ansi1", `${rep.tests.command} failed`, null, t, "ansi1"))
        .when(!rep.tests.passed, (el) => el.child(this.host.prose("ad-tests", `\`\`\`\n${lastLines(rep.tests.output, 8).join("\n")}\n\`\`\``, t)))
        .when(fixed.length > 0, (el) => el.child(this.line("✓", "ansi2", `${fixed.length} fixed`, fixed.map(placeOf).join("  "), t)))
        .when(notFixed.length > 0, (el) => el.child(this.line("!", "ansi1", `${notFixed.length} not fixed`, notFixed.map(placeOf).join("  "), t, "ansi1")))
        .child(this.line("✓", "ansi2", "Commits rewritten, none pushed", `${short(e.head)} → ${short(s?.head ?? e.fixed)}`, t)))
      .child(h_flex().flex_none().gap(12).items_center().text_size(11.5)
        .child(div().font_semibold().text_size(13).text_color(t.foreground).child("What changed"))
        .child(div().text_color(t.dim).child(`${plural(files.length, "file")} since ${short(e.head)}`))
        .child(div().flex_1())
        .when(Boolean(e.session), (el) => el.child(this.textAction("ad-check-resume", "Resume the session", t.accent, t, () => this.dialog.resume())))
        .when(this.dialog.canDiscard(), (el) => el.child(this.textAction("ad-check-discard", "Throw the fixes away", t.ansi1, t, () => { this.dialog.asking = "discard"; }))))
      .children(files.map((f) => this.fileDiff(f, t)));
  }

  submitPane(pane, stage, tally, t) {
    const h = this.host;
    const done = stage === "submitted";
    const sent = this.dialog.mine.submitted ?? null;
    const failed = sent?.failed ?? null;
    const d = this.dialog.decisions();
    const fixing = tally.fix > 0;
    const threads = d.filter((x) => x.comment.kind === "thread" && x.choice !== "skip" && String(x.reply ?? "").trim());
    const conversation = conversationOf(d);
    const answered = d.filter((x) => x.comment.kind !== "thread" && x.choice !== "skip" && String(x.reply ?? "").trim());
    const asked = rerequestOf(this.dialog.reviewers, this.dialog.demo ? "me" : shared("prs.data")?.me ?? "");
    const rerequest = this.dialog.mine.rerequest !== false;
    const got = done ? null : submitOf(this.dialog.submitArgs());
    const refused = got?.error ?? null;
    const stateOf = (stepName, landed) => (landed ? "done" : failed?.step === stepName ? "failed" : "todo");
    let k = 0;
    const step = (state, text, where, extra = null, mono = true) => {
      const n = state === "skip" ? "–" : String(++k);
      return h_flex().flex_none().gap(8).items_center()
        .child(div().w(14).flex_none().text_center().text_color(state === "done" ? t.ansi2 : state === "failed" ? t.ansi1 : t.dim).child(state === "done" ? "✓" : state === "failed" ? "!" : n))
        .child(div().flex_none().text_color(state === "done" ? t.muted : state === "failed" ? t.ansi1 : state === "skip" ? t.muted : t.foreground).child(text))
        .when(Boolean(where), (el) => el.child((mono ? h.mono(div()) : div()).min_w(0).truncate().text_size(11).text_color(t.dim).child(where ?? "")))
        .when(Boolean(extra), (el) => el.child(div().flex_1()).child(extra));
    };
    const target = this.dialog.pushTarget();
    const pushState = stateOf("push", Boolean(sent?.pushed));
    const replyState = stateOf("reply", threads.length > 0 && threads.every((x) => sent?.replies?.includes(x.id)));
    const left = threads.filter((x) => !sent?.replies?.includes(x.id));
    const whom = answered.map((x) => (x.comment.kind === "review" ? `${x.comment.author}'s review` : null)).filter(Boolean);
    const others = answered.length - whom.length;
    const answering = [...whom, others && plural(others, "comment")].filter(Boolean).join(" and ");
    const toggle = !done && asked.request.length > 0 && !sent?.requested
      ? this.textAction("ad-rerequest", rerequest ? "Don't re-request" : `Re-request ${asked.request.join(", ")}`, t.accent, t, () => { this.dialog.mine = { ...this.dialog.mine, rerequest: !rerequest }; this.dialog.save(); })
      : null;
    const steps = [
      fixing
        ? step(pushState, pushState === "done" ? `Force-pushed the fixes to ${target}` : `Force-push the fixes to ${target}`,
          pushState === "done" ? short(sent.pushed) : pushState === "failed" ? failed.reason : `only if it is still at ${short(this.dialog.index.head)}`, null, false)
        : step("skip", "No push: nothing is set to Fix", null),
      threads.length > 0 && (replyState === "failed"
        ? step("failed", `Posted ${threads.length - left.length} of ${replies(threads.length)}: ${failed.reason}`, `left: ${left.map(placeOf).join("  ")}`)
        : step(replyState, `${replyState === "done" ? "Posted" : "Post"} ${replies(threads.length)} in their threads`, threads.map(placeOf).join("  "))),
      conversation && v_flex().flex_none().gap(6)
        .child(step(stateOf("comment", Boolean(sent?.comment)), `${sent?.comment ? "Posted" : "Post"} 1 conversation comment answering ${answering}`, failed?.step === "comment" ? failed.reason : null, null, false))
        .child(div().pl(22).child(this.textBox("Conversation comment", sent?.comment || done ? "as posted" : "as it will be posted", null, [], div().px(12).py(10).child(h.prose("ad-conv", conversation, t)), t))),
      sent?.requested
        ? step("done", `Re-requested review from ${sent.requested.join(", ")}`, null)
        : !asked.request.length ? step("skip", "No one to re-request", asked.bots.length ? `not asked: ${asked.bots.map((b) => `${b} (bot)`).join(", ")}` : null, null, false)
          : !rerequest ? step("skip", "No re-request", null, toggle)
            : step(stateOf("request", false), `Re-request review from ${asked.request.join(", ")}`, failed?.step === "request" ? failed.reason : asked.bots.length ? `not asked: ${asked.bots.map((b) => `${b} (bot)`).join(", ")}` : null, toggle, false),
    ].filter(Boolean);
    const noReply = d.filter((x) => x.choice !== "skip" && !String(x.reply ?? "").trim());
    const notFixed = this.dialog.report ? d.filter((x) => this.dialog.report.items.find((i) => i.id === x.id)?.status === "not-fixed") : [];
    const skipped = d.filter((x) => x.choice === "skip");
    const jump = (id, list) => (list.length ? h_flex().id(id).flex_none().cursor_pointer().on_click((_e, cx) => { this.dialog.pick(list[0].id); cx.notify(); }) : h_flex().flex_none());
    const asking = this.dialog.asking === "submit";
    const label = got?.label ?? "Push and post";
    const kept = [sent?.pushed && "the push", sent?.replies?.length && `${replies(sent.replies.length)}`, sent?.comment && "the comment"].filter(Boolean);
    const hint = refused ?? (asking ? "esc cancels" : label === "Retry the rest" && kept.length ? `⏎ · ${kept.join(" and ")} ${kept.length === 1 && !String(kept[0]).endsWith("replies") ? "is" : "are"} not sent again` : "⏎");
    return pane.child(this.title(done ? `Addressed ${spanOf(Date.now() - (sent?.at ?? 0))} ago` : "Submit", t))
      .child(div().flex_none().text_size(11.5).text_color(t.dim).child(done ? "Everything below reached GitHub. o opens the pull request."
        : fixing ? `Push the fixes, then post the replies and one comment on #${this.dialog.item.number}, in this order. Nothing reaches GitHub until you confirm.`
          : `Post the replies and one comment on #${this.dialog.item.number}, in this order. Nothing reaches GitHub until you confirm.`))
      .child(v_flex().flex_none().gap(8).children(steps))
      .when(!done, (el) => el.child(v_flex().flex_none().gap(6)
        .when(noReply.length > 0, (el) => el.child(jump("ad-noreply", noReply).child(this.line("○", "ansi3", `${noReply.length} with no reply written, left unanswered`, noReply.map(placeOf).join("  "), t, "ansi3"))))
        .when(notFixed.length > 0, (el) => el.child(jump("ad-notfixed", notFixed).child(this.line("○", "ansi3", `${notFixed.length} not fixed: check ${notFixed.length === 1 ? "its reply" : "their replies"}`, notFixed.map(placeOf).join("  "), t, "ansi3"))))
        .when(skipped.length > 0, (el) => el.child(this.line("✗", "dim", `${skipped.length} skipped, left unanswered`, skipped.map(placeOf).join("  "), t, "muted")))))
      .when(!done && Boolean(got?.warn), (el) => el.child(h_flex().flex_none().px(10).py(6).gap(6).items_center().rounded(7).bg(t.raised).text_size(11.5)
        .child(div().flex_none().text_color(t.ansi3).child("!")).child(div().flex_none().text_color(t.foreground).child(got?.warn ?? ""))))
      .when(!done, (el) => el.child(refused
        ? this.button("ad-post", label, refused, "refused", t, () => {})
        : this.button("ad-post", asking ? (got.push ? "⏎ again to push and post" : "⏎ again to post") : label, hint, asking ? "asking" : "ready", t,
          (cx) => { if (this.dialog.asking === "submit") { this.dialog.asking = null; this.dialog.post(cx); } else this.dialog.first(); })));
  }
}
