// Entry point of the prs plugin's popup, and of the commands its fzf keys run:
//   cli.mjs                  the popup (pane "review")
//   cli.mjs --open           the action: opens the popup
//   cli.mjs rows | loaded | look | refresh | header <kind> <id> | preview <kind> <id>
//           key <key> <kind> <id> | act <verb> [url or thread id]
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

async function open({ exec }) {
  const r = await exec(process.env.HERDR_BIN_PATH ?? "herdr", ["plugin", "pane", "open", "--plugin", "sheep-it.prs", "--entrypoint", "review"]);
  if (r.code !== 0) console.error((r.stderr || r.stdout).trim());
  process.exit(r.code);
}

const m = await modules();
const [verb, ...args] = process.argv.slice(2);
if (verb === "--open") await open(m);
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
