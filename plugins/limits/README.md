# Agent Limits (Herdr plugin)

A popup with your agents' plan limits, Claude Code's alone unless you list others, the same rows as the `limits` mod: each limit (the 5-hour session, the week across all models, the week for one model) with a 20-cell bar, its percentage, `near limit` or `limit reached` in words, when it resets and where even use would be by now, the share line under a per-model limit, and whether usage credits are on. It leaves out the mod's forecast of when a limit runs out. `r` looks again; any other key closes. Each open looks once for each agent you show: the plugin keeps no state file.

It reads Claude Code's OAuth token (macOS Keychain item "Claude Code-credentials", else `${CLAUDE_CONFIG_DIR:-~/.claude}/.credentials.json`) and sends it to `api.anthropic.com` only, to an undocumented endpoint that can change without notice. The token is never printed or written.

## Other agents

A `config.js` lists the agents to show. It goes in the folder `herdr plugin config-dir sheep-it.limits` prints (`config.example.js` in the plugin's folder is one to copy):

```js
export default {
  agents: ["claude", "codex"],
};
```

The names are `claude`, `codex`, `opencode`, `copilot`, `agy` and `grok`, those `cli` takes in `prs`. With two or more the popup draws a line of their names on top, the open one in bold, and opens the first. `tab` moves to the next agent and `1`–`9` open one by position; `r` looks again for the open one.

Each agent's own CLI prints its usage, with its own sign-in, which the plugin never reads. All of these are undocumented:

- Codex through `codex app-server` (`account/rateLimits/read`, about 5 s)
- Copilot through `gh api /copilot_internal/user`
- Antigravity through `agy usage --json`
- Grok through `grok usage --json`

opencode has no plan of its own, so its tab says so and `r` closes the popup there. When `config.js` cannot be read, the popup names the problem on top and shows Claude alone.

## Requirements

- Herdr 0.9.5 or later, on macOS or Linux (the Linux credentials-file path is untested)
- node 22.15 or later, on the PATH Herdr starts plugins with, or in `/opt/homebrew/bin` or `/usr/local/bin`, which the plugin adds (`plugins/lib/node.sh`)
- Claude Code signed in on this machine, or the CLIs of the agents you list (`gh` for Copilot)

## Install

```sh
herdr plugin install filippoliverani/sheep-it/plugins/limits
```

The plugin imports files from elsewhere in the repository (`plugins/lib` and the `limits` mod's `usage.js`, `sources.js` and `settings.js`), so it needs a whole checkout. `herdr plugin install` clones the repository, and `herdr plugin link /path/to/sheep-it/plugins/limits` works on a clone.

## Key

Herdr binds plugin keys in its `config.toml`:

```toml
[[keys.command]]
key = "prefix+u"
type = "plugin_action"
command = "sheep-it.limits.show"
description = "Agent Limits"
```
