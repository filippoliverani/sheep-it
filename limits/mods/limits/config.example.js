// Settings for the `limits` mod. Copy to `config.js` (git-ignored) and edit; without one the pane shows Claude alone.
// Saving `config.js` reloads the mod.

export default {
  // The agents whose plan limits the pane shows, one tab each; the first is the tab that opens.
  // The names are those `prs`'s `cli` takes: "claude", "codex", "opencode", "copilot", "agy" (Antigravity), "grok".
  // Claude, Codex, Copilot, Antigravity and Grok publish a usage this pane reads; opencode has no plan of its own
  // (its limits are those of the provider it signs in with), so its tab says so.
  agents: ["claude"],
  // How often the status-row pill (a layout block with props { pill: true }) looks, in ms, while the window is shown.
  // At least 60000. Without that block nothing looks on a timer.
  refreshMs: 600000,
};
