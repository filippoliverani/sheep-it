// Settings for the `worktree-review` mod. Copy to `config.js` (git-ignored) and edit; without one the review tool is tuicr.
// Saving `config.js` reloads the mod.

export default {
  review: {
    // ⌘⌥R and the menu's "Review changes" open this in a terminal tab of the worktree.
    // `{base}` is the commit where the branch left the main checkout's branch, else the default one (HEAD on that one itself).
    command: ["tuicr", "--stdout", "-w", "-r", "{base}..HEAD"],
    // Runs in the worktree when the tool quits. What it prints is offered to the worktree's agent.
    // `{printed}` is a file holding what `command` printed: naming it here keeps that output off the screen,
    // which is how tuicr hands over the review you export with ZZ. A tool that keeps notes in a file: ["cat", "notes.md"].
    // Leave `notes` out to only look.
    notes: ["cat", "{printed}"],
  },
  // Another tool, only to look:
  // review: { command: ["hunk", "diff", "{base}"] },
  // tuicr on the uncommitted changes only, with no notes handed over:
  // review: { command: ["tuicr", "-w"] },
};
