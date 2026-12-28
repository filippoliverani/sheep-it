// Opens the review tool in a tab of a worktree, and gives the notes it hands back to the agent there.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle, TextView } from "gpui-base";
import { agents, appHome, checking, closeOverlay, exec, focused, hc, knownAgents, panes, props, readTextFile, run, settings, spaces, theme, writeTextFile } from "herdr";
import { config, configure } from "./settings.js";
import { baseOf, filesFor, launchOf, placeIn } from "./launch.js";
import { askOf, refusalOf, reviewTab, spaceAt, targetsOf } from "./target.js";

const DEMO_NOTES = `## Session: acme/shop@me/12-fix-cart/commits/1a2b3c4..5d6e7f8

I reviewed your code and have the following comments. Please address them.

1. \`app/models/cart.rb:16\` - An empty cart raises here: reduce gives nil.
2. \`app/models/order.rb:88\` - Why did this go? The invoice still reads it.
3. \`spec/models/cart_spec.rb:4\` - Add the empty cart.`;

const DEMO_AGENTS = {
  several: [{ address: "t1", name: "Claude Code", status: "idle" }, { address: "t2", name: "Codex", status: "working" }],
  none: [],
  copy: [],
};

// The line column at 12px in a dialog this wide, for guessing how many screen lines a wrapped line takes.
const COLUMNS = 68;

// Same rule as `html` in prs/mods/prs/plain.js. An empty line keeps its height.
const html = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/  /g, " &nbsp;") || "&nbsp;";

const middle = (text, max) => (text.length <= max ? text : `${text.slice(0, Math.ceil(max / 2) - 1)}…${text.slice(1 - Math.floor(max / 2))}`);

const firstLine = (text) => String(text ?? "").trim().split("\n")[0];

export default class WorktreeReview extends View {
  init(_props, cx) {
    const p = props() ?? {};
    this.demo = checking() ? true : p.demo ?? false;
    this.phase = "opening";
    this.text = "";
    this.branch = null;
    this.problem = null;
    this.chosen = null;
    this.starts = undefined;
    this.said = null;
    this.sending = false;
    this.discarding = false;
    this.closed = false;
    this.line = null;
    this.scroll = ScrollHandle.new();
    this.handle = cx.focus_handle();
    this.handle.focus();
    // The review tab goes just after its script opens this dialog, and the app then moves the focus.
    cx.timer.after(600, () => this.handle.focus());
    if (this.demo) return this.pose();
    const shown = spaces().find((s) => s.active);
    if (!p.path && shown?.machine) return this.fail("Review looks at this computer's worktrees only.");
    const tabs = new Set((shown?.tabs ?? []).map((c) => c.id));
    this.here = p.path ?? focused()?.cwd ?? panes().find((x) => tabs.has(x.tab) && x.cwd)?.cwd ?? shown?.folder;
    // From a timer, not from here: opened by a menu that closes, a program started now is cancelled with the menu and its
    // promise never settles.
    cx.timer.after(0, (cx) => this.look(cx));
  }

  // The built-in states: `herdr-app check` draws the first, props `{ demo: "<name>" }` the others.
  pose() {
    this.branch = "me/12-fix-cart";
    this.text = DEMO_NOTES;
    this.starts = this.demo === "copy" ? null : { name: "Claude Code" };
    if (this.demo === "opening") return;
    this.phase = "notes";
    if (this.demo === "refused") this.said = { text: "Claude Code is waiting for an answer · answer it, then ⏎ again", bad: true };
    if (this.demo === "error") this.fail("git could not read this worktree.", "fatal: detected dubious ownership in repository at '/code/shop.12-fix-cart'");
  }

  fail(text, detail = null) {
    this.phase = "error";
    this.problem = { text, detail };
  }

  async look(cx) {
    const broken = await configure();
    if (broken) this.fail("The worktree-review config.js could not be read.", broken);
    else if (!this.here) this.fail("This folder is not a git checkout.");
    else {
      try { await this.read(cx); } catch (e) { this.fail("git could not read this worktree.", String(e?.message ?? e)); }
    }
    cx.notify();
  }

  async read(cx) {
    const git = (...args) => exec("git", ["--no-optional-locks", ...args], { cwd: this.here });
    const top = await git("rev-parse", "--show-toplevel");
    if (top.code !== 0) return this.fail("This folder is not a git checkout.");
    this.top = top.stdout.trim();
    const list = await git("worktree", "list", "--porcelain");
    if (list.code !== 0) throw new Error(list.stderr.trim());
    const { branch, main } = placeIn(list.stdout, this.top);
    this.branch = branch ?? this.top.split("/").pop();
    cx.notify();
    this.base = await baseOf(git, { branch, main });
    this.files = filesFor(appHome(), this.top);
    await this.reload();
    if (!this.text.trim()) return this.start(cx);
    this.phase = "notes";
    this.chosen = this.targets()[0]?.address ?? null;
    cx.notify();
    this.starts = (await knownAgents().catch(() => [])).find((a) => a.installed) ?? null;
  }

  async reload() {
    this.kept = await readTextFile(this.files.notes);
    this.text = this.kept ?? "";
  }

  // The shown space first: two spaces can sit on one worktree. `here` finds the space when git resolved a symlink.
  space() {
    const all = [...spaces()].sort((a, b) => Number(b.active) - Number(a.active));
    return all.find((s) => s.id === props()?.space) ?? spaceAt(this.top, all, panes()) ?? spaceAt(this.here, all, panes());
  }

  targets() {
    if (this.demo) return DEMO_AGENTS[this.demo] ?? DEMO_AGENTS.several.slice(0, 1);
    const space = this.space();
    return space ? targetsOf(agents(), space.id) : [];
  }

  // The agent the button names, and what ⏎ does. The choice holds while its agent runs, however the others reorder.
  ask() {
    const targets = this.targets();
    const at = Math.max(0, targets.findIndex((x) => x.address === this.chosen));
    const target = targets[at] ?? null;
    return { target, at, targets, ...askOf({ target, at, count: targets.length, starts: this.starts?.name ?? null }) };
  }

  // Opens the tool in a tab of the worktree's space, or goes to the review already open there.
  async start(cx) {
    this.phase = "opening";
    cx.notify();
    const space = this.space();
    const open = reviewTab(space);
    if (open) run("tab.select", { id: open.id });
    else {
      const id = space?.id ?? await this.newSpace();
      if (!id) return this.fail("Herdr could not open a space on this worktree.");
      // `herdr-app` finds the window that opened the tab by its home.
      const app = ["env", `HERDR_APP_HOME=${appHome()}`, "herdr-app", "do"];
      run("tab.new", {
        space: id,
        folder: this.top,
        name: "review",
        argv: launchOf({
          review: config.review,
          base: this.base,
          files: this.files,
          open: [...app, "mod.open", "--name", "worktree-review"],
          close: [...app, "terminal.kill", "--terminal"],
        }),
      });
    }
    this.close();
  }

  async newSpace() {
    const r = await exec("herdr-app", ["do", "space.new", JSON.stringify({ folder: this.top })]).catch(() => null);
    return r?.code === 0 ? JSON.parse(r.stdout).space : null;
  }

  again(cx) {
    if (this.demo) return;
    cx.spawn(async (cx) => {
      try { await this.start(cx); } catch (e) { this.fail("The review could not be opened.", String(e?.message ?? e)); }
      cx.notify();
    });
  }

  confirm(cx) {
    if (this.demo || this.sending) return;
    const { can, target } = this.ask();
    if (can === "copy") return;
    this.sending = true;
    cx.notify();
    cx.spawn(async (cx) => {
      let refused;
      try { refused = can === "send" ? await this.send(target) : this.startAgent(); } catch (e) { refused = String(e?.message ?? e); }
      if (refused) {
        this.sending = false;
        this.said = { text: refused, bad: true };
        return cx.notify();
      }
      // Notes that changed underneath are not the ones that went out: they stay for the next ⌘⌥R.
      await writeTextFile(this.files.notes, "", this.kept).catch(() => {});
      if (this.closed) return;
      this.close();
      if (can === "send") run("agent.focus", { terminal: target.address });
    });
  }

  // Null when the agent got the notes, else why not.
  async send(target) {
    const r = await hc(["send", target.address, "--", this.text.trim()]).catch((e) => ({ code: 1, stdout: "", stderr: String(e?.message ?? e) }));
    return r.code === 0 ? null : refusalOf(r, target.name) || "Herdr could not send the notes";
  }

  startAgent() {
    const place = { folder: this.top, argv: this.starts.run, task: this.text.trim() };
    const space = this.space();
    if (space) run("tab.new", { space: space.id, ...place });
    else run("space.new", place);
    return null;
  }

  copy(cx) {
    cx.write_to_clipboard(this.text.trim());
    this.said = { text: "Copied the notes" };
    cx.notify();
  }

  discard(cx) {
    if (!this.discarding) {
      this.said = null;
      this.discarding = true;
      return cx.notify();
    }
    this.discarding = false;
    if (this.demo) return cx.notify();
    cx.spawn(async (cx) => {
      try {
        await writeTextFile(this.files.notes, "", this.kept);
        this.close();
      } catch {
        await this.reload();
        this.said = { text: "The notes changed meanwhile: these are the new ones", bad: true };
        cx.notify();
      }
    });
  }

  next(cx) {
    const { targets, at } = this.ask();
    if (targets.length < 2) return;
    this.chosen = targets[(at + 1) % targets.length].address;
    cx.notify();
  }

  // Moves the notes by one line. Lines wrap, so the first and last on screen are guessed from their lengths.
  step(by, cx) {
    const { height: all } = this.scroll.content_size();
    const { height: seen } = this.scroll.viewport_size();
    if (all <= seen) return;
    const sizes = this.lines().map((l) => Math.max(1, Math.ceil(l.length / COLUMNS)));
    const total = sizes.reduce((a, b) => a + b, 0);
    const edge = ((this.scroll.offset().y + (by > 0 ? seen : 0)) / all) * total;
    let at = 0;
    for (let sum = sizes[0]; sum < edge && at < sizes.length - 1; sum += sizes[at]) at += 1;
    const from = this.line != null && Math.abs(this.line - at) <= 2 ? this.line : at;
    this.line = Math.min(sizes.length - 1, Math.max(0, from + by));
    this.scroll.scroll_to_item(this.line);
    cx.notify();
  }

  lines() {
    return this.text.trim().split("\n");
  }

  close() {
    this.closed = true;
    const id = props()?.overlay;
    if (id) closeOverlay(id);
  }

  key(e, cx) {
    const { platform, control, alt } = e.modifiers;
    if (platform || control || alt) return;
    const k = e.key;
    // Any other key answers no, and does nothing else: ⏎ under "Discard these notes?" must not send them.
    if (this.discarding && k !== "x") {
      this.discarding = false;
      cx.stop_propagation();
      return cx.notify();
    }
    if (k === "escape") {
      // A send goes on after the dialog closes, but the task that then empties the notes does not: they would go out twice.
      if (!this.sending) this.close();
      return cx.stop_propagation();
    }
    if (this.phase !== "notes" || this.sending) return;
    // A held key answers no question of its own: only scrolling repeats.
    if (e.is_held && !["j", "k", "up", "down"].includes(k)) return cx.stop_propagation();
    this.said = null;
    if (k === "enter") this.confirm(cx);
    else if (k === "tab") this.next(cx);
    else if (k === "y") this.copy(cx);
    else if (k === "r") this.again(cx);
    else if (k === "x") this.discard(cx);
    else if (k === "j" || k === "down") this.step(1, cx);
    else if (k === "k" || k === "up") this.step(-1, cx);
    else return cx.notify();
    cx.stop_propagation();
    cx.notify();
  }

  mono(el) {
    const family = settings().font_family;
    return typeof family === "string" && family ? el.font_family(family) : el;
  }

  spinner(t) {
    return svg("mods/workspace-chrome/spinner.svg").size(11).flex_none().text_color(t.working).spin(900);
  }

  header(t) {
    return h_flex().flex_none().px(18).pt(16).pb(12).gap(8).items_center()
      .child(div().flex_none().text_size(15).font_semibold().text_color(t.foreground).child(this.phase === "notes" ? "Review notes" : "Review changes"))
      .when(Boolean(this.branch), (el) => el.child(div().id("review-branch").flex_1().min_w(0).truncate().text_color(t.muted).tooltip(this.branch ?? "").child(middle(this.branch ?? "", 52))));
  }

  opening(t) {
    return h_flex().flex_1().min_h(0).px(18).gap(8).items_start().text_color(t.dim)
      .child(h_flex().h(18).items_center().child(this.spinner(t)))
      .child(`Opening ${config.review.command[0]}…`);
  }

  error(t) {
    const { text, detail } = this.problem;
    return v_flex().flex_1().min_h(0).px(18).gap(6)
      .child(div().text_color(t.foreground).child(text))
      .when(Boolean(detail), (el) => el.child(div().id("review-problem").truncate().text_size(11.5).text_color(t.dim).tooltip(detail ?? "").child(firstLine(detail))));
  }

  // The notes exactly as they go out, so what the person confirms is what the agent reads.
  notes(t) {
    return div().flex_1().min_h(0).mx(18).rounded(8).border_1().border_color(t.border).bg(t.background).overflow_hidden()
      .child(this.mono(v_flex().id("review-notes").size_full().p(12).overflow_y_scrollbar().track_scroll(this.scroll).text_size(12).text_color(t.foreground))
        .children(this.lines().map((l, i) => div().flex_none().w_full()
          .child(TextView.html(`review-line-${i}`, `<span>${html(l)}</span>`).selectable(true).text_color(t.foreground)))));
  }

  // The one action of the dialog, and who it is for.
  action({ button, line }, t) {
    return h_flex().h(50).flex_none().px(18).gap(10).items_center().justify_end()
      .when(Boolean(line), (el) => el.child(div().min_w(0).truncate().text_size(11.5).text_color(t.dim).child(line ?? "")))
      .when(Boolean(button), (el) => el.child(h_flex().id("review-send").h(26).px(10).gap(6).flex_none().items_center().rounded(6).text_size(12)
        .bg(t.solid).text_color(t.solid_foreground).accessibility_label(button ?? "")
        .when(this.sending, (el) => el.opacity(0.5).child(this.spinner(t)))
        .when(!this.sending, (el) => el.cursor_pointer().hover((s) => s.opacity(0.8)).on_click((_e, cx) => { this.discarding = false; this.said = null; this.confirm(cx); }))
        .child(this.sending ? "Sending…" : button ?? "")));
  }

  // The keys, most needed first, esc pinned right; a question or an answer takes their place. A hint with an action
  // takes a click too.
  footer(t, ask) {
    const said = this.discarding ? { text: "Discard these notes?  ·  x again to discard  ·  esc keep" } : this.said;
    const hint = (key, label, action = null) => h_flex().id(`review-key-${label.replaceAll(" ", "-")}`).h(28).flex_none().gap(5).items_center()
      .when(Boolean(action), (el) => el.cursor_pointer().accessibility_label(label).hover((s) => s.text_color(t.foreground)).on_click((_e, cx) => action(cx)))
      .child(div().text_color(t.muted).child(key)).child(label);
    const hints = this.phase !== "notes" || this.sending ? [] : [
      ask.can !== "copy" && hint("⏎", ask.can),
      ask.targets.length > 1 && hint("tab", "next agent", (cx) => this.next(cx)),
      hint("y", "copy", (cx) => this.copy(cx)),
      hint("r", "review again", (cx) => this.again(cx)),
      hint("x", "discard", (cx) => this.discard(cx)),
    ].filter(Boolean);
    return h_flex().h(28).flex_none().px(18).gap(14).items_center().border_t(1).border_color(t.border).text_size(11).text_color(t.dim)
      .when(Boolean(said), (el) => el.child(div().id("review-said").flex_1().min_w(0).truncate().tooltip(said?.text ?? "")
        .text_color(this.discarding ? t.ansi3 : said?.bad ? t.ansi1 : t.dim)
        .when(this.discarding, (el) => el.cursor_pointer().on_click((_e, cx) => this.discard(cx)))
        .child(said?.text ?? "")))
      .when(!said, (el) => el.child(h_flex().flex_1().min_w(0).h(28).flex_wrap().content_start().gap_x(14).overflow_hidden().children(hints))
        .when(!this.sending, (el) => el.child(hint("esc", this.phase === "notes" ? "later" : "close", () => this.close()))));
  }

  render() {
    const t = theme();
    const ask = this.phase === "notes" ? this.ask() : null;
    // Until the installed agents are known, "none is installed" would be a guess.
    const row = ask?.can === "copy" && this.starts === undefined ? { button: null, line: "No agent is running in this worktree" } : ask;
    return v_flex().id("worktree-review").track_focus(this.handle).on_key_down((e, cx) => this.key(e, cx))
      .size_full().min_h(0).bg(t.popover).text_size(12.8).text_color(t.foreground)
      .child(this.header(t))
      .when(this.phase === "opening", (el) => el.child(this.opening(t)))
      .when(this.phase === "error", (el) => el.child(this.error(t)))
      .when(this.phase === "notes", (el) => el.child(this.notes(t)).child(this.action(row, t)))
      .child(this.footer(t, ask));
  }
}
