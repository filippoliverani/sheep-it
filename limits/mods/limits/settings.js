// The settings: config.js over the defaults. Unlike prs and work, a missing config.js is no error:
// the pane then shows Claude alone, as it did before it had settings.

// `refreshMs`: how often the status-row pill looks while the window is shown.
export const DEFAULTS = { agents: ["claude"], refreshMs: 600000 };

export const config = { ...DEFAULTS };

// Node names a missing module by its code; Herdr's `import()` only in words.
const missing = (e) => e?.code === "ERR_MODULE_NOT_FOUND" || /cannot resolve module `\.\/config\.js`/.test(String(e?.message ?? ""));

export async function configure(load = () => import("./config.js")) {
  let mine;
  try {
    mine = (await load()).default;
  } catch (e) {
    if (!missing(e)) return String(e?.message ?? e);
    mine = {};
  }
  const agents = mine?.agents ?? DEFAULTS.agents;
  if (!Array.isArray(agents) || !agents.length || !agents.every((a) => typeof a === "string" && a)) return "agents must list at least one agent name";
  const refreshMs = mine?.refreshMs ?? DEFAULTS.refreshMs;
  if (!(typeof refreshMs === "number" && refreshMs >= 60000)) return "refreshMs must be a number of at least 60000";
  Object.assign(config, DEFAULTS, mine, { agents, refreshMs });
  return null;
}
