// The right column's check-log pane: a failed check's job, its steps and the end of its log. `main.js` builds it with
// itself and lends it its widgets, as `Address` lends `AddressPanes` its own. Reads only; the one fetch is `checkLog`.
import { div, svg } from "gpui-kit";
import { v_flex, h_flex, ScrollHandle } from "gpui-base";
import { failedAt, failedOf, siteOf, MARKS } from "./checks.js";
import { keyOf } from "./details.js";
import { checkLog, DEMO_LOG } from "./data.js";
import { firstLine } from "./review.js";

// A log line's height, the code block's: `j k` count lines from the scroll offset with it.
const LINE = 20;
const STEP = 5;
const hard = (text) => text.replaceAll(" ", "\u00a0");

export class Checks {
  constructor(host) {
    this.host = host;
    this.at = null;
    this.logs = {};
    this.scroll = ScrollHandle.new();
  }

  shown(item) {
    return Boolean(item && this.at?.url === item.url);
  }

  open(item, key = null) {
    if (!item) return;
    const d = this.host.detailOf(item.url);
    const failed = failedOf(d?.checks);
    if (!failed.length) {
      this.host.note = d?.checks ? `No failed check on #${item.number}` : "Its checks are still loading";
      return;
    }
    this.at = { url: item.url, key: key ?? keyOf(failed[0]) };
    this.host.zone = "list";
    this.end(item);
  }

  close() {
    this.at = null;
  }

  current(item) {
    return failedAt(this.host.detailOf(item.url)?.checks, this.at?.key);
  }

  logOf(check) {
    return this.host.demo ? DEMO_LOG : this.logs[check.job] ?? null;
  }

  linesOf(item) {
    const { check } = this.current(item);
    return (check && this.logOf(check)?.lines) ?? [];
  }

  // Called from the host's render: the only place that fetches.
  want(item, cx) {
    if (!this.shown(item) || this.host.demo) return;
    const job = this.current(item).check?.job;
    if (!job || this.logs[job]) return;
    this.logs[job] = { loading: true };
    cx.notify();
    cx.spawn(async (cx) => {
      try { this.logs[job] = await checkLog(item.repo, job); } catch (e) { this.logs[job] = { error: String(e?.message ?? e) }; }
      this.end(item);
      cx.notify();
    });
  }

  // Opens the log on its last line, the last error.
  end(item) {
    const lines = this.linesOf(item);
    if (lines.length) this.scroll.scroll_to_item(lines.length - 1);
  }

  move(by, count) {
    const top = Math.floor(this.scroll.offset().y / LINE);
    const rows = Math.floor(this.scroll.viewport_size().height / LINE);
    this.scroll.scroll_to_item(by < 0 ? Math.max(0, top - STEP) : Math.min(count - 1, top + rows - 1 + STEP));
  }

  copy(cx, item) {
    const { check } = this.current(item);
    const log = check && this.logOf(check);
    if (!log?.lines?.length) return;
    cx.write_to_clipboard(log.lines.map((l) => l.text).join("\n"));
    this.host.copied = "check-log";
    this.host.note = log.cut ? `Copied the log's last ${log.lines.length} lines` : `Copied the log, ${log.lines.length} lines`;
  }

  // True when it took the key. Every key it does not name goes on to the host.
  key(e, cx, item) {
    if (!this.shown(item)) return false;
    const k = e.keystroke;
    const { failed, check, n } = this.current(item);
    const lines = this.linesOf(item);
    if (k === "escape" || k === "h" || k === "left" || k === "f") this.close();
    else if (k === "j" || k === "down" || k === "k" || k === "up") { if (lines.length) this.move(k === "j" || k === "down" ? 1 : -1, lines.length); }
    else if (k === "n") {
      if (failed.length > 1) {
        this.at.key = keyOf(failed[n % failed.length]);
        this.end(item);
      }
    }
    else if (k === "y") this.copy(cx, item);
    else if (k === "o") { if (check?.url) cx.open_url(check.url); }
    else if (k === "r") { if (check?.job) delete this.logs[check.job]; }
    // Taken and ignored: on the host, `x` archives the pull request, which the pane does not offer.
    else if (k !== "x") return false;
    cx.stop_propagation();
    cx.notify();
    return true;
  }

  hints(item) {
    const { failed, check } = this.current(item);
    const lines = this.linesOf(item);
    return [lines.length > 0 && ["j k", "scroll"], failed.length > 1 && ["n", "next check"], check?.url && ["o", `open on ${siteOf(check.url)}`],
      lines.length > 0 && ["y", "copy log"], check?.job && ["r", "reload log"]].filter(Boolean);
  }

  // What happened instead of a log: a sentence, gh's first line dimmed under it, and the pane's one solid button.
  instead(text, detail, button, t) {
    return v_flex().flex_none().gap(8).items_start().text_size(12.5)
      .child(div().text_color(t.foreground).child(text))
      .when(Boolean(detail), (el) => el.child(div().id("check-detail").text_size(11.5).text_color(t.dim).truncate().tooltip(detail ?? "").child(detail ?? "")))
      .when(Boolean(button), (el) => el.child(button));
  }

  steps(steps, t) {
    return h_flex().flex_none().flex_wrap().gap_x(12).gap_y(4).text_size(11.5)
      .children(steps.map((s) => h_flex().flex_none().gap(4)
        .child(div().text_color(t[MARKS[s.state][1]]).child(MARKS[s.state][0]))
        .child(div().text_color(s.state === "FAILURE" ? t.foreground : t.dim).child(s.name))));
  }

  box(item, check, log, t) {
    const host = this.host;
    const n = log.lines.length;
    const said = log.cut ? `Last ${n} of ${log.total} lines, up to the last error` : `${log.total} lines`;
    const color = (kind) => (kind === "error" ? t.ansi1 : kind === "warning" ? t.ansi3 : t.foreground);
    return v_flex().id("check-log-box").flex_1().min_h(0).rounded(6).overflow_hidden().bg(t.background).border_1().border_color(t.border)
      .accessibility_label(`Log of ${check.name}, last ${n} of ${log.total} lines`)
      .child(h_flex().h(22).flex_none().px(12).items_center().justify_between().border_b(1).border_color(t.border).text_size(11)
        .child(div().text_color(t.dim).child(said))
        .child(host.quiet(div().id("check-log-copy"), t).tooltip("Copy the lines shown").accessibility_label("Copy the lines shown")
          .on_click((_e, cx) => { this.copy(cx, item); cx.notify(); })
          .child(host.copied === "check-log" ? "Copied" : "Copy")))
      .child(host.mono(v_flex().id("prs-check-log").flex_1().min_h(0).py(8).overflow_scrollbar().track_scroll(this.scroll).text_size(11.5))
        .children(log.lines.map((l) => h_flex().h(LINE).flex_none().px(12).items_center()
          .child(div().flex_none().whitespace_nowrap().text_color(color(l.kind)).when(l.kind === "group", (el) => el.font_semibold()).child(hard(l.text))))));
  }

  render(item, t) {
    const host = this.host;
    const { failed, check, n } = this.current(item);
    const pane = v_flex().flex_1().min_h(0).gap(10)
      .child(host.quiet(h_flex().id("check-back").flex_none().min_w(0).gap(6).text_size(11.5), t)
        .tooltip(`Back to #${item.number}`).accessibility_label(`Back to #${item.number}`)
        .on_click((_e, cx) => { this.close(); cx.notify(); })
        .child(div().flex_none().child(`‹ #${item.number}`))
        .child(div().min_w(0).truncate().child(item.title)));
    if (!check) {
      return pane.child(div().flex_none().text_size(12.5).text_color(t.foreground).child(`No check is failing on #${item.number} now.`))
        .child(div().flex_none().text_size(11.5).text_color(t.dim).child("esc goes back"));
    }
    const site = siteOf(check.url);
    const openOnSite = () => check.url && host.button("check-open", `Open on ${site}`, t, (cx) => cx.open_url(check.url), true);
    const log = check.job ? this.logOf(check) : null;
    const readable = Boolean(log?.lines?.length);
    pane.child(h_flex().flex_none().gap(8).items_center()
      .child(h_flex().flex_1().min_w(0).gap(8).items_center()
        .child(div().flex_none().text_size(15).text_color(t[MARKS.FAILURE[1]]).child(MARKS.FAILURE[0]))
        .child(host.heading(log?.title || check.name, t))
        .when(failed.length > 1, (el) => el.child(div().flex_none().text_size(11.5).text_color(t.dim).child(`${n} of ${failed.length} failed`))))
      .when(readable && Boolean(check.url), (el) => el.child(host.quiet(div().id("check-site").flex_none().text_size(11), t)
        .tooltip(`Open ${check.url}`).accessibility_label(`Open ${check.url}`)
        .on_click((_e, cx) => cx.open_url(check.url))
        .child(`Open on ${site}`))));
    if (!check.job) return pane.child(this.instead(`This check runs on ${site ?? "another site"}, where its log is.`, null, openOnSite(), t));
    if (!log || log.loading) {
      return pane.child(h_flex().flex_none().gap(8).items_center().text_size(11.5).text_color(t.dim)
        .child(svg("mods/prs/spinner.svg").size(11).flex_none().text_color(t.working).spin(900))
        .child("Reading the log from GitHub…"));
    }
    if (log.error) {
      return pane.child(this.instead("Could not read this job from GitHub.", firstLine(log.error),
        host.button("check-again", "Try again", t, () => { delete this.logs[check.job]; }, true), t));
    }
    pane.child(this.steps(log.steps ?? [], t));
    if (!readable) return pane.child(this.instead("GitHub gave no log for this job.", firstLine(log.problem), openOnSite(), t));
    return pane.child(this.box(item, check, log, t));
  }
}
