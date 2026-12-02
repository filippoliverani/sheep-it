// Claude limits: each plan limit Claude Code's /usage shows (session, weekly,
// per model), with its share line and whether usage credits are on. `look` in
// usage.js reads Claude Code's OAuth token (macOS Keychain, else its credentials
// file) and asks an undocumented endpoint on api.anthropic.com, which can change
// without notice. Each open looks once unless the last look is under 10 s old;
// `r` looks again, Esc closes. Writes `limits.data`; the token is never kept.
import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, Progress, ProgressTrack, ProgressIndicator } from "gpui-base";
import { exec, props, shared, setShared, closeOverlay, theme, checking } from "herdr";
import { look, viewOf, due, demo } from "./usage.js";

const LEVELS = { normal: "accent", near: "ansi3", over: "ansi1" };

export default class Limits extends View {
  init(_props, cx) {
    this.demo = checking() ? "stale" : props()?.demo ?? null;
    this.loading = false;
    this.handle = cx.focus_handle();
    this.handle.focus();
    cx.timer.after(600, () => this.handle.focus());
    if (this.demo) return;
    if (due(shared("limits.data"), Date.now())) this.look(cx);
  }

  data() {
    return this.demo ? demo(this.demo, Date.now()) : shared("limits.data") ?? null;
  }

  look(cx) {
    if (this.loading || this.demo) return;
    this.loading = true;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const next = await look(shared("limits.data") ?? null, {
          run: exec,
          get: (url, options) => fetch(url, options),
          timeout: (ms) => new Promise((done) => cx.timer.after(ms, done)),
        });
        setShared("limits.data", next);
      } finally {
        this.loading = false;
        cx.notify();
      }
    });
  }

  key(e, cx) {
    const k = e.keystroke;
    if (k === "r") this.look(cx);
    else if (k === "escape") closeOverlay(props()?.overlay);
    else return;
    cx.stop_propagation();
  }

  spinner(t) {
    return svg("mods/workspace-chrome/spinner.svg").size(11).flex_none().text_color(t.working).spin(900);
  }

  row(row, t) {
    const color = t[LEVELS[row.level]];
    return v_flex().flex_none().gap(6)
      .child(h_flex().gap(8).items_center()
        .child(div().id(`${row.id}-name`).flex_1().min_w(0).truncate().text_color(t.foreground).tooltip(row.name).child(row.name))
        .when(Boolean(row.tag), (el) => el.child(div().flex_none().text_size(11).text_color(color).child(row.tag ?? "")))
        .child(div().w(52).flex_none().text_right().font_semibold().text_color(t.foreground).child(row.percent)))
      .child(Progress.new(row.id).value(row.fill).accessibility_label(row.label)
        .child(ProgressTrack.new().w_full().h(6).rounded(3).bg(t.raised).border_1().border_color(t.input).overflow_hidden()
          .child(ProgressIndicator.new().h_full().w(`${row.fill}%`).bg(color))))
      .when(Boolean(row.resets), (el) => el.child(div().truncate().text_size(11).text_color(t.dim).child(row.resets)))
      .when(Boolean(row.share), (el) => el.child(div().truncate().text_size(11).text_color(t.dim).child(row.share ?? "")));
  }

  problem(p, t) {
    return h_flex().flex_none().mx(18).mb(12).px(10).py(8).gap(8).items_start().rounded(7).bg(t.raised).text_size(11.5)
      .child(div().flex_none().font_semibold().text_color(p.quiet ? t.ansi3 : t.ansi1).child("!"))
      .child(v_flex().flex_1().min_w(0).gap(3)
        .child(div().text_color(t.foreground).child(p.text))
        .child(div().text_color(t.dim).child(p.fix))
        .when(p.detail !== p.text, (el) => el.child(div().id("limits-detail").truncate().text_size(11).text_color(t.dim).tooltip(p.detail).child(p.detail)))
        .child(div().id("limits-again").cursor_pointer().text_color(t.accent)
          .on_click((_e, cx) => this.look(cx))
          .child(this.loading ? "Trying…" : "Try again")));
  }

  body(view, t) {
    const kept = Boolean(view.problem) && view.state === "ready";
    return v_flex().id("limits-rows").flex_1().min_h(0).px(18).pb(14).gap(14).overflow_y_scrollbar()
      .when(view.state === "loading", (el) => el.child(h_flex().gap(8).items_center().text_color(t.dim).child(this.spinner(t)).child("Loading…")))
      .when(view.state === "empty", (el) => el.child(div().text_color(t.dim).child("This account has no plan limits to show.")))
      .children(view.rows.map((row) => this.row(row, t).when(kept, (el) => el.opacity(0.6))));
  }

  render() {
    const t = theme();
    const view = viewOf(this.data(), Date.now());
    const hint = (key, label) => h_flex().flex_none().gap(5).child(div().text_color(t.muted).child(key)).child(label);
    return v_flex().id("limits").track_focus(this.handle).on_key_down((e, cx) => this.key(e, cx))
      .size_full().min_h(0).bg(t.popover).text_size(12.8).text_color(t.foreground)
      .child(h_flex().flex_none().px(18).pt(18).pb(14).gap(10).items_center()
        .child(div().flex_1().text_size(15).font_semibold().child("Claude limits"))
        .child(this.loading ? this.spinner(t) : div().text_size(11).text_color(t.dim).child(view.updated))
        .child(div().text_size(11).text_color(t.dim).child("Esc")))
      .when(Boolean(view.problem), (el) => el.child(this.problem(view.problem, t)))
      .child(this.body(view, t))
      .when(Boolean(view.credits), (el) => el.child(div().flex_none().mx(18).py(10).border_t(1).border_color(t.border).text_size(11.5).text_color(t.muted).child(view.credits ?? "")))
      .child(h_flex().h(28).flex_none().px(18).gap(14).items_center().border_t(1).border_color(t.border).text_size(11).text_color(t.dim)
        .child(hint("r", "refresh"))
        .child(hint("esc", "close")));
  }
}
