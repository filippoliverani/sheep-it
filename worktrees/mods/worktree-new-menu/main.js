// Extends Herdr's `new-menu` mod (Apache-2.0, https://github.com/herdrdev/herdr-app). See NOTICE.
// `new-menu-base.js` is a copy of the installed `mods/new-menu/main.js`, made by `scripts/sync.sh`; it is not in this repo.
// The only change: on a space of this machine, "New worktree…" opens `worktree-new`, so worktrunk makes the worktree.
import { spaces, panes, openOverlay } from "herdr";
import NewMenu from "./new-menu-base.js";

export default class WorktreeNewMenu extends NewMenu {
  row(id, icon, name, action, ...rest) {
    const space = spaces().find(s => s.active);
    const local = id === "worktree" && space && !space.machine;
    return super.row(id, icon, name, local
      ? () => openOverlay({ mod: "worktree-new", kind: "dialog", width: 440, height: 240, props: { folder: panes().find(p => p.focused)?.cwd ?? space.folder } })
      : action, ...rest);
  }
}
