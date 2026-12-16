// Settings for the `limits` plugin. Copy to config.js in the folder `herdr plugin config-dir sheep-it.limits` prints;
// without one the popup shows Claude alone.

export default {
  // The agents whose plan limits the popup shows, one tab each; the first is the tab that opens.
  // The names are those `prs`'s `cli` takes: "claude", "codex", "opencode", "copilot", "agy" (Antigravity), "grok".
  // Claude, Codex, Copilot, Antigravity and Grok publish a usage the popup reads; opencode has no plan of its own
  // (its limits are those of the provider it signs in with), so its tab says so.
  agents: ["claude"],
};
