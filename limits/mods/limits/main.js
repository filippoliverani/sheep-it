import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, Progress, ProgressTrack, ProgressIndicator } from "gpui-base";
import { exec, props, shared, setShared, closeOverlay, theme, checking } from "herdr";
import { viewOf, due, demo, demoAgents } from "./usage.js";
import { SOURCES, noneOf, labelOf } from "./sources.js";
import { config, configure } from "./settings.js";

const LEVELS = { normal: "accent", near: "ansi3", over: "ansi1" };

export default class Limits extends View {
  init(_props, cx) {
    this.demo = checking() ? "stale" : props()?.demo ?? null;
    this.loading = false;
    this.broken = null;
    this.tab = this.agents()[0];
    this.handle = cx.focus_handle();
    this.handle.focus();
    cx.timer.after(600, () => this.handle.focus());
    if (this.demo) return;
    cx.spawn(async (cx) => {
      this.broken = await configure();
      this.open(this.agents()[0], cx);
    });
  }

  agents() {
    return this.demo ? demoAgents(this.demo) : config.agents;
  }

  data() {
    const all = this.demo ? demo(this.demo, Date.now()) : shared("limits.data");
    return all?.[this.tab] ?? null;
  }

  // Shows `name`'s tab, and looks when its data is older than ten seconds.
  open(name, cx) {
    this.tab = name;
    cx.notify();
    if (!this.demo && SOURCES[name] && due(shared("limits.data")?.[name], Date.now())) this.look(cx);
  }

  // The only writer of `limits.data`: the open tab's entry, keeping the others, those of agents not listed now included.
  look(cx) {
    const name = this.tab;
    const source = SOURCES[name];
    if (this.loading || this.demo || !source) return;
    this.loading = true;
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const next = await source.look(shared("limits.data")?.[name] ?? null, {
          run: exec,
          get: (url, options) => fetch(url, options),
          timeout: (ms) => new Promise((done) => cx.timer.after(ms, done)),
        });
        setShared("limits.data", { ...shared("limits.data"), [name]: next });
      } finally {
        this.loading = false;
        cx.notify();
        // A tab opened while this look ran found it busy: look for it now.
        if (this.tab !== name) this.open(this.tab, cx);
      }
    });
  }

  step(by, cx) {
    const agents = this.agents();
    if (agents.length < 2) return;
    this.open(agents[(agents.indexOf(this.tab) + by + agents.length) % agents.length], cx);
  }

  key(e, cx) {
    const k = e.keystroke;
    const agents = this.agents();
    if (k === "r") this.look(cx);
    else if (k === "escape") closeOverlay(props()?.overlay);
    else if (k === "tab") this.step(1, cx);
    else if (k === "shift-tab") this.step(-1, cx);
    else if (/^[1-9]$/.test(k) && agents.length > 1 && agents[Number(k) - 1]) this.open(agents[Number(k) - 1], cx);
    else return;
    cx.stop_propagation();
  }

  spinner(t) {
    return svg("mods/limits/spinner.svg").size(11).flex_none().text_color(t.working).spin(900);
  }

  row(row, t) {
    const color = t[LEVELS[row.level]];
    return v_flex().flex_none().gap(6)
      .child(h_flex().gap(8).items_center()
        .child(div().id(`${row.id}-name`).flex_1().min_w(0).truncate().text_color(t.foreground).tooltip(row.name).child(row.name))
        .when(Boolean(row.tag), (el) => el.child(div().flex_none().text_size(11).text_color(color).child(row.tag ?? "")))
        .child(div().w(52).flex_none().text_right().font_semibold().text_color(t.foreground).child(row.percent)))
      .child(div().id(`${row.id}-bar`).relative().w_full()
        .when(row.pace != null, (el) => el.tooltip(`Even pace: ${Math.round(row.pace)}% of the window gone · used ${row.percent}`))
        .child(Progress.new(row.id).value(row.fill).accessibility_label(row.label)
          .child(ProgressTrack.new().w_full().h(10).rounded(5).bg(t.raised).border_1().border_color(t.input).overflow_hidden()
            .child(ProgressIndicator.new().h_full().w(`${row.fill}%`).bg(color))))
        .when(row.pace != null, (el) => el.child(div().absolute().top(-3).h(16).left(`${row.pace}%`).ml(-1).w(2).rounded(1).bg(t.foreground))))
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
        .when(!p.config, (el) => el.child(div().id("limits-again").cursor_pointer().text_color(t.accent)
          .on_click((_e, cx) => this.look(cx))
          .child(this.loading ? "Trying…" : "Try again"))));
  }

  // One tab per listed agent, in list order; only with two or more.
  tabs(agents, t) {
    return h_flex().flex_none().px(18).pb(10).gap(14).items_center().text_size(12)
      .children(agents.map((name, i) => {
        const open = name === this.tab;
        return div().id(`limits-tab-${i}`).flex_none().pb(3).cursor_pointer()
          .border_b(2).border_color(open ? t.accent : t.popover).text_color(open ? t.foreground : t.dim)
          .when(open, (el) => el.font_semibold())
          .on_click((_e, cx) => this.open(name, cx))
          .child(labelOf(name));
      }));
  }

  none(name, t) {
    const n = noneOf(name);
    return v_flex().id("limits-rows").flex_1().min_h(0).px(18).pb(14).gap(6)
      .child(div().text_color(t.foreground).child(n.text))
      .when(Boolean(n.fix), (el) => el.child(div().text_size(11.5).text_color(t.dim).child(n.fix ?? "")));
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
    const agents = this.agents();
    const source = SOURCES[this.tab];
    const view = viewOf(source ? this.data() : null, Date.now(), source?.problems);
    const problem = this.broken ? { text: "The limits config.js could not be read.", fix: this.broken, detail: this.broken, quiet: false, config: true } : source && view.problem;
    const hint = (key, label) => h_flex().flex_none().gap(5).child(div().text_color(t.muted).child(key)).child(label);
    return v_flex().id("limits").track_focus(this.handle).on_key_down((e, cx) => this.key(e, cx))
      .size_full().min_h(0).bg(t.popover).text_size(12.8).text_color(t.foreground)
      .child(h_flex().flex_none().px(18).pt(18).pb(14).gap(10).items_center()
        .child(div().flex_1().text_size(15).font_semibold().child(agents.length > 1 ? "Limits" : `${labelOf(agents[0])} limits`))
        .child(this.loading ? this.spinner(t) : div().text_size(11).text_color(t.dim).child(source ? view.updated : "")))
      .when(agents.length > 1, (el) => el.child(this.tabs(agents, t)))
      .when(Boolean(problem), (el) => el.child(this.problem(problem, t)))
      .child(source ? this.body(view, t) : this.none(this.tab, t))
      .when(Boolean(source && view.credits), (el) => el.child(div().flex_none().mx(18).py(10).border_t(1).border_color(t.border).text_size(11.5).text_color(t.muted).child(view.credits ?? "")))
      .child(h_flex().h(28).flex_none().px(18).gap(14).items_center().border_t(1).border_color(t.border).text_size(11).text_color(t.dim)
        .when(Boolean(source), (el) => el.child(hint("r", "refresh")))
        .when(agents.length > 1, (el) => el.child(hint("tab", "switch")))
        .child(hint("esc", "close")));
  }
}
