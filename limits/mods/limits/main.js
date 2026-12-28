import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex, Progress, ProgressTrack, ProgressIndicator } from "gpui-base";
import { exec, props, shared, setShared, closeOverlay, theme, checking, run, window } from "herdr";
import { viewOf, due, demo, demoAgents, pillOf, pollDue } from "./usage.js";
import { SOURCES, noneOf, labelOf } from "./sources.js";
import { config, configure } from "./settings.js";

const LEVELS = { normal: "accent", near: "ansi3", over: "ansi1" };

export default class Limits extends View {
  init(_props, cx) {
    this.demo = checking() ? "stale" : props()?.demo ?? null;
    this.loading = false;
    this.broken = null;
    this.tab = this.agents()[0];
    this.pill = Boolean(props()?.pill);
    if (this.pill) return void this.poll(cx);
    this.handle = cx.focus_handle();
    this.handle.focus();
    cx.timer.after(600, () => this.handle.focus());
    if (this.demo) return;
    cx.spawn(async (cx) => {
      this.broken = await configure();
      this.open(this.agents()[0], cx);
    });
  }

  // The status-row copy (props { pill: true }): looks at every listed agent now, then every `refreshMs` while the
  // window is shown. It never takes the keyboard.
  poll(cx) {
    if (this.demo) return;
    const round = (cx) => {
      const now = Date.now();
      this.look(cx, config.agents.filter((name) => pollDue(shared("limits.data")?.[name], now, config.refreshMs)));
    };
    cx.spawn(async (cx) => {
      this.broken = await configure();
      round(cx);
      cx.timer.every(config.refreshMs, (cx) => { if (window()?.visible) round(cx); });
    });
  }

  agents() {
    return this.demo ? demoAgents(this.demo) : config.agents;
  }

  // Every agent's entry: the demo's, or `limits.data`.
  all() {
    return this.demo ? demo(this.demo, Date.now()) : shared("limits.data");
  }

  data() {
    return this.all()?.[this.tab] ?? null;
  }

  // Shows `name`'s tab, and looks when its data is older than ten seconds.
  open(name, cx) {
    this.tab = name;
    cx.notify();
    if (!this.demo && SOURCES[name] && due(shared("limits.data")?.[name], Date.now())) this.look(cx);
  }

  // The only writer of `limits.data`: the entries of `names` (the open tab's, or those the pill asks for), one after
  // the other, keeping the others, those of agents not listed now included.
  look(cx, names = [this.tab]) {
    const asked = names.filter((name) => SOURCES[name]);
    if (this.loading || this.demo || !asked.length) return;
    this.loading = true;
    cx.notify();
    cx.spawn(async (cx) => {
      const tools = {
        run: exec,
        get: (url, options) => fetch(url, options),
        timeout: (ms) => new Promise((done) => cx.timer.after(ms, done)),
      };
      try {
        for (const name of asked) {
          const next = await SOURCES[name].look(shared("limits.data")?.[name] ?? null, tools);
          setShared("limits.data", { ...shared("limits.data"), [name]: next });
        }
      } finally {
        this.loading = false;
        cx.notify();
        // A tab opened while this look ran found it busy: look for it now.
        if (!this.pill && !asked.includes(this.tab)) this.open(this.tab, cx);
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
        .when(row.pace != null, (el) => el.tooltip(`Even pace: ${Math.round(row.pace)}% of the window gone · used ${row.percent}${row.lasts ? " · lasts to the reset at this rate" : ""}`))
        .child(Progress.new(row.id).value(row.fill).accessibility_label(row.label)
          .child(ProgressTrack.new().w_full().h(10).rounded(5).bg(t.raised).border_1().border_color(t.input).overflow_hidden()
            .child(ProgressIndicator.new().h_full().w(`${row.fill}%`).bg(color))))
        .when(row.pace != null, (el) => el.child(div().absolute().top(-3).h(16).left(`${row.pace}%`).ml(-1).w(2).rounded(1).bg(t.foreground))))
      .when(Boolean(row.resets), (el) => el.child(div().truncate().text_size(11).text_color(t.dim).child(row.resets)))
      .when(Boolean(row.runsOut), (el) => el.child(div().id(`${row.id}-out`).truncate().text_size(11).text_color(t.ansi3).tooltip(row.runsOut).child(row.runsOut ?? "")))
      .when(Boolean(row.share), (el) => el.child(div().truncate().text_size(11).text_color(t.dim).child(row.share ?? "")));
  }

  problem(p, t) {
    return h_flex().flex_none().mx(18).mb(12).px(10).py(8).gap(8).items_start().rounded(7).bg(t.raised).text_size(11.5)
      .child(div().flex_none().font_semibold().text_color(p.quiet ? t.ansi3 : t.ansi1).child("!"))
      .child(v_flex().flex_1().min_w(0).gap(3)
        .child(div().text_color(t.foreground).child(p.text))
        .child(div().text_color(t.dim).child(p.fix))
        .when(p.detail !== p.text, (el) => el.child(div().id("limits-detail").truncate().text_size(11).text_color(t.dim).tooltip(p.detail).child(p.detail)))
        .when(!p.config, (el) => el.child(div().id("limits-again").text_color(this.loading ? t.dim : t.accent)
          .when(!this.loading, (el) => el.cursor_pointer().on_click((_e, cx) => this.look(cx)))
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

  // The status-row copy: each agent's name, a small bar and the percentage of its limit nearest the cap.
  strip(t) {
    const pill = pillOf(this.agents(), this.all(), Date.now());
    const says = this.broken ? `The limits config.js could not be read: ${this.broken}`
      : pill.parts.length ? pill.says : "No listed agent publishes plan usage \u00b7 click to open";
    const bang = (color) => div().flex_none().font_semibold().text_color(color).child("!");
    const part = (p) => {
      const color = p.level === "normal" ? t.muted : t[LEVELS[p.level]];
      return h_flex().flex_none().gap(6).items_center()
        .child(div().child(p.label))
        .when(p.state === "loading", (el) => el.child(this.spinner(t)))
        .when(p.state === "empty", (el) => el.child("\u2013"))
        .when(Boolean(p.percent), (el) => el.child(h_flex().flex_none().gap(6).items_center().when(Boolean(p.problem), (el) => el.opacity(0.6))
          .child(div().w(32).h(4).flex_none().rounded(2).bg(t.input).overflow_hidden().child(div().h_full().w(`${p.fill}%`).bg(color)))
          .child(div().text_color(color).when(p.level !== "normal", (el) => el.font_semibold()).child(p.percent ?? ""))))
        .when(Boolean(p.problem) && !(p.percent && p.problem === "quiet"), (el) => el.child(bang(p.problem === "quiet" ? t.ansi3 : t.ansi1)));
    };
    return h_flex().id("limits-pill").size_full().h(28).px(12).gap(12).items_center().justify_end().bg(t.chrome).border_t(1).border_color(t.border)
      .text_size(11).text_color(t.dim).cursor_pointer().hover((s) => s.bg(t.hover))
      .on_click(() => run("mod.open", { name: "limits" }))
      .tooltip(says).accessibility_label(says)
      .when(this.loading && pill.parts.every((p) => p.state !== "loading"), (el) => el.child(this.spinner(t)))
      .when(Boolean(this.broken), (el) => el.child(bang(t.ansi1)))
      .children(pill.parts.map(part))
      .when(!pill.parts.length, (el) => el.child("Limits"));
  }

  render() {
    const t = theme();
    if (this.pill) return this.strip(t);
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
