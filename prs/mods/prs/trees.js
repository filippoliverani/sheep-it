export function treeIn(listing, pr) {
  if (pr.fork) return null;
  const block = listing.split("\n\n").map((b) => b.split("\n"))
    .find((lines) => lines.includes(`branch refs/heads/${pr.branch}`) && !lines.some((l) => l.startsWith("prunable")));
  return block?.find((l) => l.startsWith("worktree "))?.slice(9) ?? null;
}
