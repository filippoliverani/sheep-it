# Claude limits (Herdr plugin)

A popup with Claude's plan limits, the same rows as the `limits` mod: each limit (the 5-hour session, the week across all models, the week for one model) with a 20-cell bar, its percentage, `near limit` or `limit reached` in words, when it resets, the share line under a per-model limit, and whether usage credits are on. `r` looks again; any other key closes. Each open looks once: the plugin keeps no state file.

It reads Claude Code's OAuth token (macOS Keychain item "Claude Code-credentials", else `${CLAUDE_CONFIG_DIR:-~/.claude}/.credentials.json`) and sends it to `api.anthropic.com` only, to an undocumented endpoint that can change without notice. The token is never printed or written.

## Requirements

- Herdr 0.9.5 or later, on macOS or Linux (the Linux credentials-file path is untested)
- node 22.15 or later, on the PATH Herdr starts plugins with, or in `/opt/homebrew/bin` or `/usr/local/bin`, which the plugin adds (`plugins/lib/node.sh`)
- Claude Code signed in on this machine

## Install

```sh
herdr plugin install filippoliverani/sheep-it/plugins/limits
```

The plugin imports files from elsewhere in the repository (`plugins/lib` and the `limits` mod's `usage.js`), so it needs a whole checkout. `herdr plugin install` clones the repository, and `herdr plugin link /path/to/sheep-it/plugins/limits` works on a clone.

## Key

Herdr binds plugin keys in its `config.toml`:

```toml
[[keys.command]]
key = "prefix+u"
type = "plugin_action"
command = "sheep-it.limits.show"
description = "Claude plan limits"
```
