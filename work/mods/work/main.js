import { View, div, svg, image } from "gpui-kit";
import { v_flex, h_flex, InputState, Input, ScrollHandle, TextView } from "gpui-base";
import { spaces, panes, run, theme, props, shared, setShared, closeOverlay, openOverlay, notify, checking, window, appHome } from "herdr";
import { config, configure } from "./settings.js";
import { problemsOf } from "./problems.js";
import { when } from "./comments.js";
import { html } from "./plain.js";
import { numberWidth } from "./numbers.js";
import { buttonOf } from "./busy.js";
import { SOURCES, load, fresh, rowsOf, landingAt, scopesOf, scopeFor, jump, homesFor, repoFor, ticketDetail, slugOf, nestedNumbers, shortKey, keyOn, worktreeFor, spaceAt, projectOf, trackerOf, DEMO, DEMO_DETAIL, DEMO_TRACKERS } from "./data.js";

const CI = { SUCCESS: ["✓", "ansi2"], FAILURE: ["✗", "ansi1"], ERROR: ["✗", "ansi1"], PENDING: ["◌", "ansi3"], EXPECTED: ["◌", "ansi3"] };
// A ticket's stage, before its status: a dash until it starts, then a dot. Neither is a ring, which says worktree (○) or pending (◌).
const STAGE = {
  backlog: (el, t) => el.w(8).h(2).bg(t.dim),
  todo: (el, t) => el.w(8).h(2).bg(t.dim),
  started: (el, t) => el.size(8).bg(t.ansi3),
  done: (el, t) => el.size(8).bg(t.ansi2),
};
const REVIEW = { APPROVED: ["approved", "ansi2"], CHANGES_REQUESTED: ["changes", "ansi1"], REVIEW_REQUIRED: ["needs review", "dim"] };
const OVERLAY = { mod: "work", kind: "dialog", width: 0.92, height: 0.85 };
const PRS = { mod: "prs", kind: "dialog", width: 0.92, height: 0.85 };
const cmd = () => (window()?.platform === "macos" ? "⌘" : "Ctrl+");
// Herdr's dialog title size: the header and the detail title share it, as in prs.
const TITLE = 15;
// The list's key column: a ticket's key, an unlinked pull request's number or a worktree's branch mark, so every title starts on one edge.
const KEY_W = 76;
// A question the footer asks before acting: the question, the keys that answer it, then esc.
const confirmLine = (question, ...answers) => [question, ...answers, "esc cancel"].join("  ·  ");

const starts = (verb) => verb.startsWith(`Start with ${config.agent[0]}`);

// Herdr's fetch has no timeout: a look still running after this long is given up on.
const STALLED_MS = 180000;

function age(ms) {
  const s = (Date.now() - ms) / 1000;
  if (s < 90) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  return `${Math.floor(s / 3600)}h ago`;
}

export default class Work extends View {
  init(_props, cx) {
    const p = props() ?? {};
    this.demo = checking() || Boolean(p.demo);
    this.overlay = p.overlay ?? null;
    this.panel = Boolean(p.panel);
    this.alone = !this.panel && Boolean(p.alone);
    this.filter = "";
    this.sel = p.select ?? null;
    this.wanted = p.select ?? null;
    this.revealed = !this.sel;
    this.at = this.panel ? null : p.at ?? null;
    this.note = null;
    this.details = {};
    this.asked = null;
    this.busy = null;
    this.confirm = null;
    this.pick = null;
    this.copied = null;
    this.loading = false;
    this.ready = false;
    this.missing = null;
    this.scroll = ScrollHandle.new();
    this.handle = cx.focus_handle();
    if (this.alone) {
      this.handle.focus();
      cx.timer.after(600, () => this.handle.focus());
    } else if (!this.panel) {
      this.input = InputState.new({ placeholder: "Ticket, pull request, branch, project…" });
      this.input.on("change", (_e, cx) => {
        this.filter = this.input.value();
        this.note = null;
        this.sel = null;
        this.confirm = null;
        this.pick = null;
        cx.notify();
      });
      this.input.on("submit", (_e, cx) => this.enter(cx));
      this.input.focus();
      cx.timer.after(600, () => this.input.focus());
    }
    if (this.demo) return;
    // From a timer, not from here: opened by a menu that closes, a look started now is cancelled with the menu and its
    // promise never settles.
    cx.timer.after(0, async (cx) => {
      this.missing = await configure();
      this.ready = !this.missing;
      cx.notify();
      if (!this.ready) return;
      this.refresh(cx);
      // Every copy runs this timer: a look another copy stored within the period counts.
      cx.timer.every(config.refreshMs, (cx) => { if (window()?.visible) this.refresh(cx, { within: config.refreshMs * 0.9 }); });
    });
  }

  enter(cx) {
    if (this.pick) {
      const p = this.pick;
      this.pick = null;
      const row = this.current();
      if (row?.kind === "ticket" && row.ticket.key === p.key) this.start(row.ticket, this.homes(p.key)[p.i]);
      return cx.notify();
    }
    const c = this.confirm;
    if (c) {
      this.confirm = null;
      const row = this.current();
      if (row?.kind === "ticket" && row.ticket.key === c.key) this.transition(row.ticket, c.status, cx);
      return cx.notify();
    }
    this.go(this.current(), cx);
  }

  data() {
    if (this.demo) return checking() ? DEMO : { ...DEMO, errors: [] };
    return fresh(shared("work.data"));
  }

  trackers() {
    return this.demo ? DEMO_TRACKERS : config.trackers;
  }

  brand(tracker, size, color) {
    const x = this.trackers()[tracker];
    return x?.icon ? svg(x.icon).size(size).flex_none().text_color(color).accessibility_label(x.name ?? "") : null;
  }

  site(row) {
    return (row?.kind === "ticket" && this.trackers()[row.ticket.tracker]?.name) || "browser";
  }

  settle() {
    if (!this.at || this.demo) return;
    const d = this.data();
    const landed = landingAt(d ? rowsOf(d, "", spaces(), panes()) : [], this.at, this.ready && !this.loading);
    if (!landed) return;
    this.at = null;
    if (landed.id) {
      this.sel = landed.id;
      this.wanted = landed.id;
      this.revealed = false;
    } else if (this.alone) {
      notify({ title: "Nothing in Work Switcher for this space", level: "info" });
      this.done();
    } else this.note = "Nothing in Work Switcher for this space";
  }

  only() {
    return this.demo ? null : scopeFor(this.data(), shared("work.filter"), this.wanted, spaces(), panes());
  }

  scopes() {
    return scopesOf(rowsOf(this.data(), "", spaces(), panes()));
  }

  choose(key, cx) {
    if (this.demo) return;
    setShared("work.filter", key);
    this.wanted = null;
    if (!rowsOf(this.data(), this.filter, spaces(), panes(), key).some((r) => r.id === this.sel)) {
      this.sel = null;
      this.scroll.scroll_to_item(0);
    }
    this.confirm = null;
    this.pick = null;
    cx.notify();
  }

  rows() {
    return rowsOf(this.data(), this.filter, spaces(), panes(), this.only());
  }

  current() {
    const pick = this.rows().filter((r) => r.kind !== "project");
    return pick.find((r) => r.id === this.sel) ?? (this.alone && !this.demo ? null : pick[0]) ?? null;
  }

  refresh(cx, { now = false, again = false, within = 30000 } = {}) {
    if (this.demo || !this.ready) return;
    if (this.loading && Date.now() - this.loadingSince < STALLED_MS) return;
    const d = fresh(shared("work.data"));
    if (!now && d && Date.now() - d.at < within) return;
    const started = Date.now();
    this.loading = true;
    this.loadingSince = started;
    cx.notify();
    cx.spawn(async (cx) => {
      try { await this.store(again, () => cx.notify()); } catch (e) { notify({ title: "Work Switcher: refresh failed", body: String(e?.message ?? e), level: "error" }); }
      if (this.loadingSince === started) this.loading = false;
      cx.notify();
    });
  }

  // A look, stored with the first one load() hands over early, unless a look
  // that started later was stored meanwhile: the timer, a refresh, a worktree
  // made and a ticket moved each start one, and they can overlap.
  async store(again = false, early = () => {}) {
    const started = Date.now();
    const keep = (d) => {
      if ((fresh(shared("work.data"))?.started ?? 0) > started) return false;
      setShared("work.data", { ...d, started });
      return true;
    };
    keep(await load(fresh(shared("work.data")), again, (d) => { if (keep(d)) early(); }));
  }

  again(cx) {
    this.details = Object.fromEntries(Object.entries(this.details).filter(([, d]) => d.loading));
    this.refresh(cx, { now: true, again: true });
  }

  done() {
    if (this.overlay) closeOverlay(this.overlay);
  }

  show(space) {
    this.done();
    run("space.select", { id: space.id });
  }

  open(path, name) {
    this.done();
    const space = spaceAt(path, spaces(), panes());
    if (space) run("space.select", { id: space.id });
    else run("space.new", { folder: path, name });
  }

  verb(row) {
    if (row.kind === "ticket") {
      const kid = row.kids.find((k) => k.space) ?? (row.space ? null : row.kids.find((k) => k.tree) ?? row.kids[0]);
      if (kid) return this.verb(kid);
      const homes = this.homes(row.ticket.key).length;
      return row.space ? "Go to space" : !homes && this.url(row) ? `Open in ${this.site(row)}` : `Start with ${config.agent[0]}${homes > 1 ? " in…" : ""}`;
    }
    if (row.space) return "Go to space";
    if (row.tree) return "Open a space on its worktree";
    return this.data()?.repos.some((r) => r.slug === row.pr.repo) ? "Create worktree and open" : "Open in browser";
  }

  // `asked` is the row whose button started it: a ticket goes to one of its own rows.
  go(row, cx, asked = row) {
    if (!row || this.busy || this.demo) return;
    if (row.kind === "ticket") {
      const kid = row.kids.find((k) => k.space) ?? (row.space ? null : row.kids.find((k) => k.tree) ?? row.kids[0]);
      if (kid) return this.go(kid, cx, asked);
      if (row.space) return this.show(row.space);
      const link = this.url(row);
      return !this.homes(row.ticket.key).length && link ? cx.open_url(link) : this.begin(row.ticket, cx);
    }
    if (row.space) return this.show(row.space);
    const place = row.tree ?? row.pr;
    const name = [row.pr?.key ?? keyOn(this.data(), place), slugOf(place.branch)].filter(Boolean).join(" ");
    if (row.tree) return this.open(row.tree.path, name);
    const repo = this.data().repos.find((r) => r.slug === row.pr.repo);
    if (!repo) return cx.open_url(row.pr.url);
    this.busy = { id: `go ${asked.id}`, says: `Opening #${row.pr.number}…` };
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        const path = await worktreeFor(repo.path, row.pr);
        this.busy = null;
        this.open(path, name);
        await this.store();
      } catch (e) {
        this.busy = null;
        notify({ title: `Worktree for #${row.pr.number} failed`, body: String(e?.message ?? e), level: "error" });
      }
      cx.notify();
    });
  }

  homes(key) {
    return homesFor(this.data()?.repos ?? [], key);
  }

  begin(ticket, cx) {
    const homes = this.homes(ticket.key);
    if (homes.length < 2) return this.start(ticket);
    this.pick = { key: ticket.key, i: repoFor(homes, this.demo ? null : shared("work.repos")?.[ticket.project]) };
    this.confirm = null;
    this.note = null;
    cx.notify();
  }

  start(ticket, repo = this.homes(ticket.key)[0]) {
    if (this.demo) return;
    if (!repo) return notify({ title: "Work Switcher: no repo", body: `config.js lists no ${this.data()?.repos.length ? `checkout of ${ticket.project}` : "local checkout"}.`, level: "error" });
    setShared("work.repos", { ...shared("work.repos"), [ticket.project]: repo.path });
    this.done();
    const task = (trackerOf(ticket)?.startTask ?? config.startTask).replaceAll("{key}", ticket.key);
    run("space.new", { folder: repo.path, name: ticket.key, argv: config.agent, task });
  }

  transition(ticket, status, cx) {
    if (this.busy) return;
    this.busy = { id: `move ${ticket.key} ${status}`, says: `Moving ${ticket.key} to ${status}…` };
    cx.notify();
    cx.spawn(async (cx) => {
      try {
        await trackerOf(ticket).transition(ticket.key, status);
        delete this.details[`t:${ticket.key}`];
        await this.store();
      } catch (e) {
        notify({ title: `${ticket.key} did not move`, body: String(e?.message ?? e), level: "error" });
      }
      this.busy = null;
      cx.notify();
    });
  }

  arm(ticket, status, cx) {
    if (this.busy) return;
    this.note = null;
    if (this.confirm?.key === ticket.key && this.confirm.status === status) {
      this.confirm = null;
      this.transition(ticket, status, cx);
    } else {
      this.confirm = { key: ticket.key, status };
      this.pick = null;
    }
    cx.notify();
  }

  hasPrs() {
    return this.demo || Boolean(shared("prs.data"));
  }

  // Alone there is no list to reach a ticket's pull request row in, so the ticket stands for its first.
  prOf(row) {
    return row?.pr ?? (this.alone ? row?.kids?.find((k) => k.pr)?.pr : null) ?? null;
  }

  read(row) {
    const pr = this.prOf(row);
    if (this.demo || !pr || !this.hasPrs()) return;
    this.done();
    openOverlay(this.alone ? { ...PRS, width: 0.6, props: { select: pr.url, alone: true } } : { ...PRS, props: { select: pr.url } });
  }

  url(row) {
    return row.kind === "ticket" ? trackerOf(row.ticket)?.url?.(row.ticket.key) ?? null : row.pr?.url ?? null;
  }

  // Not before `ready`: the first draw can still belong to the menu that opened the dialog, and its timer goes with the menu.
  want(row, cx) {
    if (!this.ready || !row || row.kind !== "ticket" || this.details[row.id] || this.asked === row.id || this.demo) return;
    this.asked = row.id;
    cx.timer.after(200, (cx) => {
      if (this.asked !== row.id) return;
      this.asked = null;
      if (this.current()?.id !== row.id) return;
      this.details[row.id] = { loading: true };
      cx.notify();
      cx.spawn(async (cx) => {
        try { this.details[row.id] = await ticketDetail(row.ticket); } catch (e) { this.details[row.id] = { error: String(e?.message ?? e) }; }
        cx.notify();
      });
    });
  }

  // Where a row lives. It takes no room when there is nothing to say, so every row's last mark ends on the row's right edge.
  mark(row, t) {
    if (!row.space && !row.tree) return null;
    return div().flex_none().text_color(row.space ? (row.space.active ? t.foreground : t.accent) : t.dim).child(row.space ? "●" : "○");
  }

  row(r, t, on, first, numberW) {
    if (r.kind === "project") {
      const mark = this.brand(r.tracker, 11, t.dim);
      return h_flex().id(r.id).h(first ? 26 : 32).flex_none().px(12).pt(first ? 6 : 12).gap(6).items_center().text_size(11).font_semibold().text_color(t.dim)
        .when(Boolean(mark), (el) => el.child(mark))
        .child(div().min_w(0).truncate().text_color(t.muted).child(r.title))
        .when(Boolean(r.key) && r.key !== r.title, (el) => el.child(div().flex_none().child(r.key)))
        .when(r.count > 0, (el) => el.child(div().flex_none().child(String(r.count))));
    }
    const base = h_flex().id(`row-${r.id}`).flex_none().mx(4).px(8).gap(8).items_center().rounded(7).cursor_pointer()
      .when(on, (el) => el.bg(t.selected))
      .when(!on, (el) => el.hover((s) => s.bg(t.hover)))
      .on_click((e, cx) => {
        if (this.panel && r.kind === "ticket" && starts(this.verb(r))) return openOverlay({ ...OVERLAY, props: { select: r.id } });
        if (this.alone) return r.pr && this.hasPrs() ? this.read(r) : this.go(r, cx);
        if (this.panel || this.sel === r.id || e.click_count === 2) return this.go(r, cx);
        this.sel = r.id;
        this.confirm = null;
        this.pick = null;
        cx.notify();
      })
      .on_mouse_down("right", () => openOverlay({ ...OVERLAY, props: { select: r.id } }));
    if (r.kind === "ticket") {
      const lit = r.space ?? r.kids.find((k) => k.space)?.space ?? null;
      const mark = this.mark({ space: r.kids.length ? null : lit }, t);
      return base.h(30)
        .child(div().flex_none().min_w(KEY_W).whitespace_nowrap().text_color(on ? t.foreground : t.muted).child(shortKey(r.ticket.key)))
        .child(div().flex_1().min_w(0).truncate().text_color(t.foreground).child(r.ticket.summary))
        .when(!this.panel && Boolean(STAGE[r.ticket.stage]), (el) => el.child(STAGE[r.ticket.stage](div().flex_none().rounded_full(), t)))
        .when(!this.panel && Boolean(r.ticket.status), (el) => el.child(div().flex_none().max_w(96).truncate().text_size(11).text_color(r.listed ? t.muted : t.dim).child(r.ticket.status)))
        .when(Boolean(mark), (el) => el.child(mark));
    }
    const p = r.pr;
    const ci = p && CI[p.ci];
    const review = p && REVIEW[p.review];
    // A pull request or worktree under a ticket hangs from the ticket's summary, in the muted colour (in the side panel
    // by Herdr's sidebar indent, 22px, to leave the branch name room); one standing alone puts its number or branch mark
    // in the key column and its title in the foreground, its repo dim before it. Under a ticket the number or branch mark
    // sits in a column as wide as the widest number, so the branch names start on one edge.
    const nested = Boolean(r.child) && !this.alone;
    const alone = !r.child && !this.alone;
    const repo = !r.child && p ? p.repo.split("/").pop() : null;
    const id = p ? div().text_color(p.draft ? t.dim : t.muted).child(`#${p.number}`) : svg("mods/work/branch.svg").size(12).text_color(t.dim);
    const mark = this.mark(r, t);
    return base.h(26).when(nested, (el) => el.pl(8 + (this.panel ? 22 : KEY_W + 8)))
      .child(alone ? div().flex_none().min_w(KEY_W).child(id) : div().flex_none().min_w(numberW).child(id))
      .child(h_flex().flex_1().min_w(0).gap(4).items_center()
        .when(Boolean(repo), (el) => el.child(div().flex_none().text_color(t.dim).child(`${repo} ·`)))
        .child(div().flex_1().min_w(0).truncate().text_color(on || (alone && !p?.draft) ? t.foreground : t.muted).child(r.child || !p ? slugOf((r.tree ?? p).branch) : p.title)))
      .when(Boolean(p?.linked && p.author), (el) => el.child(div().flex_none().max_w(96).truncate().text_size(11).text_color(t.dim).child(p.author)))
      .when(Boolean(p?.draft), (el) => el.child(div().flex_none().text_size(11).text_color(t.dim).child("draft")))
      .when(Boolean(review) && !this.panel, (el) => el.child(div().flex_none().text_size(11).text_color(t[review[1]]).child(review[0])))
      .when(Boolean(ci), (el) => el.child(div().flex_none().text_color(t[ci[1]]).child(ci[0])))
      .when(Boolean(mark), (el) => el.child(mark));
  }

  // `slow` is the action's id in `busy`, for one that waits its turn; without it the button always works.
  button(id, label, t, action, primary = false, slow = null) {
    const b = buttonOf(slow && this.busy, slow, label);
    const solid = primary && b.state !== "working";
    return div().id(id).h(26).px(10).gap(6).flex().flex_none().items_center().rounded(6).text_size(12)
      .bg(solid ? t.solid : t.raised).text_color(solid ? t.solid_foreground : t.foreground)
      .when(b.state === "ready", (el) => el.cursor_pointer().hover((s) => s.opacity(0.8)).on_click((_e, cx) => action(cx)))
      .when(b.state === "blocked", (el) => el.opacity(0.5))
      .when(b.state === "working", (el) => el.child(svg("mods/work/spinner.svg").size(11).flex_none().text_color(t.working).spin(900)))
      .child(b.label);
  }

  plain(id, text, color) {
    return TextView.html(id, `<span>${html(text)}</span>`).selectable(true).text_color(color);
  }

  copyable(el, id, text) {
    return el.id(id).cursor_pointer().tooltip(`Copy ${text}`).accessibility_label(`Copy ${text}`)
      .on_click((_e, cx) => { cx.write_to_clipboard(text); this.note = `Copied ${text}`; cx.notify(); });
  }

  detail(row, t) {
    const pane = v_flex().flex_1().min_w(0).h_full().p(14).gap(10).when(!this.alone, (el) => el.border_l(1).border_color(t.border));
    if (!row && this.alone) return pane.child(div().text_color(t.dim).child(this.at ? "Looking for this space’s ticket…" : "This row left Work Switcher."));
    if (!row) return pane;
    const d = this.demo && row.kind === "ticket" ? DEMO_DETAIL : this.details[row.id] ?? {};
    const p = row.pr;
    const [title, tag] = row.kind === "ticket" ? [row.ticket.summary, shortKey(row.ticket.key)] : p ? [p.title, `#${p.number}`] : [row.tree.branch, null];
    const project = row.kind === "ticket" ? projectOf(this.data(), row.ticket) : null;
    const facts = row.kind === "ticket" ? [project?.name ?? row.ticket.project, row.ticket.type, row.ticket.priority, row.ticket.status]
      : p ? [p.repo, p.branch, p.linked && p.author ? `by ${p.author}` : null, p.draft ? "draft" : null, REVIEW[p.review]?.[0]]
      : [row.tree.repo, row.tree.path];
    const where = row.kind === "ticket" ? null : row.space ? `● open in space “${row.space.name}”` : row.tree ? "○ worktree without a space" : "no worktree yet";
    const link = this.url(row);
    const verb = this.verb(row);
    const own = row.kind !== "ticket" || !row.kids.length;
    const web = `Open in ${this.site(row)}`;
    const mark = row.kind === "ticket" ? this.brand(row.ticket.tracker, 14, t.dim) : null;
    const moves = !this.data()?.reading && row.kind === "ticket" && trackerOf(row.ticket)?.transition ? (project?.statuses ?? []).filter((s) => s !== row.ticket.status) : [];
    const homes = row.kind === "ticket" ? this.homes(row.ticket.key) : [];
    const armed = row.kind === "ticket" && this.pick?.key === row.ticket.key ? this.pick : null;
    return pane
      .child(h_flex().flex_none().gap(8).items_start()
        .child(div().flex_1().min_w(0).text_size(TITLE).font_semibold().text_color(t.foreground).child(this.plain(`sel-title-${row.id}`, title, t.foreground)))
        .when(Boolean(mark), (el) => el.child(mark.mt(4)))
        .when(Boolean(tag), (el) => el.child(this.copyable(div().flex_none().px(4).mx(-4).rounded(5).text_size(TITLE).text_color(t.dim).hover((s) => s.bg(t.hover)).child(tag), `copy-tag-${row.id}`, row.ticket?.key ?? tag))))
      .child(div().text_size(11.5).text_color(t.dim).child(this.plain(`sel-facts-${row.id}`, [...facts, where].filter(Boolean).join("  ·  "), t.dim)))
      .child(h_flex().flex_none().flex_wrap().gap(6)
        .child(this.button("act-go", verb, t, (cx) => this.go(row, cx), true, `go ${row.id}`))
        .when(row.kind === "ticket" && homes.length <= 1 && !starts(verb) && !(own && verb === web), (el) => el.child(this.button("act-new", "New session", t, () => this.start(row.ticket))))
        .when(Boolean(p) && this.hasPrs(), (el) => el.child(this.button("act-read", "Read in PR Inbox", t, () => this.read(row))))
        .when(Boolean(link) && !(own && verb === web), (el) => el.child(this.button("act-web", web, t, (cx) => cx.open_url(link)))))
      .when(homes.length > 1 && !armed, (el) => el.child(h_flex().flex_none().flex_wrap().gap(6).items_center()
        .child(div().text_size(11.5).text_color(t.dim).child("New session in"))
        .children(homes.map((r, i) => this.button(`act-start-${i}`, r.slug.split("/").pop(), t, () => { this.pick = null; this.start(row.ticket, r); })))))
      .when(homes.length > 1 && Boolean(armed), (el) => el.child(v_flex().flex_none().gap(2)
        .child(div().text_size(11.5).text_color(t.dim).child("Start in"))
        .children(homes.map((r, i) => h_flex().id(`act-in-${i}`).h(26).px(8).gap(6).flex_none().items_center().rounded(6).text_size(12).cursor_pointer()
          .when(i === armed.i, (el) => el.bg(t.selected))
          .when(i !== armed.i, (el) => el.hover((s) => s.bg(t.hover)))
          .on_click(() => { this.pick = null; this.start(row.ticket, r); })
          .child(div().w(10).flex_none().text_color(t.foreground).child(i === armed.i ? "›" : ""))
          .child(div().flex_1().min_w(0).truncate().text_color(t.foreground).child(r.slug.split("/").pop()))
          .when(i === armed.i, (el) => el.child(div().flex_none().text_size(11).text_color(t.dim).child("⏎")))))))
      .when(moves.length > 0, (el) => el.child(h_flex().flex_none().flex_wrap().gap(6).items_center()
        .child(div().text_size(11.5).text_color(t.dim).child("Move to"))
        .children(moves.map((s, i) => this.button(`act-move-${i}`, this.confirm?.key === row.ticket.key && this.confirm.status === s ? `Confirm ${s}` : s, t, (cx) => this.arm(row.ticket, s, cx), false, `move ${row.ticket.key} ${s}`)))))
      .when(this.alone && row.kind === "ticket" && row.kids.length > 0, (el) => el.child(v_flex().flex_none().py(4).rounded(8).border_1().border_color(t.border)
        .children(row.kids.map((k) => this.row(k, t, false, false, this.numberW())))))
      .child(v_flex().id("work-body").flex_1().min_h(0).gap(10).overflow_y_scrollbar().text_size(12.5).text_color(t.foreground)
        .when(Boolean(d.loading), (el) => el.child(div().flex_none().text_color(t.dim).child("Loading…")))
        .when(Boolean(d.error), (el) => el.child(div().flex_none().text_color(t.ansi1).child(this.plain(`sel-error-${row.id}`, `Could not load this ticket: ${String(d.error).split("\n")[0]} · ${cmd()}R tries again`, t.ansi1))))
        .when(Boolean(d.md) && Boolean(d.description), (el) => el.child(div().flex_none().child(TextView.markdown(`md-${row.id}`, d.description).selectable(true))))
        .when(Boolean(d.md) && !d.description, (el) => el.child(div().flex_none().text_color(t.dim).child("No description.")))
        .when(Boolean(d.heading), (el) => el.child(div().flex_none().pt(10).border_t(1).border_color(t.border).text_size(11.5).text_color(t.dim).child(d.heading)))
        .children((d.comments ?? []).map((c) => this.comment(`md-${row.id}-c-${c.id}`, c, t)))
        .when(Boolean(d.note), (el) => el.child(div().flex_none().text_size(11.5).text_color(t.dim).child(d.note))));
  }

  comment(id, c, t) {
    const who = c.author || "?";
    return v_flex().flex_none().rounded(8).border_1().border_color(t.border).overflow_hidden()
      .child(h_flex().h(32).flex_none().px(10).gap(8).items_center().bg(t.raised).border_b(1).border_color(t.border)
        .child(h_flex().size(20).flex_none().rounded_full().items_center().justify_center().bg(t.raised).border_1().border_color(t.border)
          .text_size(10).font_semibold().text_color(t.muted).child(who[0].toUpperCase()))
        .child(div().min_w(0).truncate().text_size(12).font_semibold().text_color(t.foreground).child(who))
        .child(div().flex_none().text_size(11).text_color(t.dim).child(`commented ${when(c.at)}`.trim())))
      .child(div().px(12).py(10).child(TextView.markdown(id, c.body ?? "").selectable(true)));
  }

  unset(t) {
    return v_flex().flex_1().min_h(0).p(14).gap(6).text_size(12.5)
      .child(div().text_color(t.foreground).child(`Work Switcher needs a config.js: copy config.example.js to config.js in ${appHome()}/mods/work, then edit it.`))
      .child(div().text_size(11).text_color(t.dim).child(this.missing));
  }

  status(t) {
    const d = this.data();
    return h_flex().flex_none().gap(8).items_center().text_size(11).text_color(t.dim)
      .when(this.loading, (el) => el.child(svg("mods/work/spinner.svg").size(11).flex_none().text_color(t.working).spin(900)))
      .when(Boolean(d?.at), (el) => el.child(this.panel ? age(d.at) : `Updated ${age(d.at)}`));
  }

  chips(t) {
    const scopes = this.scopes();
    const on = this.only();
    const chip = (id, label, count, key, tracker = null) => {
      const mark = this.brand(tracker, 11, on === key ? t.foreground : t.dim);
      return h_flex().id(id).h(24).px(8).gap(4).flex_none().items_center().rounded(6).text_size(11).cursor_pointer()
        .when(on === key, (el) => el.bg(t.selected).text_color(t.foreground).font_semibold())
        .when(on !== key, (el) => el.text_color(t.dim).hover((s) => s.bg(t.hover)))
        .on_click((_e, cx) => this.choose(key, cx))
        .when(Boolean(mark), (el) => el.child(mark))
        .child(label).child(div().text_color(t.dim).child(String(count)));
    };
    return h_flex().flex_none().flex_wrap().gap(4).pl(8).pr(12).py(4).items_center()
      .child(chip("chip-all", "All", scopes.reduce((n, s) => n + s.count, 0), null))
      .children(scopes.map((s) => chip(s.key ? `chip-${s.key}` : "chip-other", s.key || "Other", s.count, s.key, s.tracker)))
      .when(!this.panel, (el) => el.child(div().flex_1()).child(div().flex_none().text_color(t.dim).child(`${cmd()}F next`)));
  }

  problems(t) {
    const list = problemsOf(this.data()?.errors ?? [], `${cmd()}R`, SOURCES);
    return v_flex().flex_none().mx(4).mt(4).px(8).py(6).gap(3).rounded(7).bg(t.raised).text_size(11.5)
      .children(list.map((p, n) => h_flex().gap(6).items_start()
        .child(div().flex_none().text_color(p.quiet ? t.ansi3 : t.ansi1).child("!"))
        .child(v_flex().flex_1().min_w(0)
          .child(div().text_color(t.foreground).child(p.text))
          .when(Boolean(p.fix), (el) => el.child(h_flex().flex_wrap().gap(8)
            .child(div().text_color(t.dim).child(p.fix ?? ""))
            .when(Boolean(p.command), (el) => el.child(div().id(`work-copy-${n}`).cursor_pointer().text_color(t.accent)
              .on_click((_e, cx) => { cx.write_to_clipboard(p.command); this.copied = p.command; cx.notify(); })
              .child(this.copied === p.command ? "Copied" : "Copy")))))
          .when(p.kind !== "other", (el) => el.child(div().id(`work-raw-${n}`).truncate().text_color(t.dim).tooltip(p.raw).child(p.raw))))))
      .child(h_flex().flex_wrap().gap(8)
        .child(div().text_color(t.dim).child("A source that failed keeps its last rows."))
        .child(div().id("work-again").text_color(this.loading ? t.dim : t.accent)
          .when(!this.loading, (el) => el.cursor_pointer().on_click((_e, cx) => this.again(cx)))
          .child(this.loading ? "Trying…" : "Try again")));
  }

  empty(t) {
    const text = !this.data() ? "Loading…" : this.filter.trim() ? `Nothing matches “${this.filter.trim()}”.` : "Nothing assigned, no open pull requests, no worktrees.";
    return div().p(14).text_color(t.dim).child(text);
  }

  // The number column under a ticket, from every number listed under one, not only the shown ones, so filtering does
  // not move the branch names.
  numberW() {
    const d = this.data();
    return numberWidth(d ? nestedNumbers(d) : []);
  }

  list(rows, sel, t) {
    const numberW = this.numberW();
    return v_flex().id("work-list").flex_1().min_h(0).pb(8).overflow_y_scrollbar().track_scroll(this.scroll)
      .children(rows.map((r, i) => this.row(r, t, r === sel, i === 0, numberW)));
  }

  render(cx) {
    this.settle();
    const t = theme();
    const rows = this.rows();
    const errors = this.data()?.errors ?? [];
    const several = this.scopes().length > 1;
    const pick = rows.filter((r) => r.kind !== "project");
    const sel = this.panel ? null : pick.find((r) => r.id === this.sel) ?? (this.alone && !this.demo ? null : pick[0]) ?? null;
    if (this.panel) {
      return v_flex().id("work").size_full().min_h(0).bg(t.chrome).text_size(12.8)
        .child(h_flex().h(34).flex_none().pl(14).pr(8).gap(8).items_center().border_b(1).border_color(t.border)
          .child(image("mods/work/sheep.png").size(18).flex_none())
          .child(div().flex_1().text_size(11.5).text_color(t.dim).child("Work Switcher"))
          .child(this.status(t))
          .child(div().id("work-refresh").px(6).h(24).flex().items_center().rounded(5).text_size(11).text_color(t.dim).cursor_pointer()
            .hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click((_e, cx) => this.refresh(cx, { now: true, again: true })).child("Refresh"))
          .child(div().id("work-open").px(6).h(24).flex().items_center().rounded(5).text_size(11).text_color(t.dim).cursor_pointer()
            .hover((s) => s.bg(t.hover).text_color(t.foreground)).on_click(() => openOverlay(OVERLAY)).child("Open")))
        .child(this.missing ? this.unset(t) : v_flex().flex_1().min_h(0)
          .when(errors.length > 0, (el) => el.child(this.problems(t)))
          .when(several, (el) => el.child(this.chips(t)))
          .child(rows.length ? this.list(rows, sel, t) : this.empty(t)));
    }
    this.want(sel, cx);
    const c = this.confirm;
    const pk = this.pick;
    const move = (by) => {
      if (this.alone || !pick.length) return;
      const next = pick[(Math.max(0, pick.indexOf(sel)) + by + pick.length) % pick.length];
      this.sel = next.id;
      this.scroll.scroll_to_item(rows.indexOf(next));
    };
    if (!this.revealed && sel && sel.id === this.sel) {
      this.revealed = true;
      this.scroll.scroll_to_item(rows.indexOf(sel));
    }
    return v_flex().id("work").track_focus(this.handle).size_full().min_h(0).bg(t.popover).text_size(12.8)
      .on_key_down((e, cx) => {
        if (this.note) { this.note = null; cx.notify(); }
        const k = e.key, mod = e.modifiers.platform || e.modifiers.control;
        if (this.pick && !e.modifiers.alt && !mod && (k === "up" || k === "down")) {
          const n = this.homes(this.pick.key).length;
          this.pick = { ...this.pick, i: (this.pick.i + (k === "down" ? 1 : n - 1)) % n };
          cx.stop_propagation();
          return cx.notify();
        }
        if (this.pick && k !== "enter") {
          this.pick = null;
          cx.notify();
          if (k === "escape") return cx.stop_propagation();
        }
        if (this.confirm && k !== "enter") {
          this.confirm = null;
          cx.notify();
          if (k === "escape") return cx.stop_propagation();
        }
        if (k === "escape" && this.filter) {
          this.input.set_value("");
          this.filter = "";
          this.sel = null;
          cx.stop_propagation();
          return cx.notify();
        }
        if (k === "escape") return this.done();
        if (this.alone && k === "enter") {
          cx.stop_propagation();
          return this.enter(cx);
        }
        if (!this.alone && e.modifiers.alt && !mod && (k === "down" || k === "up")) {
          const id = jump(rows, sel?.id, k === "down" ? 1 : -1);
          if (id) { this.sel = id; this.scroll.scroll_to_item(rows.findIndex((r) => r.id === id)); }
        }
        else if (k === "down" || (e.modifiers.control && k === "j")) move(1);
        else if (k === "up" || (e.modifiers.control && k === "k")) move(-1);
        else if (e.modifiers.platform && k === "k") return this.done();
        else if (mod && k === "o") { const link = sel && this.url(sel); if (link) cx.open_url(link); }
        else if (mod && k === "g") this.read(sel);
        else if (mod && k === "r") this.again(cx);
        else if (!this.alone && mod && k.toLowerCase() === "f") {
          const keys = [null, ...this.scopes().map((s) => s.key)];
          if (keys.length < 3) return;
          this.choose(keys[(keys.indexOf(this.only()) + (e.modifiers.shift ? keys.length - 1 : 1)) % keys.length], cx);
        }
        else if (mod && k === "n") { if (sel?.kind === "ticket") this.begin(sel.ticket, cx); }
        else return;
        cx.stop_propagation();
        cx.notify();
      })
      .when(!this.alone, (el) => el.child(h_flex().flex_none().px(14).py(10).gap(12).items_center().border_b(1).border_color(t.border)
        .child(image("mods/work/sheep.png").size(28).flex_none())
        .child(div().flex_none().text_size(TITLE).font_semibold().text_color(t.foreground).child("Work Switcher"))
        .child(h_flex().h(36).flex_1().min_w(0).px(10).gap(8).items_center().rounded(9).border_1().border_color(t.accent).bg(t.background)
          .child(svg("mods/work/search.svg").size(15).flex_none().text_color(t.dim))
          .child(Input.new(this.input).flex_1().h_full().text_size(12.8).text_color(t.foreground)))
        .child(this.status(t))))
      .child(this.missing ? this.unset(t) : h_flex().flex_1().min_h(0).items_start()
        .when(!this.alone, (el) => el.child(v_flex().w(390).flex_none().h_full().min_h(0).pt(4)
          .when(errors.length > 0, (el) => el.child(this.problems(t)))
          .when(several, (el) => el.child(this.chips(t)))
          .child(rows.length ? this.list(rows, sel, t) : this.empty(t))))
        .child(this.detail(sel, t)))
      .child(h_flex().h(28).flex_none().px(14).items_center().border_t(1).border_color(t.border).text_size(11).text_color(this.busy ? t.working : c || pk ? t.ansi3 : t.dim)
        .child(this.missing ? "esc close" : this.busy?.says ?? this.note ?? (c ? confirmLine(`Move ${c.key} to ${c.status}?`, "⏎ confirm", "click again") : pk ? confirmLine(`Start ${pk.key} in ${this.homes(pk.key)[pk.i]?.slug.split("/").pop()}?`, "⏎ start", "↑↓ other repo") : h_flex().flex_1().min_w(0).gap(14).items_center()
          // Most needed first; a hint that does not fit wraps onto the hidden second line, so it drops whole.
          .child(h_flex().flex_1().min_w(0).h(28).flex_wrap().content_start().gap_x(14).overflow_hidden()
            .children([["⏎", "go"], [`${cmd()}N`, "new session"], this.hasPrs() && (!this.alone || this.prOf(sel)) && [`${cmd()}G`, "pull request"], [`${cmd()}O`, this.site(sel)], !this.alone && several && [`${cmd()}F`, "next project"], [`${cmd()}R`, "refresh"], !this.alone && ["↑↓", "move"]]
              .filter(Boolean).map(([k, label]) => h_flex().h(28).flex_none().gap(5).items_center().child(div().text_color(t.muted).child(k)).child(label))))
          .child(h_flex().flex_none().gap(14).items_center()
            .when(!this.alone, (el) => el.child(div().text_color(t.dim).child("● space open   ○ worktree only")))
            .child(h_flex().flex_none().gap(5).child(div().text_color(t.muted).child("esc")).child("close"))))));
  }
}
