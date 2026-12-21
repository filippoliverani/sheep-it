// The address review dialog: the comments others left on your pull request on the left, the selected one on the right,
// one fix run, and one Submit that pushes and posts. `Prs` builds it for props `{ address: <url> }` and lends it its
// widgets and chrome (`dialogHead`, `keyFooter`, `runPane`, `threadCard`, `box`, `prose`, `plain`, `tag`, `mono`, `codeRow`).
import { div } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle, TextareaState } from "gpui-base";
import { shared, setShared, notify, run, spaces, panes, exec, readTextFile } from "herdr";
import { config } from "./settings.js";
import { fill, spanOf, plural } from "./review.js";
import { triageOf, fixOf, short, replies, DEMO_ADDRESS, DEMO_COMMENTS, DEMO_TRIAGE, DEMO_FIX, DEMO_FIX_PATCH } from "./address.js";
import { decisionsOf, chose, canChoose, CHOICES, STARTED, bare, outlineOf, tallyOf, stageOf, discardableOf, stepsOf, startOf, plansOf, submitOf, answersFor } from "./answers.js";
import { runFiles, worktreeState, upstreamOf, diffSince, resetTo, push, postComment, requestReviews, addressInput, commitsSince } from "./runs.js";
import { itemOf } from "./review-view.js";
import { AddressPanes, placeOf } from "./address-panes.js";
import { elide, keptOnLeave } from "./drafts.js";
import { spaceAt, reply } from "./data.js";
import { mac, shift, shifted, confirmLine } from "./keys.js";

const MARK = { fix: ["◆", "accent"], reply: ["◇", "muted"], skip: ["✗", "dim"], fixed: ["✓", "ansi2"], "not-fixed": ["!", "ansi1"] };
// How often the dialog reads `prs.address` to follow its run; the list and the badge copy do the scanning.
const FOLLOW_MS = 5000;

export class Address {
  constructor(host, url, demo) {
    this.host = host;
    this.url = url;
    this.demo = demo;
    this.item = itemOf(url, demo);
    this.index = null;
    this.triage = null;
    this.unread = { unreadable: 0, unanswered: 0 };
    this.mine = null;
    this.report = null;
    this.patch = "";
    this.state = null;
    this.upstream = null;
    this.reviewers = [];
    this.since = null;
    this.error = null;
    this.at = "overview";
    this.wanted = host.wanted;
    this.editing = null;
    this.discarding = false;
    this.asking = null;
    this.outlineScroll = ScrollHandle.new();
    this.paneScroll = ScrollHandle.new();
    this.panes = new AddressPanes(this, host);
  }

  init(cx) {
    if (this.demo) {
      this.index = DEMO_ADDRESS[this.url] ?? DEMO_ADDRESS["https://example.com/pr/4"];
      const got = triageOf({ code: "0", stdout: JSON.stringify(DEMO_TRIAGE), stderr: null, out: null }, DEMO_COMMENTS);
      this.triage = got.triage;
      this.mine = answersFor(null, this.triageEntry().run, this.triage);
      if (this.index.kind === "fix") {
        this.report = fixOf({ code: "0", stdout: JSON.stringify(DEMO_FIX), stderr: null, out: null }, plansOf(this.decisions()).plans ?? []).report;
        this.patch = DEMO_FIX_PATCH;
      }
      this.state = { head: this.index.fixed ?? this.index.head, dirty: false };
      this.upstream = { branch: this.item.branch, remote: "origin", pushRemote: null, merge: `refs/heads/${this.item.branch}` };
      this.reviewers = [{ author: { login: "alice", __typename: "User" }, state: "CHANGES_REQUESTED", submittedAt: "2026-12-01T10:30:00Z" },
        { author: { login: "review-bot", __typename: "Bot" }, state: "COMMENTED", submittedAt: "2026-12-01T09:00:00Z" }];
      return this.pick(this.wanted ?? this.opening());
    }
    this.reload(cx);
    cx.timer.every(FOLLOW_MS, (cx) => this.follow(cx));
  }

  // A box open when the reload starts opens again on its saved text, if its comment can still take it.
  reload(cx) {
    this.loading = true;
    const was = this.editing && { id: this.editing.id, field: this.editing.field };
    cx.spawn(async (cx) => {
      try { await this.load(); } catch (e) { this.error = String(e?.message ?? e); }
      this.loading = false;
      const row = was && !this.error && this.rows().find((r) => r.id === was.id);
      if (row) this.act(row, was.field);
      cx.notify();
    });
  }

  // Follows the run in `prs.address`: a running one ticks its minutes, a finished, failed or replaced one loads again,
  // and while fixes wait to be checked the worktree is read again, in case the person changed it in the session.
  follow(cx) {
    if (this.loading) return;
    const now = shared("prs.address")?.[this.url];
    if (!now) return;
    if (now.run === this.index?.run && now.status === this.index?.status) {
      if (now.status === "running") cx.notify();
      else if (now.kind === "fix" && !this.asking && !this.host.busy) cx.spawn(async (cx) => { await this.readWorktree().catch(() => {}); cx.notify(); });
      return;
    }
    this.reload(cx);
    cx.notify();
  }

  triageEntry() {
    return this.index?.kind === "fix" ? this.index.triage : this.index;
  }

  // An open edit is saved first, before `prs.answers` is read: a new triage then carries it over as touched.
  async load() {
    this.leaveEdit();
    this.error = null;
    const entry = shared("prs.address")?.[this.url];
    if (!entry) throw new Error("This pull request has no address review.");
    const stageWas = this.triage ? this.stage() : null;
    this.index = entry;
    this.asking = null;
    const t = this.triageEntry();
    if (t?.status !== "ready") {
      this.triage = null;
      return;
    }
    const comments = JSON.parse((await readTextFile(`${t.dir}/comments.json`)) ?? "[]");
    const got = triageOf(await runFiles(t.dir), comments);
    if (!got.ok) throw new Error(got.reason);
    this.triage = got.triage;
    this.unread = { unreadable: got.unreadable, unanswered: got.unanswered };
    this.mine = answersFor(shared("prs.answers")?.[this.url] ?? null, t.run, this.triage);
    this.report = null;
    if (entry.kind === "fix" && entry.status === "ready") {
      const plans = JSON.parse((await readTextFile(`${entry.dir}/plans.json`)) ?? "{}").plans ?? [];
      const fixed = fixOf(await runFiles(entry.dir), plans);
      if (fixed.ok) this.report = fixed.report;
    }
    if (this.wanted || this.stage() !== stageWas) this.pick(this.wanted ?? this.opening());
    this.wanted = null;
    this.mine = { ...this.mine, opened: Date.now() };
    this.save();
    this.host.dock();
    await this.readWorktree();
    const raw = await addressInput(this.url).catch(() => null);
    this.reviewers = raw?.reviews?.nodes ?? [];
    if (this.item.head && this.item.head !== t.head) this.since = await commitsSince(this.item.repo, t.head, this.item.head);
  }

  async readWorktree() {
    const worktree = this.index?.worktree;
    if (!worktree) return;
    this.state = await worktreeState(worktree);
    this.upstream = await upstreamOf(worktree).catch(() => null);
    if (this.index.kind === "fix" && this.index.status !== "running") this.patch = await diffSince(worktree, this.index.head).catch(() => "");
  }

  close() {
    this.leaveEdit({ focus: false });
  }

  // The only writer of `prs.answers`.
  save() {
    if (this.demo) return;
    setShared("prs.answers", { ...shared("prs.answers"), [this.url]: this.mine });
  }

  change(id, what) {
    this.mine = chose(this.mine, id, what);
    this.save();
    if (this.demo) this.host.note = "Demo decisions are not kept";
  }

  stage() {
    return stageOf(this.index, this.mine);
  }

  decisions() {
    return this.triage ? decisionsOf(this.triage, this.mine) : [];
  }

  rows() {
    return outlineOf(this.decisions(), this.report).rows;
  }

  opening() {
    return startOf(this.rows(), this.stage());
  }

  selected() {
    if (this.at === "pinned") return { kind: "pinned", id: "pinned" };
    return this.rows().find((r) => r.id === this.at && r.kind !== "head") ?? this.rows()[0];
  }

  pick(id) {
    const saved = this.leaveEdit();
    this.at = id;
    this.asking = null;
    const at = this.rows().findIndex((r) => r.id === id);
    if (at >= 0) this.outlineScroll.scroll_to_item(at);
    if (saved) this.host.note = saved;
  }

  move(by) {
    const ids = [...this.rows().filter((r) => r.kind !== "head").map((r) => r.id), "pinned"];
    const at = Math.max(0, ids.indexOf(this.at));
    this.pick(ids[(at + by + ids.length) % ids.length]);
  }

  // What the selected comment allows, in this stage; the same list drives the keys, the footer and the text actions.
  allowed(r) {
    const stage = this.stage();
    if (r.kind !== "comment" || stage === "submitted") return [];
    const d = r.decision;
    const started = STARTED.includes(stage);
    return [
      ...CHOICES.filter(([c]) => canChoose(d, c, started)).length > 1 ? ["choose"] : [],
      d.choice !== "skip" && "reply",
      d.choice === "fix" && !started && "plan",
      d.aside && "keep",
      (d.touched || d.aside) && !(started && d.choice === "fix") && "proposed",
    ].filter(Boolean);
  }

  choose(r, choice) {
    if (r.kind !== "comment" || !this.allowed(r).includes("choose") || !canChoose(r.decision, choice, STARTED.includes(this.stage()))) return;
    this.change(r.id, { choice });
    if (choice === "fix" && !String(r.decision.plan ?? "").trim()) this.edit(r.id, "plan", "");
  }

  // Refused while a run loads: `load()` replaces the answers the edit would be saved into.
  // Opening the other box of a comment saves the one being edited first.
  edit(id, field, text) {
    if (this.loading) return;
    this.leaveEdit();
    this.host.note = null;
    this.asking = null;
    const state = TextareaState.new({ placeholder: field === "plan" ? "Fix plan…" : "Reply…", rows: 6 });
    state.set_auto_grow(6, 16);
    state.set_value(text);
    state.on("submit", (e, cx) => { if (e?.secondary) { this.saveEdit(); cx.notify(); } });
    state.focus();
    this.editing = { id, field, state, opened: text ?? "" };
    this.paneScroll.scroll_to_item(field === "plan" ? 99 : 4);
  }

  // ⌘⏎ or Save: the text as it stands.
  saveEdit() {
    if (!this.editing) return;
    const { id, field, state } = this.editing;
    const value = state.value();
    this.stopEdit();
    this.change(id, { [field]: value });
  }

  // Every way out of an edit but a discard: a changed text is saved, anything else changes nothing, so a look
  // at a reply does not mark it as yours. Returns the footer line that says where the text went, or null.
  leaveEdit({ focus = true } = {}) {
    if (!this.editing) return null;
    const { id, field, state, opened } = this.editing;
    const value = state.value();
    this.stopEdit(focus);
    if (!keptOnLeave(opened, value)) return null;
    this.change(id, { [field]: value });
    if (this.demo) return "Demo decisions are not kept";
    const d = this.decisions().find((x) => x.id === id);
    return `${field === "plan" ? "Fix plan" : "Reply"} saved${d ? ` on ${placeOf(d)}` : ""}`;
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

  act(r, action) {
    if (!this.allowed(r).includes(action)) return;
    const d = r.decision;
    if (action === "reply") return this.edit(r.id, "reply", d.reply);
    if (action === "plan") return this.edit(r.id, "plan", d.plan);
    if (action === "keep") return this.change(r.id, { keep: true });
    if (action === "proposed") return this.change(r.id, { use: "proposed" });
  }

  // ⏎ on a thread: its file in the configured editor, in the worktree.
  open(r) {
    const c = r.decision?.comment;
    if (c?.kind !== "thread" || !c.path) return;
    if (this.demo) return (this.host.note = "Demo reviews open nothing");
    if (!config.editor) return (this.host.note = "Set editor in config.js to open files");
    const worktree = this.index.worktree;
    const [cmd, ...args] = config.editor.map((a) => fill(a, { path: `${worktree}/${c.path}`, line: String(c.line ?? 1) }));
    exec(cmd, args, { cwd: worktree })
      .then((x) => { if (x.code !== 0) throw new Error((x.stderr || x.stdout).trim().split("\n")[0] || `exited with ${x.code}`); })
      .catch((e) => notify({ title: `${cmd} did not open ${c.path}`, body: String(e?.message ?? e), level: "error" }));
  }

  // t: the latest run's session, in a terminal tab in the worktree.
  resume() {
    if (this.demo) return (this.host.note = "Demo reviews resume nothing");
    const session = this.index?.session;
    if (!session) return (this.host.note = "This run has no session to resume");
    const worktree = this.index.worktree;
    const argv = config.address.resume.map((a) => fill(a, { session }));
    const space = spaceAt(worktree, spaces(), panes());
    if (space) {
      run("tab.new", { space: space.id, folder: worktree, argv });
      run("space.select", { id: space.id });
    } else run("space.new", { folder: worktree, name: `#${this.item.number} address`, argv });
    this.host.leave();
  }

  rerun(cx) {
    const carried = this.stage() === "submitted" ? 0 : this.decisions().filter((d) => d.touched).length;
    this.host.startRun("address", this.item, cx, {}, carried);
  }

  canDiscard() {
    return discardableOf(this.index, this.mine);
  }

  // ⇧D twice: the worktree back to the head the fix run started from, and the dialog back to deciding.
  discard(cx) {
    const host = this.host;
    if (host.busy || !this.canDiscard()) return;
    if (this.demo) return (host.note = "Demo reviews reset nothing");
    const { worktree, head, triage } = this.index;
    host.busy = `Resetting #${this.item.number} to ${short(head)}…`;
    cx.spawn(async (cx) => {
      try {
        await resetTo(worktree, head);
        host.track("prs.address", { [this.url]: triage });
        await this.load();
      } catch (e) {
        notify({ title: `#${this.item.number} was not reset`, body: String(e?.message ?? e), level: "error" });
      }
      host.busy = null;
      cx.notify();
    });
  }

  startFix(cx) {
    this.leaveEdit();
    const got = plansOf(this.decisions());
    if (got.error) return (this.host.note = got.error);
    this.host.startFix(this.item, cx, got.plans);
  }

  submitArgs() {
    return { decisions: this.decisions(), entry: this.mine, index: this.index, report: this.report, state: this.state ?? { head: null, dirty: true },
      upstream: this.upstream ?? {}, reviewers: this.reviewers, me: this.demo ? "me" : shared("prs.data")?.me ?? "" };
  }

  // The first ⏎ on the pinned row asks; the second starts the fix run or Submit.
  first() {
    this.leaveEdit();
    const stage = this.stage();
    if (stage === "deciding" && tallyOf(this.decisions()).fix > 0) {
      const got = plansOf(this.decisions());
      if (got.error) return (this.host.note = got.error);
      this.asking = "run";
      return;
    }
    if (stage !== "deciding" && stage !== "checking") return;
    if (this.demo) return (this.host.note = "Demo reviews send nothing to GitHub");
    const got = submitOf(this.submitArgs());
    if (got.error) return (this.host.note = got.error);
    this.asking = "submit";
  }

  // Submit: each step not landed yet, in order, each recorded as it lands, so a retry resumes after a failure.
  post(cx) {
    const host = this.host;
    if (host.busy) return;
    this.leaveEdit();
    const got = submitOf(this.submitArgs());
    if (got.error) return (host.note = got.error);
    const n = this.item.number;
    let sent = { replies: [], comment: false, requested: null, ...this.mine.submitted, failed: null };
    const record = (change) => {
      sent = { ...sent, ...change };
      this.mine = { ...this.mine, submitted: sent };
      this.save();
    };
    record({});
    const dir = this.index.dir ?? this.triageEntry().dir;
    host.busy = `Submitting on #${n}…`;
    cx.spawn(async (cx) => {
      let step = "push";
      let posted = 0;
      try {
        if (got.push) {
          await push(this.index.worktree, got.push.args);
          record({ pushed: this.state.head });
        }
        step = "reply";
        for (const r of got.replies) {
          await reply(r.thread, r.body);
          posted += 1;
          record({ replies: [...sent.replies, r.id] });
        }
        step = "comment";
        if (got.comment) {
          await postComment(this.url, got.comment, dir);
          record({ comment: true });
        }
        step = "request";
        if (got.request.length) {
          await requestReviews(this.item.repo, n, got.request);
          record({ requested: got.request });
        }
        record({ at: Date.now() });
        notify({ title: `Addressed review on #${n}`, level: "success" });
        this.pick("pinned");
        await host.look(this.url);
      } catch (e) {
        const reason = String(e?.message ?? e).split("\n")[0];
        record({ failed: { step, reason } });
        const landed = [step !== "push" && got.push && "Pushed", got.replies.length && step !== "push" && `${posted} of ${got.replies.length} replies posted`,
          ["request"].includes(step) && got.comment && "the comment posted"].filter(Boolean);
        notify({ title: `${landed.length ? landed.join(", ") : "Nothing was sent"} on #${n}; the rest was not sent`, body: reason, level: "error" });
      }
      host.busy = null;
      cx.notify();
    });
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
      if (shifted(e, "f")) host.confirmed(c, cx);
      if (shifted(e, "f") || k === "escape" || k === "enter") return handled();
    }
    if (this.asking) {
      const asked = this.asking;
      this.asking = null;
      if (asked === "run" && k === "enter") this.startFix(cx);
      else if (asked === "submit" && k === "enter") this.post(cx);
      else if (asked === "discard" && shifted(e, "d")) this.discard(cx);
      return handled();
    }
    if (k === "escape") return host.done();
    if (!this.triage) {
      if (shifted(e, "f") && this.index) host.startRun("address", this.item, cx);
      else if (k === "o") cx.open_url(this.url);
      else return;
      return handled();
    }
    const r = this.selected();
    const pinned = r.kind === "pinned";
    if (k === "down" || k === "j") this.move(1);
    else if (k === "up" || k === "k") this.move(-1);
    else if (shifted(e, "s")) this.pick("pinned");
    else if (shifted(e, "f")) { if (this.index.status === "running") host.startRun("address", this.item, cx); else this.rerun(cx); }
    else if (shifted(e, "d")) { if (this.canDiscard()) this.asking = "discard"; }
    else if (["1", "2", "3"].includes(k)) this.choose(r, CHOICES[Number(k) - 1][0]);
    else if (k === "e") this.act(r, "reply");
    else if (k === "p") this.act(r, "plan");
    else if (k === "a") this.act(r, "keep");
    else if (k === "u") this.act(r, "proposed");
    else if (pinned && k === "r") { if (this.submitting()) { this.mine = { ...this.mine, rerequest: this.mine.rerequest === false }; this.save(); } }
    else if (pinned && k === "enter") this.first();
    else if (k === "enter") this.open(r);
    else if (k === "t") this.resume();
    else if (k === "o") cx.open_url(this.url);
    else return;
    handled();
  }

  // Whether the pinned row is the Submit pane (rather than Run fixes, the run, or the failed run).
  submitting() {
    const stage = this.stage();
    return stage === "checking" || stage === "submitted" || (stage === "deciding" && tallyOf(this.decisions()).fix === 0);
  }

  hints(r) {
    const stage = this.stage();
    const S = shift();
    if (!this.triage) return this.index?.status === "running" ? [[`${S}F`, "stop triage"], ["o", "open on GitHub"]] : [[`${S}F`, "try again"], ["o", "open on GitHub"]];
    const session = this.index?.session && ["t", "resume in terminal"];
    const rerun = [`${S}F`, "re-run triage"];
    const discard = this.canDiscard() && [`${S}D`, stage === "fix-failed" ? "throw away" : "throw fixes away"];
    if (r.kind === "pinned") {
      if (stage === "fixing") return [[`${S}F`, "stop fixes"], ["j k", "move"], ["o", "open on GitHub"]];
      if (stage === "fix-failed") return [session, discard, ["j k", "move"], rerun].filter(Boolean);
      if (stage === "submitted") return [["o", "open on GitHub"], ["j k", "move"]];
      if (stage === "checking") return [["⏎", this.mine.submitted?.failed ? "retry" : "push and post"], ["r", "re-request on/off"], ["j k", "move"], session, discard].filter(Boolean);
      if (this.submitting()) return [["⏎", "post"], ["r", "re-request on/off"], ["j k", "move"], rerun];
      return [["⏎", "run fixes"], ["j k", "move"], rerun];
    }
    const next = [`${S}S`, this.submitting() ? "submit" : "run fixes"];
    if (r.kind === "overview") return [["j k", "move"], session, stage !== "submitted" && next, stage === "checking" ? discard : stage === "deciding" && rerun].filter(Boolean);
    const can = this.allowed(r);
    return [can.includes("choose") && ["1 2 3", "choose"], can.includes("reply") && ["e", "edit reply"], can.includes("plan") && ["p", "edit plan"],
      can.includes("keep") && ["a", "keep mine"], can.includes("proposed") && ["u", "use proposal"], r.decision.comment.kind === "thread" && ["⏎", "editor"],
      ["j k", "move"], session, stage !== "submitted" && next, stage === "checking" || stage === "fix-failed" ? discard : stage === "deciding" && rerun].filter(Boolean);
  }

  footerText() {
    const host = this.host;
    const n = this.item.number;
    if (host.busy || host.note || host.confirm?.say) return { text: host.busy ?? host.note ?? host.confirm.say, warn: false };
    const save = `${mac() ? "⌘" : "Ctrl+"}⏎`;
    if (this.discarding) return { text: `Discard your changes?  ·  esc again discards  ·  ${save} saves`, warn: true };
    if (this.editing) return { text: `${save} save  ·  esc discard  ·  moving on saves`, warn: false };
    if (this.asking === "run") return { text: confirmLine(`Start one fix run on ${plural(tallyOf(this.decisions()).fix, "comment")} of #${n} in its worktree? It commits and does not push`, "⏎ confirm"), warn: true };
    if (this.asking === "discard") {
      const dirty = this.state?.dirty ? " The uncommitted changes in it go too." : "";
      return { text: confirmLine(`Throw away every fix: reset the worktree to ${short(this.index.head)}?${dirty}`, `${shift()}D again`), warn: true };
    }
    if (this.asking === "submit") {
      const got = submitOf(this.submitArgs());
      if (got.error) return { text: got.error, warn: true };
      const parts = [got.push && `force-push to ${this.pushTarget()}`, got.replies.length && `post ${replies(got.replies.length)}`, got.comment && "post 1 comment", got.request.length && `re-request ${got.request.join(", ")}`].filter(Boolean);
      const said = parts.join(", ").replace(/, ([^,]*)$/, " and $1");
      return { text: confirmLine(`${said[0].toUpperCase()}${said.slice(1)} on #${n}?`, "⏎ confirm"), warn: true };
    }
    return null;
  }

  pushTarget() {
    const u = this.upstream ?? {};
    return `${u.pushRemote || u.remote || "origin"}/${String(u.merge ?? "").replace(/^refs\/heads\//, "") || u.branch || this.item.branch}`;
  }

  render(t) {
    const h = this.host;
    const t0 = this.triageEntry();
    const stage = this.triage ? this.stage() : this.index?.status === "failed" ? "triage-failed" : "triaging";
    const tally = tallyOf(this.decisions(), this.report);
    const by = [short(t0?.head), t0?.finished && `triaged ${spanOf(Date.now() - t0.finished)} ago`].filter(Boolean).join(" · ");
    const top = v_flex().flex_1().size_full().min_h(0).child(h.dialogHead(t, "Address review", this.item, by, this.index ? this.steps(stage, tally, t) : null));
    if (!this.triage && this.index && !this.error) return top.child(this.waiting(t)).child(h.keyFooter(t, this.footerText(), this.hints({ kind: "pinned" })));
    if (!this.triage) {
      return top.child(div().flex_1().p(14).text_color(this.error ? t.ansi1 : t.dim).child(this.error ?? "Loading the address review…")).child(h.keyFooter(t, this.footerText(), []));
    }
    const rows = this.rows();
    const r = this.selected();
    return top
      .when(this.behindSays() !== null, (el) => el.child(this.behind(t)))
      .child(h_flex().flex_1().min_h(0).items_start()
        .child(v_flex().w(390).flex_none().h_full().min_h(0)
          .child(v_flex().id("ad-outline").flex_1().min_h(0).pt(4).pb(8).overflow_y_scrollbar().track_scroll(this.outlineScroll)
            .children(rows.map((row) => this.outlineRow(row, row.id === r.id, t))))
          .child(div().flex_none().py(4).border_t(1).border_color(t.border).child(this.pinnedRow(stage, tally, r.kind === "pinned", t))))
        .child(this.panes.pane(r, stage, tally, t)))
      .child(h.keyFooter(t, this.footerText(), this.hints(r)));
  }

  steps(stage, tally, t) {
    return h_flex().flex_none().gap(6).items_center().text_size(11)
      .children(stepsOf(stage, tally).flatMap((s, k) => [
        k > 0 && div().text_color(t.dim).child("›"),
        s.state === "done" ? h_flex().gap(3).child(div().text_color(t.ansi2).child("✓")).child(div().text_color(t.muted).child(s.name))
          : s.state === "now" ? div().font_semibold().text_color(t.foreground).child(s.name)
            : div().text_color(s.state === "failed" ? t.ansi1 : t.dim).child(s.name),
      ].filter(Boolean)));
  }

  // A triage not ready yet: running (the dialog turns into the comments when it is), or failed.
  waiting(t) {
    const e = this.index;
    const at = e.head ? ` at ${short(e.head)}` : "";
    const [glyph, title, says] = e.status === "running"
      ? [this.host.glyph({ glyph: "spinner" }, 14, t), `Triaging ${plural(e.asked ?? 0, "comment")} on #${this.item.number}${at} · ${spanOf(Date.now() - e.started)}`,
        "The agent checks each comment against the code in the worktree, in the background, and changes nothing. This turns into the comments to decide when it is ready. You can close it: a toast says when it is ready."]
      : [div().flex_none().text_color(t.ansi1).child("!"), `The triage of #${this.item.number} failed: ${e.reason ?? "no reason given"}`, `${shift()}F tries again.`];
    return this.host.runPane(t, glyph, title, says);
  }

  // The strip under the header when the pull request moved since the triage, or null.
  behindSays() {
    const t0 = this.triageEntry();
    const head = this.item.head;
    if (!head || !t0 || head === t0.head) return null;
    const stage = this.stage();
    if (stage === "checking") return head === this.mine?.submitted?.pushed ? null : { line: `The pull request moved to ${short(head)} since the triage: Submit's push will be refused`, more: "" };
    if (stage !== "deciding") return null;
    const since = this.since === null ? "new commits since" : `${plural(this.since, "commit")} since`;
    const kept = this.decisions().filter((d) => d.touched).length;
    const more = kept ? `A re-run keeps the ${plural(kept, "decision")} you changed, marked carried to check again; the rest follow the new triage.` : "A re-run follows the new triage for every thread.";
    return { line: `Triaged ${short(t0.head)} · ${since}`, more };
  }

  behind(t) {
    const said = this.behindSays();
    return h_flex().flex_none().mx(4).mt(4).px(10).py(6).gap(6).items_center().rounded(7).bg(t.raised).text_size(11.5)
      .child(div().flex_none().text_color(t.ansi3).child("!"))
      .child(div().flex_none().text_color(t.foreground).child(said.line))
      .child(div().flex_1().min_w(0).text_color(t.dim).child(said.more))
      .child(div().id("ad-rerun").flex_none().cursor_pointer().text_color(t.accent).on_click((_e, cx) => { this.rerun(cx); cx.notify(); }).child("Re-run triage"));
  }

  outlineRow(r, on, t) {
    if (r.kind === "head") {
      return h_flex().id(`ad-${r.id}`).h(26).flex_none().px(10).pt(6).gap(6).items_center().text_size(11).font_semibold()
        .child(div().text_color(t.muted).child(r.title)).child(div().text_color(t.dim).child(String(r.count)));
    }
    const row = h_flex().id(`ad-row-${r.id}`).h(26).flex_none().mx(4).px(8).gap(8).items_center().rounded(7).cursor_pointer()
      .when(on, (el) => el.bg(t.selected)).when(!on, (el) => el.hover((s) => s.bg(t.hover)))
      .on_click((_e, cx) => { this.pick(r.id); cx.notify(); });
    if (r.kind === "overview") return row.child(div().w(14).flex_none()).child(div().flex_1().min_w(0).truncate().text_color(t.foreground).child("Overview"));
    const d = r.decision;
    const [mark, color] = MARK[r.mark];
    const c = d.comment;
    return row.child(div().w(14).flex_none().text_center().text_color(t[color]).child(mark))
      .child(div().flex_1().min_w(0).truncate().text_color(d.choice === "fix" ? t.foreground : d.choice === "reply" ? t.muted : t.dim)
        .when(d.choice === "skip", (el) => el.line_through()).child(bare(d.title)))
      .when(Boolean(r.flag), (el) => el.child(div().flex_none().text_size(11).text_color(r.flag === "not fixed" ? t.ansi1 : t.ansi3).child(r.flag ?? "")))
      .child(c.kind === "thread"
        ? this.host.mono(div().flex_none().text_size(11).text_color(t.dim)).child(`${elide(c.path ?? "")}${c.line ? `:${c.line}` : ""}`)
        : div().flex_none().text_size(11).text_color(t.dim).child(c.author));
  }

  pinnedRow(stage, tally, on, t) {
    const sent = this.mine?.submitted;
    const notes = stage === "fixing" ? [[spanOf(Date.now() - this.index.started), "muted"]]
      : stage === "fix-failed" ? [["nothing pushed or posted", "ansi1"]]
        : stage === "submitted" ? [[`${spanOf(Date.now() - (sent?.at ?? 0))} ago`, "muted"]]
          : stage === "checking" ? [[`${tally.fix - tally.notFixed} fixed · ${this.report?.tests.passed === false ? "" : "tests pass"}`.replace(/ · $/, ""), "muted"],
            tally.notFixed > 0 && [`${tally.notFixed} not fixed`, "ansi3"], this.report?.tests.passed === false && ["tests fail", "ansi1"]]
            : tally.fix ? [[`${tally.fix} fix · ${tally.reply} reply · ${tally.skip} skip`, "muted"], tally.noPlan > 0 && [`${tally.noPlan} no plan`, "ansi3"]]
              : [[`${tally.reply} reply · ${tally.skip} skip`, "muted"], tally.noReply > 0 && [`${tally.noReply} no reply`, "ansi3"]];
    const name = { fixing: "Fixing…", "fix-failed": "Fixes failed", submitted: "Addressed", checking: "Submit" }[stage] ?? (tally.fix ? "Run fixes" : "Submit");
    return h_flex().id("ad-pinned").mx(4).px(8).h(30).gap(8).items_center().rounded(7).cursor_pointer()
      .when(on, (el) => el.bg(t.selected)).when(!on, (el) => el.hover((s) => s.bg(t.hover)))
      .on_click((_e, cx) => { this.pick("pinned"); cx.notify(); })
      .when(stage === "fixing", (el) => el.child(this.host.glyph({ glyph: "spinner" }, 11, t)))
      .child(div().flex_none().font_semibold().text_color(stage === "fix-failed" ? t.ansi1 : t.foreground).child(name))
      .child(div().flex_1())
      .children(notes.filter(Boolean).map(([text, color]) => div().flex_none().text_size(11).text_color(t[color]).child(text)));
  }
}
