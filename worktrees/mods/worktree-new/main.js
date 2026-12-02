// New worktree, made by worktrunk: asks for a branch and goes to its worktree.
// A branch that has one already is not made again: its space is selected, or
// one is opened on it. Otherwise `wt switch <branch>` runs in the repo (with
// `--create` when the branch is new), so worktrunk's hooks run and the checkout
// lands where worktrunk puts it, next to the repo, and it opens as a space.
// Opened as a dialog with props { folder }: any folder in the repo.
// Local repos only: a repo on another machine keeps Herdr's own dialog.
// Enter creates, Esc cancels.
import { View, div } from "gpui-kit";
import { v_flex, h_flex, InputState, Input } from "gpui-base";
import { run, props, closeOverlay, exec, theme, spaces, panes } from "herdr";
import { targetOf } from "./branch.js";

// The local space whose first terminal is in `path` (or below it), if any.
function spaceAt(path) {
  const ps = panes();
  return spaces().filter((s) => !s.machine).find((s) => {
    const tabs = new Set((s.tabs ?? []).map((c) => c.id));
    const at = ps.find((p) => tabs.has(p.tab) && p.cwd)?.cwd || s.folder;
    return at === path || at?.startsWith(`${path}/`);
  }) ?? null;
}

// Where `branch` is checked out among the repo's worktrees (the main one too), or null.
async function treeOn(folder, branch) {
  const list = await exec("git", ["worktree", "list", "--porcelain"], { cwd: folder });
  if (list.code !== 0) return null;
  const block = list.stdout.split("\n\n").map((b) => b.split("\n"))
    .find((lines) => lines.includes(`branch refs/heads/${branch}`) && !lines.some((l) => l.startsWith("prunable")));
  return block?.find((l) => l.startsWith("worktree "))?.slice(9) ?? null;
}

// `wt switch --format json` prints { action, branch, path } on stdout.
function switched(stdout) {
  try { return JSON.parse(stdout.slice(stdout.indexOf("{"), stdout.lastIndexOf("}") + 1)).path ?? null; } catch { return null; }
}

export default class WorktreeNew extends View {
  init(_props, cx) {
    this.overlay = props()?.overlay ?? null;
    this.cancelled = false;
    this.text = "";
    this.input = InputState.new({ value: "", placeholder: "Branch name, new or existing" });
    this.input.on("change", (_e, cx) => { this.text = this.input.value(); this.error = null; cx.notify(); });
    this.input.on("submit", (_e, cx) => this.submit(cx));
    this.inputFocused = true;
    this.input.on("focus", (_e, cx) => { this.inputFocused = true; cx.notify(); });
    this.input.on("blur", (_e, cx) => { this.inputFocused = false; cx.notify(); });
    this.input.focus();
    cx.timer.after(600, () => this.input.focus());
    this.handle = cx.focus_handle();
  }

  submit(cx) {
    const typed = this.text.trim();
    const folder = props()?.folder;
    if (!typed || this.busy) return;
    if (!folder) { this.error = "No folder to start from."; return cx.notify(); }
    this.busy = `Opening ${typed}…`;
    this.error = null;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        // An existing branch is switched to; only a new one is created.
        const { branch, create } = await targetOf(exec, folder, typed);
        let path = await treeOn(folder, branch);
        if (!path) {
          this.busy = `Creating ${branch} with worktrunk…`;
          cx.notify();
          // The copy-ignored pre-start hook blocks until it is done: allow minutes.
          const r = await exec("wt", ["switch", ...(create ? ["--create"] : []), branch, "--no-cd", "--yes", "--format", "json"], { cwd: folder, timeout: 300000 });
          if (r.code !== 0) throw new Error((r.stderr || r.stdout).trim().split("\n").pop() || `wt exited with ${r.code}`);
          path = switched(r.stdout) ?? (await treeOn(folder, branch));
          if (!path) throw new Error(`worktree made, but none is on ${branch}`);
        }
        // Closed while worktrunk ran: the worktree stays, nothing opens.
        if (this.cancelled) return;
        const space = spaceAt(path);
        if (space) run("space.select", { id: space.id });
        else run("space.new", { folder: path });
        closeOverlay(this.overlay);
      } catch (e) {
        this.busy = null;
        this.error = String(e?.message ?? e);
        cx.notify();
      }
    });
  }

  close() {
    this.cancelled = true;
    closeOverlay(this.overlay);
  }

  key(e, cx) {
    if (e.key === "escape") { this.close(); cx.stop_propagation(); }
  }

  render() {
    const t = theme();
    const p = props() ?? {};
    const button = (id, text, primary, action, idle = false) => h_flex().id(id).h(32).px(14).items_center().rounded(8)
      .border_1().border_color(primary ? t.solid : t.input).bg(primary ? t.solid : t.raised)
      .text_color(primary ? t.solid_foreground : t.foreground).text_size(12.5).font_medium()
      .when(idle, el => el.opacity(0.5).cursor_default()).when(!idle, el => el.cursor_pointer().hover(s => s.opacity(0.88)))
      .on_click(action).child(text);
    const note = this.busy ?? p.folder ?? "";
    const idle = !this.text.trim() || Boolean(this.busy);
    return v_flex().id("worktree-new").track_focus(this.handle).on_key_down((e, cx) => this.key(e, cx))
      .w_full().min_h(0).p(18).bg(t.popover).text_color(t.foreground)
      .child(h_flex().items_center().child(div().flex_1().text_size(15).font_semibold().child("New worktree"))
        .child(div().text_size(11).text_color(t.dim).child("Esc")))
      .child(div().pt(16).pb(7).text_size(11.5).text_color(t.dim).child("Branch"))
      .child(Input.new(this.input).h(36).px(10).rounded(9).border_1().border_color(this.inputFocused ? t.accent : t.input).bg(t.background).text_size(12.8).text_color(t.foreground))
      .child(this.error
        ? div().pt(6).text_size(11.5).text_color(t.ansi1).child(`Could not open the worktree: ${this.error}`)
        : div().pt(6).text_size(11.5).truncate().text_color(t.dim).child(note))
      .child(h_flex().pt(20).gap(8).justify_end()
        .child(button("wn-cancel", "Cancel", false, () => this.close()))
        .child(button("wn-create", this.busy ? "Working…" : "Create", true, (_e, cx) => this.submit(cx), idle)));
  }
}
