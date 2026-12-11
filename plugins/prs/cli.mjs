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

async function open({ exec }, extra = []) {
  const r = await exec(process.env.HERDR_BIN_PATH ?? "herdr", ["plugin", "pane", "open", "--plugin", "sheep-it.prs", "--entrypoint", "review", ...extra]);
  if (r.code !== 0) console.error((r.stderr || r.stdout).trim());
  process.exit(r.code);
}

const m = await modules();
const [verb, ...args] = process.argv.slice(2);
if (verb === "--open") await open(m);
if (verb === "--open-here") await open(m, ["--env", "PRS_HERE=1"]);
const setup = await m.look.boot();
if (!verb) await m.view.view(setup);
else if (!setup.missing && !setup.error) {
  const commands = {
    rows: () => m.view.rowsText(),
    header: (kind, id) => m.view.headerText(kind, id),
    loaded: () => m.view.loaded(),
    look: () => m.view.relook(false),
    refresh: () => m.view.relook(true),
    preview: (kind, id) => m.view.preview(kind, id),
    key: (name, kind, id) => m.view.key(name, kind, id),
    act: (what, id) => m.view.act(what, id),
  };
  const out = await commands[verb]?.(...args);
  if (out) process.stdout.write(`${out}\n`);
}
