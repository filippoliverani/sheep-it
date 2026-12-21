// sheep-it: what `worktree-support` draws with props { demo: true } and during
// `herdr-app check`: built-in spaces, their git and pull requests, no program run.
// Apart from main.js so the clone stays close to Herdr's `spaces`.

const SHOP = JSON.stringify([null, "/demo/shop/.git"]);
const at = (path) => JSON.stringify([null, path]);
const git = (name, top, branch, extra = {}) => ({ name, branch, ahead: 0, behind: 0, dirty: false, repo: JSON.stringify([null, `/demo/${name}/.git`]), top, linked: false, ...extra });
const tree = (top, branch, extra = {}) => git("shop", top, branch, { linked: true, ...extra });

export const DEMO_SPACES = [
  { id: "demo-shop", name: "shop", folder: "/demo/shop", status: "idle", active: false, tabs: [] },
  { id: "demo-fix", name: "ABC-1 fix-cart", folder: "/demo/shop.fix-cart", status: "working", active: true, tabs: [] },
  { id: "demo-docs", name: "docs", folder: "/demo/docs", status: "done", active: false, tabs: [] },
];

// The `prs` run indexes (prs.reviews, prs.address, prs.qa): a running review on
// `me/spike` shows its marker, a ready QA on `checkout` shows nothing.
export const DEMO_RUN_INDEXES = [
  { "https://example.com/8": { kind: "review", run: "8", dir: null, worktree: "/demo/shop.spike", head: "c8", started: 0, pid: 0, status: "running" } },
  {},
  { "https://example.com/9": { kind: "qa", run: "9", dir: null, worktree: "/demo/shop.checkout", head: "c9", started: 0, pid: 0, status: "ready" } },
];

// The fields `init` would fill by looking, as of `now`.
export function demoState(now) {
  const min = 60000;
  return {
    git: {
      [at("/demo/shop")]: git("shop", "/demo/shop", "main"),
      [at("/demo/shop.fix-cart")]: tree("/demo/shop.fix-cart", "me/ABC-1-fix-cart", { ahead: 3, behind: 1, dirty: true }),
      [at("/demo/shop.spike")]: tree("/demo/shop.spike", "me/spike", { ahead: 1 }),
      [at("/demo/shop.checkout")]: tree("/demo/shop.checkout", "me/ABC-2-checkout", { ahead: 5 }),
      [at("/demo/docs")]: git("docs", "/demo/docs", "main", { behind: 2 }),
    },
    trees: { [SHOP]: ["/demo/shop.fix-cart", "/demo/shop.spike", "/demo/shop.checkout"].map((path, n) => ({ path, branch: ["me/ABC-1-fix-cart", "me/spike", "me/ABC-2-checkout"][n], key: at(path) })) },
    prs: { [SHOP]: {
      "me/ABC-1-fix-cart": { number: 7, state: "OPEN", draft: false, url: "https://example.com/7", ci: "pass" },
      "me/spike": { number: 8, state: "OPEN", draft: true, url: "https://example.com/8", ci: "pending" },
      "me/ABC-2-checkout": { number: 9, state: "MERGED", draft: false, url: "https://example.com/9", ci: null },
    } },
    activity: { [at("/demo/shop.fix-cart")]: now - 2 * min, [at("/demo/shop.spike")]: now - 3 * 60 * min, [at("/demo/shop.checkout")]: now - 2 * 1440 * min },
    editors: [],
    shown: new Set(DEMO_SPACES.map((s) => s.id)),
    born: {},
    pressed: null,
    over: null,
    machines: [],
    folded: new Set(),
  };
}
