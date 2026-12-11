const NEEDS_CHECKOUT = "sheep-it: this plugin needs the whole repository checkout (plugins/lib and the mods are missing)";

async function modules() {
  try {
    const [look, view, herdr] = await Promise.all([import("./look.mjs"), import("./view.mjs"), import("herdr")]);
    return { look, view, exec: herdr.exec };
  } catch (e) {
    if (e?.code !== "ERR_MODULE_NOT_FOUND") throw e;
    console.error(NEEDS_CHECKOUT);
    process.exit(1);
  }
}

async function open({ exec }, entrypoint, extra = []) {
  const r = await exec(process.env.HERDR_BIN_PATH ?? "herdr", ["plugin", "pane", "open", "--plugin", "sheep-it.work", "--entrypoint", entrypoint, ...extra]);
  if (r.code !== 0) console.error((r.stderr || r.stdout).trim());
  process.exit(r.code);
}

const m = await modules();
const [verb, ...args] = process.argv.slice(2);
if (verb === "--open") await open(m, "pick");
if (verb === "--open-panel") await open(m, "panel");
if (verb === "--open-here") await open(m, "pick", ["--env", "WORK_HERE=1"]);
if (verb === "--handoff") process.exit(await m.view.handOn());
const setup = await m.look.boot();
if (!verb || verb === "--panel") await m.view.view(setup, { panel: verb === "--panel" });
else if (!setup.missing && !setup.error) {
  const commands = {
    rows: () => m.view.rowsText(),
    header: (id) => m.view.headerText(id),
    loaded: () => m.view.loaded(),
    look: () => m.view.relook(false),
    refresh: () => m.view.relook(true),
    preview: (id) => m.view.preview(id),
    scope: (by, id) => m.view.rescope(by, id),
    group: (by, id) => m.view.group(by, id),
    key: (name, kind, id) => m.view.key(name, kind, id),
    act: (what, id) => m.view.act(what, id),
  };
  const out = await commands[verb]?.(...args);
  if (out) process.stdout.write(`${out}\n`);
}
