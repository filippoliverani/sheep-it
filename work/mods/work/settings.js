export const DEFAULTS = {
  trackers: [],
  repos: [],
  agent: ["claude"],
  startTask: "Start work on {key}",
  refreshMs: 120000,
};

export const config = { ...DEFAULTS };

export async function configure(load = () => import("./config.js")) {
  try {
    Object.assign(config, DEFAULTS, (await load()).default);
    return null;
  } catch (e) {
    return String(e?.message ?? e);
  }
}
